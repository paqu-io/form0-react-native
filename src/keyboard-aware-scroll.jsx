// Keeps the focused field above the keyboard, with one mechanism on both platforms:
// - the keyboard's position comes from Keyboard events (no KeyboardAvoidingView, no
//   automaticallyAdjustKeyboardInsets);
// - the form's content gets bottom padding equal to the part of the form the keyboard covers,
//   so the last field can always scroll clear of it;
// - on focus, and when the keyboard appears, the whole field (label, control and error row) is
//   scrolled into the visible area, `scrollOffset` away from the keyboard.
// An optional toolbar above the keyboard steps to the previous or next text field and closes
// the keyboard.
import React, { useEffect, useReducer, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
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
  keyboardScrollDelta,
  orderByPosition,
} from './keyboard-layout.js';

const KEYBOARD_DISMISS_MODE = Platform.OS === 'ios' ? 'interactive' : 'on-drag';
export const KEYBOARD_TOOLBAR_HEIGHT = 44;
const BASE_BOTTOM_PADDING = 32;
const MEASURE_TIMEOUT_MS = 500;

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
    hasPrevious: false,
    hasNext: false,
  };
  const listeners = new Set();
  const notify = () => listeners.forEach((listener) => listener());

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

  const reveal = async (target, input) => {
    const scroll = scrollRef.current;
    if (!scroll || !target) return;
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
    /** Called by every field's input on focus, with the field's name. */
    onFieldFocus(event, fieldName) {
      const registered = fieldName ? optionsRef.current.getFieldInputs?.()?.get(fieldName) : null;
      state.focusedInput = registered || event?.target || event?.nativeEvent?.target || null;
      const changed = state.focusedName !== (fieldName || null);
      state.focusedName = fieldName || null;
      if (changed) notify();
      if (state.keyboardVisible) requestAnimationFrame(revealFocused);
    },
    /** Scrolls a field or section into the visible area (validation and section navigation). */
    scrollToTarget(target) {
      return reveal(target, null);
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
      state.keyboardVisible = visible;
      state.overlap = visible ? overlap : 0;
      state.toolbarHeight =
        visible && optionsRef.current.toolbar && state.focusedName ? KEYBOARD_TOOLBAR_HEIGHT : 0;
      if (!visible) {
        state.focusedName = null;
        state.focusedInput = null;
      }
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

function KeyboardToolbar({ keyboard, bottom }) {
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
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom,
        height: KEYBOARD_TOOLBAR_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        gap: 4,
        backgroundColor: theme.color.section,
        borderTopWidth: 1,
        borderTopColor: theme.color.border,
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
    </View>
  );
}

/**
 * The form's scroll view. Owns the keyboard state, so keyboard changes re-render only this
 * wrapper: the form passed as children is reused as is.
 */
export function KeyboardFormScrollView({ keyboard, children, contentContainerStyle, style }) {
  const [view, setView] = useState({ visible: false, overlap: 0 });
  const [, refresh] = useReducer((count) => count + 1, 0);

  useEffect(() => keyboard.subscribe(refresh), [keyboard]);

  useEffect(() => {
    let sequence = 0;
    const show = (event) => {
      const end = event?.endCoordinates || {};
      const windowHeight = Dimensions.get('window').height;
      const top =
        Number.isFinite(end.screenY) && end.screenY > 0
          ? end.screenY
          : windowHeight - (end.height || 0);
      // iOS reports a frame change below the screen while the keyboard leaves.
      if (!(end.height > 0) || top >= windowHeight) {
        hide();
        return;
      }
      const current = ++sequence;
      measureInWindow(keyboard.scrollRef.current).then((viewport) => {
        if (current !== sequence) return;
        const overlap = keyboardOverlap(viewport, top);
        keyboard.setKeyboard(true, overlap);
        setView({ visible: true, overlap });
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

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={keyboard.scrollRef}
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
      {toolbarShown ? <KeyboardToolbar keyboard={keyboard} bottom={view.overlap} /> : null}
    </View>
  );
}
