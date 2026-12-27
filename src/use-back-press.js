import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/**
 * Android's back, taken over while `active`.
 * @param {boolean} active
 * @param {() => void} onBack
 */
export function useBackPress(active, onBack) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    if (!active) return undefined;
    const heard = BackHandler.addEventListener?.('hardwareBackPress', () => {
      latest.current();
      return true;
    });
    return () => heard?.remove?.();
  }, [active]);
}
