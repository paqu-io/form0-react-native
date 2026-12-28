// Keeps the focused field above the keyboard, with one mechanism on both platforms:
// - the keyboard's position comes from Keyboard events (no KeyboardAvoidingView, no
//   automaticallyAdjustKeyboardInsets);
// - the form's content gets bottom padding equal to the part of the form the keyboard covers,
//   so the last field can always scroll clear of it;
// - on focus, and when the keyboard appears, the whole field (label, control and error row) is
//   scrolled into the visible area, `scrollOffset` away from the keyboard.
// An optional toolbar above the keyboard steps to the previous or next text field and closes
// the keyboard.
import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  ScrollView,
  TextInput,
  UIManager,
  View,
  findNodeHandle,
} from 'react-native';
import {
  adjacentName,
  keyboardOverlap,
  keyboardScrollDelta,
  orderByPosition,
} from './keyboard-layout.js';
import { afterKeyboardCloses, endTyping } from './keyboard-dismiss.js';
import { KEYBOARD_TOOLBAR_HEIGHT, KeyboardToolbar } from './keyboard-toolbar.jsx';
import { listenToKeyboard } from './keyboard-top.js';

export const KEYBOARD_DISMISS_MODE = Platform.OS === 'ios' ? 'interactive' : 'on-drag';
export const BASE_BOTTOM_PADDING = 32;
const MEASURE_TIMEOUT_MS = 500;
// After navigation focuses a field, the keyboard's own reveal places it. When no reveal has
// happened by then (no keyboard shows, or the field was already focused), scroll anyway.
const FOCUS_REVEAL_FALLBACK_MS = 800;
// The bar is shown as the keyboard starts opening, from the height it had last time; Android
// reports the keyboard only once it is fully open. Without a keyboard by then (a hardware
// keyboard), the bar is withdrawn.
const ANTICIPATION_TIMEOUT_MS = 700;
const TOOLBAR_SLIDE_MS = 280;

// Window rectangle of a host component, a native tag, or null.
function measureInWindow(target) {
  if (!target) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS);
    const done = (x, y, width, height) => {
      clearTimeout(timer);
      resolve(Number.isFinite(y) && Number.isFinite(height) ? { x, y, width, height } : null);
    };
    try {
      if (typeof target.measureInWindow === 'function') {
        target.measureInWindow(done);
        return;
      }
      const handle = typeof target === 'number' ? target : findNodeHandle(target);
      if (handle == null) {
        done();
        return;
      }
      UIManager.measureInWindow(handle, done);
    } catch {
      done();
    }
  });
}

function createKeyboardController(optionsRef) {
  const scrollRef = { current: null };
  const state = {
    scrollY: 0,
    keyboardVisible: false,
    overlap: 0,
    toolbarHeight: 0,
    focusedName: null,
    focusedInput: null,
    // The field type of the focused input (its keyboard: text, numbers...).
    focusedKind: null,
    // While the keyboard opens: where its top is expected, from its last opening.
    anticipatedOverlap: 0,
    hasPrevious: false,
    hasNext: false,
    // For a list on a sheet (`building-plan/sheet-list.jsx`): how much of it lies under the screen
    // without a keyboard; how much one of a kind not seen yet is about to cover; whether the
    // keyboard was put away here and the system hasn't said that it has gone; and, while the list
    // goes back to its place, what to wait for.
    under: 0,
    expects: () => 0,
    left: false,
    quiet: null,
  };
  const listeners = new Set();
  const notify = () => listeners.forEach((listener) => listener());
  // The part of the form each kind of keyboard covered when it last opened.
  const overlapByKind = new Map();
  let anticipationTimer = null;
  const stopAnticipating = () => {
    clearTimeout(anticipationTimer);
    anticipationTimer = null;
    state.anticipatedOverlap = 0;
  };

  // Whether `input` still has the focus. A Modal (a picker, an alert) makes Android report the
  // keyboard hidden while the field keeps its focus; the keyboard then returns with no new focus
  // event, so the field must not be forgotten.
  const stillFocused = (input) => {
    if (!input) return false;
    try {
      if (typeof input.isFocused === 'function' && input.isFocused()) return true;
      return TextInput.State?.currentlyFocusedInput?.() === input;
    } catch {
      return false;
    }
  };

  const editableInputs = () => {
    const inputs = optionsRef.current.getFieldInputs?.();
    if (!inputs) return [];
    const readOnly = optionsRef.current.isInputReadOnly;
    return [...inputs].filter(
      ([name, node]) => typeof node?.focus === 'function' && !readOnly?.(name)
    );
  };

  // Text fields in the order they appear on screen; hidden ones (zero height) are left out.
  const orderedInputNames = async () => {
    const measured = await Promise.all(
      editableInputs().map(async ([name, node]) => {
        const rect = await measureInWindow(node);
        return rect && rect.height > 0 ? { name, y: rect.y, x: rect.x } : null;
      })
    );
    return orderByPosition(measured.filter(Boolean));
  };

  // Counts reveals, so a navigation's fallback knows whether the keyboard already placed it.
  let revealCount = 0;
  const reveal = async (target, input) => {
    const scroll = scrollRef.current;
    if (!scroll || !target) return;
    revealCount += 1;
    // A second scroll while one is running can stop anywhere.
    if (state.quiet) await state.quiet;
    const [viewport, targetRect, inputRect] = await Promise.all([
      measureInWindow(scroll),
      measureInWindow(target),
      input && input !== target ? measureInWindow(input) : Promise.resolve(null),
    ]);
    if (!viewport || !targetRect) return;
    const delta = keyboardScrollDelta({
      target: targetRect,
      input: inputRect,
      viewport,
      overlap: state.keyboardVisible ? state.overlap : state.under,
      toolbarHeight: state.toolbarHeight,
      offset: optionsRef.current.scrollOffset,
    });
    if (delta !== 0) {
      scroll.scrollTo?.({ y: Math.max(0, state.scrollY + delta), animated: true });
    }
  };

  const refreshNeighbours = async () => {
    if (!optionsRef.current.toolbar || !state.focusedName) return;
    const order = await orderedInputNames();
    const hasPrevious = Boolean(adjacentName(order, state.focusedName, -1));
    const hasNext = Boolean(adjacentName(order, state.focusedName, 1));
    if (hasPrevious !== state.hasPrevious || hasNext !== state.hasNext) {
      state.hasPrevious = hasPrevious;
      state.hasNext = hasNext;
      notify();
    }
  };

  const revealFocused = () => {
    const { focusedName, focusedInput } = state;
    if (!focusedName && !focusedInput) return;
    const container = focusedName ? optionsRef.current.getFieldContainer?.(focusedName) : null;
    reveal(container || focusedInput, focusedInput);
    refreshNeighbours();
  };

  const controller = {
    scrollRef,
    onScroll(event) {
      const y = event?.nativeEvent?.contentOffset?.y;
      if (typeof y === 'number') state.scrollY = y;
    },
    // Kept for callers that still pass it; layout is measured when needed.
    onLayout() {},
    /** Called by every field's input on focus, with the field's name and type. */
    onFieldFocus(event, fieldName, kind) {
      const registered = fieldName ? optionsRef.current.getFieldInputs?.()?.get(fieldName) : null;
      state.focusedInput = registered || event?.target || event?.nativeEvent?.target || null;
      state.focusedKind = kind || null;
      const changed = state.focusedName !== (fieldName || null);
      state.focusedName = fieldName || null;
      if (state.keyboardVisible) {
        if (changed) notify();
        requestAnimationFrame(revealFocused);
        return;
      }
      // The keyboard is about to open: show the bar where it ended last time.
      const expected = overlapByKind.get(state.focusedKind) || state.expects();
      if (optionsRef.current.toolbar && state.focusedName && expected > 0) {
        clearTimeout(anticipationTimer);
        state.anticipatedOverlap = expected;
        anticipationTimer = setTimeout(() => {
          if (state.keyboardVisible) return;
          // Back before the system said that it had gone: it won't say that it is there.
          if (state.left) {
            controller.setKeyboard(true, expected);
            return;
          }
          stopAnticipating();
          notify();
        }, ANTICIPATION_TIMEOUT_MS);
        notify();
        return;
      }
      if (changed) notify();
    },
    /** Scrolls a field or section into the visible area (validation and section navigation). */
    scrollToTarget(target) {
      return reveal(target, null);
    },
    /**
     * Brings a field into view for validation navigation, with one scroll. A text input is
     * focused and placed by the keyboard's reveal, as when it is tapped: scrolling first as well
     * started a second scroll while the first was still running, which could stop with the field
     * under the keyboard. A field without a text input is scrolled to.
     */
    focusField({ input, container }) {
      if (typeof input?.focus !== 'function') {
        // Pointing at a field without typing ends typing elsewhere, as picking a choice does;
        // the scroll waits for the keyboard to close, so it is measured without it.
        afterKeyboardCloses(() => reveal(container, null));
        endTyping();
        return undefined;
      }
      const before = revealCount;
      input.focus();
      setTimeout(() => {
        if (revealCount === before) reveal(container || input, input);
      }, FOCUS_REVEAL_FALLBACK_MS);
      return undefined;
    },
    async focusAdjacent(direction) {
      const order = await orderedInputNames();
      const name = adjacentName(order, state.focusedName, direction);
      if (!name) return;
      optionsRef.current.getFieldInputs?.()?.get(name)?.focus?.();
    },
    // For KeyboardFormScrollView.
    state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setKeyboard(visible, overlap) {
      stopAnticipating();
      state.left = false;
      state.keyboardVisible = visible;
      state.overlap = visible ? overlap : 0;
      if (visible && overlap > 0) overlapByKind.set(state.focusedKind, overlap);
      if (!visible && !stillFocused(state.focusedInput)) {
        state.focusedName = null;
        state.focusedInput = null;
        state.focusedKind = null;
      }
      state.toolbarHeight =
        visible && optionsRef.current.toolbar && state.focusedName ? KEYBOARD_TOOLBAR_HEIGHT : 0;
      notify();
    },
    revealFocused,
    /** Whether the keyboard is there, or about to be. */
    isUp: () => state.keyboardVisible || state.anticipatedOverlap > 0,
    /** Typing was ended here: the keyboard is on its way out before the system says so. */
    leave() {
      if (!controller.isUp()) return;
      const wasVisible = state.keyboardVisible;
      controller.setKeyboard(false, 0);
      state.left = wasVisible;
    },
    /** The system says that it has gone: the one before, if a field was just touched. */
    gone() {
      if (state.anticipatedOverlap > 0) state.left = false;
      else controller.setKeyboard(false, 0);
    },
  };
  return controller;
}

/**
 * @param {object} options
 * @param {number} [options.scrollOffset] gap kept between the field and the keyboard
 * @param {boolean} [options.toolbar] show previous / next / done above the keyboard
 * @param {() => Map<string, any>} [options.getFieldInputs] registered inputs by field name
 * @param {(name: string) => any} [options.getFieldContainer] a field's whole container
 * @param {(name: string) => boolean} [options.isInputReadOnly] skipped by previous / next
 */
export function useKeyboardAwareScroll(options = {}) {
  const optionsRef = useRef(options);
  optionsRef.current = { scrollOffset: 24, toolbar: false, ...options };
  const controllerRef = useRef(null);
  if (!controllerRef.current) controllerRef.current = createKeyboardController(optionsRef);
  return controllerRef.current;
}

/**
 * The form's scroll view. Owns the keyboard state, so keyboard changes re-render only this
 * wrapper: the form passed as children is reused as is.
 */
export function KeyboardFormScrollView({
  keyboard,
  children,
  contentContainerStyle,
  style,
  // Off while a plan question's sheet is open (G34): the canvas above it stays in place.
  scrollEnabled = true,
}) {
  const [view, setView] = useState({ visible: false, overlap: 0 });
  // A new scroll view starts at its top.
  useLayoutEffect(() => {
    keyboard.state.scrollY = 0;
  }, [keyboard]);
  const [, refresh] = useReducer((count) => count + 1, 0);

  useEffect(() => keyboard.subscribe(refresh), [keyboard]);

  // The scroll view's last measured rectangle: the bar is placed from it at once, then the
  // rectangle is measured again in case the layout changed.
  const lastViewport = useRef(null);

  useEffect(() => {
    let sequence = 0;
    const apply = (overlap) => {
      keyboard.setKeyboard(true, overlap);
      setView((current) =>
        current.visible && current.overlap === overlap ? current : { visible: true, overlap }
      );
    };
    const show = (top) => {
      const current = ++sequence;
      const known = lastViewport.current ? keyboardOverlap(lastViewport.current, top) : null;
      if (known != null) apply(known);
      measureInWindow(keyboard.scrollRef.current).then((viewport) => {
        if (current !== sequence || !viewport) return;
        lastViewport.current = viewport;
        const overlap = keyboardOverlap(viewport, top);
        if (overlap !== known) apply(overlap);
      });
    };
    const hide = () => {
      sequence += 1;
      keyboard.setKeyboard(false, 0);
      setView({ visible: false, overlap: 0 });
    };
    return listenToKeyboard({ show, hide });
  }, [keyboard]);

  // Once the bottom padding for the keyboard is laid out, bring the focused field into view.
  useEffect(() => {
    if (!view.visible) return undefined;
    const frame = requestAnimationFrame(() => keyboard.revealFocused());
    return () => cancelAnimationFrame(frame);
  }, [view.visible, view.overlap, keyboard]);

  const toolbarShown = keyboard.state.toolbarHeight > 0;
  const bottomPadding =
    BASE_BOTTOM_PADDING + view.overlap + (toolbarShown ? KEYBOARD_TOOLBAR_HEIGHT : 0);

  // While the keyboard opens, the bar slides up with it to where it ended last time; once the
  // keyboard is reported, it sits on the keyboard's actual top.
  const anticipated = toolbarShown ? 0 : keyboard.state.anticipatedOverlap;
  const barShown = toolbarShown || anticipated > 0;
  const barBottom = toolbarShown ? view.overlap : anticipated;
  const barTranslate = useRef(new Animated.Value(0)).current;
  const barWasShown = useRef(false);
  useLayoutEffect(() => {
    const entering = barShown && !barWasShown.current;
    barWasShown.current = barShown;
    if (!entering || !(anticipated > 0)) return undefined;
    barTranslate.setValue(anticipated + KEYBOARD_TOOLBAR_HEIGHT);
    const slide = Animated.timing(barTranslate, {
      toValue: 0,
      duration: TOOLBAR_SLIDE_MS,
      easing: Easing.bezier ? Easing.bezier(0.2, 0, 0, 1) : undefined,
      useNativeDriver: true,
    });
    slide.start();
    return undefined;
  }, [barShown, anticipated, barTranslate]);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={keyboard.scrollRef}
        scrollEnabled={scrollEnabled}
        onScroll={keyboard.onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={KEYBOARD_DISMISS_MODE}
        contentInsetAdjustmentBehavior="always"
        style={style}
        contentContainerStyle={[
          { padding: 16, flexGrow: 1, alignItems: 'stretch' },
          contentContainerStyle,
          { paddingBottom: bottomPadding },
        ]}
      >
        {children}
      </ScrollView>
      {barShown ? (
        <KeyboardToolbar
          keyboard={keyboard}
          style={{ bottom: barBottom, transform: [{ translateY: barTranslate }] }}
        />
      ) : null}
    </View>
  );
}
