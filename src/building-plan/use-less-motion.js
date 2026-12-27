import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Whether the phone's settings ask for less motion: a function, asked when something moves. */
export function useLessMotion() {
  const less = useRef(false);
  useEffect(() => {
    let here = true;
    const set = (reduced) => {
      if (here) less.current = Boolean(reduced);
    };
    AccessibilityInfo.isReduceMotionEnabled?.().then(set, () => {});
    const change = AccessibilityInfo.addEventListener?.('reduceMotionChanged', set);
    return () => {
      here = false;
      change?.remove?.();
    };
  }, []);
  return useCallback(() => less.current, []);
}
