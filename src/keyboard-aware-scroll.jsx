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
  Dimensions,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  UIManager,
  View,
  findNodeHandle,
} from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useTheme } from './theme-context.jsx';
import { Text } from './typography.jsx';
import {
  adjacentName,
  keyboardOverlap,
  keyboardTopInWindow,
  keyboardScrollDelta,
  orderByPosition,
} from './keyboard-layout.js';
import { afterKeyboardCloses, endTyping } from './keyboard-dismiss.js';
import { pulledPastTop } from './building-plan/sheet-pull.js';

const KEYBOARD_DISMISS_MODE = Platform.OS === 'ios' ? 'interactive' : 'on-drag';
export const KEYBOARD_TOOLBAR_HEIGHT = 44;
const BASE_BOTTOM_PADDING = 32;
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
      overlap: state.overlap,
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

  return {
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
      const expected = overlapByKind.get(state.focusedKind) || 0;
      if (optionsRef.current.toolbar && state.focusedName && expected > 0) {
        clearTimeout(anticipationTimer);
        state.anticipatedOverlap = expected;
        anticipationTimer = setTimeout(() => {
          if (state.keyboardVisible) return;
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
  };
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

const AnimatedView = Animated.createAnimatedComponent(View);

function KeyboardToolbar({ keyboard, bottom, translateY }) {
  const { theme } = useTheme();
  const { hasPrevious, hasNext } = keyboard.state;
  const button = (label, onPress, disabled, rotate) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 8,
        opacity: disabled ? 0.35 : 1,
        backgroundColor: pressed ? theme.color.fillPress : 'transparent',
      })}
    >
      <View style={{ transform: [{ rotate }] }}>
        <ChevronRight size={22} color={theme.color.foreground} strokeWidth={2} />
      </View>
    </Pressable>
  );
  return (
    <AnimatedView
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom,
        transform: [{ translateY }],
        height: KEYBOARD_TOOLBAR_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        gap: 4,
        backgroundColor: theme.color.section,
        borderTopWidth: 1,
        // The strong border, so the bar reads apart from the keyboard without being loud.
        borderTopColor: theme.color.borderStrong || theme.color.border,
      }}
    >
      {button('Previous field', () => keyboard.focusAdjacent(-1), !hasPrevious, '-90deg')}
      {button('Next field', () => keyboard.focusAdjacent(1), !hasNext, '90deg')}
      <View style={{ flex: 1 }} />
      <Pressable
        accessibilityRole="button"
        onPress={() => Keyboard.dismiss()}
        hitSlop={6}
        style={({ pressed }) => ({
          minHeight: 36,
          paddingHorizontal: 12,
          justifyContent: 'center',
          borderRadius: 8,
          backgroundColor: pressed ? theme.color.fillPress : 'transparent',
        })}
      >
        <Text style={{ color: theme.color.primary, fontWeight: '600', fontSize: theme.fontSize.md }}>
          Done
        </Text>
      </Pressable>
    </AnimatedView>
  );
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
  // The sheet the form is on, which a drag down from the form's top pulls down
  // (`building-plan/use-raised-sheet.js`): `{ atTop, onPulledDown }`.
  sheet = null,
}) {
  const [view, setView] = useState({ visible: false, overlap: 0 });
  const fromTop = useRef(false);
  // A new scroll view starts at its top.
  useLayoutEffect(() => {
    keyboard.state.scrollY = 0;
    if (sheet) sheet.atTop.current = true;
  }, [keyboard, sheet]);
  const onSheet = sheet && {
    onScroll(event) {
      keyboard.onScroll(event);
      sheet.atTop.current = keyboard.state.scrollY <= 0;
    },
    onScrollBeginDrag: () => (fromTop.current = keyboard.state.scrollY <= 0),
    onScrollEndDrag: ({ nativeEvent }) =>
      fromTop.current && pulledPastTop(nativeEvent) && sheet.onPulledDown(),
  };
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
    const show = (event) => {
      const end = event?.endCoordinates || {};
      const windowHeight = Dimensions.get('window').height;
      const top = keyboardTopInWindow({ platform: Platform.OS, end, windowHeight });
      // iOS reports a frame change below the screen while the keyboard leaves.
      if (!Number.isFinite(top) || top >= windowHeight) {
        hide();
        return;
      }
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
    const subscriptions =
      Platform.OS === 'ios'
        ? [
            Keyboard.addListener('keyboardWillShow', show),
            Keyboard.addListener('keyboardWillChangeFrame', show),
            Keyboard.addListener('keyboardWillHide', hide),
          ]
        : [
            Keyboard.addListener('keyboardDidShow', show),
            Keyboard.addListener('keyboardDidHide', hide),
          ];
    return () => subscriptions.forEach((subscription) => subscription?.remove?.());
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
        {...onSheet}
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
        <KeyboardToolbar keyboard={keyboard} bottom={barBottom} translateY={barTranslate} />
      ) : null}
    </View>
  );
}
