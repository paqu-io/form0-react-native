// A short highlight on the field that validation navigation jumped to, for fields that take no
// typing (choices, Yes/No, photos, signature): a text field shows where it is by its focus and
// keyboard, these have nothing to focus.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { useTheme } from './theme-context.jsx';

const FieldHighlightContext = createContext(null);
const AnimatedView = Animated.createAnimatedComponent(View);

const FADE_IN_MS = 150;
const HOLD_MS = 700;
const FADE_OUT_MS = 600;

export const FieldHighlightProvider = FieldHighlightContext.Provider;

/**
 * The highlight state of one screen (the form, or an entry's editor).
 * @returns {[{ name: string, token: number } | null, (name: string) => void]}
 */
export function useFieldHighlightState() {
  const [highlight, setHighlight] = useState(null);
  const counter = useRef(0);
  const trigger = useCallback((name) => {
    counter.current += 1;
    setHighlight({ name, token: counter.current });
  }, []);
  return [highlight, trigger];
}

/** A field's container: registers like a plain View and draws the highlight behind the field. */
export const HighlightableField = React.forwardRef(function HighlightableField(
  { name, children },
  ref
) {
  const highlight = useContext(FieldHighlightContext);
  const { theme } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;
  const token = name && highlight?.name === name ? highlight.token : null;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    let fadeOut = null;
    setShown(true);
    opacity.setValue(0);
    const fadeIn = Animated.timing(opacity, {
      toValue: 1,
      duration: FADE_IN_MS,
      useNativeDriver: true,
    });
    fadeIn.start(() => {
      fadeOut = Animated.timing(opacity, {
        toValue: 0,
        duration: FADE_OUT_MS,
        delay: HOLD_MS,
        useNativeDriver: true,
      });
      fadeOut.start(({ finished } = {}) => {
        if (finished !== false) setShown(false);
      });
    });
    return () => {
      fadeIn.stop?.();
      fadeOut?.stop?.();
    };
  }, [token, opacity]);

  return (
    <View ref={ref}>
      {shown ? (
        <AnimatedView
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -4,
            bottom: -4,
            left: -8,
            right: -8,
            borderRadius: theme.borderRadius.md,
            backgroundColor: theme.color.primarySoft || theme.color.fill,
            opacity,
          }}
        />
      ) : null}
      {children}
    </View>
  );
});
