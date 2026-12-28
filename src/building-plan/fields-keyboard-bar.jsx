/**
 * The keyboard's bar (previous, next, Done) over an entry's fields: on the keyboard, not on their
 * sheet, which moves. It comes and goes with the keyboard.
 */
import React, { useEffect, useReducer, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { KEYBOARD_TOOLBAR_HEIGHT, KeyboardToolbar } from '../keyboard-toolbar.jsx';

const MOVE_MS = 240;
// Out from behind a keyboard that is there already.
const OUT_MS = 140;

/**
 * @param {object} props
 * @param {object} props.keyboard `useKeyboardAwareScroll`'s
 * @param {number} props.height the entry's part of the screen, which the bar comes from under
 * @param {() => boolean} props.lessMotion
 */
export function FieldsKeyboardBar({ keyboard, height, lessMotion }) {
  const [, refresh] = useReducer((count) => count + 1, 0);
  useEffect(() => keyboard.subscribe(refresh), [keyboard]);
  const { toolbarHeight, overlap, anticipatedOverlap } = keyboard.state;
  const there = toolbarHeight > 0;
  const shown = there || anticipatedOverlap > 0;
  const under = there ? overlap : anticipatedOverlap;
  const top = shown ? height - under - KEYBOARD_TOOLBAR_HEIGHT : height;

  const place = useRef(new Animated.Value(height)).current;
  const was = useRef(false);
  // There only while shown or on its way out.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const late = there && !was.current;
    const goes = was.current && !shown;
    was.current = shown;
    if (lessMotion() || !(shown || goes)) {
      place.setValue(top);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    if (late) place.setValue(top + KEYBOARD_TOOLBAR_HEIGHT);
    Animated.timing(place, {
      toValue: top,
      duration: late ? OUT_MS : MOVE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished } = {}) => {
      if (finished !== false && !was.current) setLeaving(false);
    });
  }, [place, top, there, shown, lessMotion]);

  if (!shown && !leaving) return null;
  return (
    <KeyboardToolbar
      keyboard={keyboard}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={{ top: 0, transform: [{ translateY: place }] }}
    />
  );
}
