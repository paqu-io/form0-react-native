import { useEffect, useState, useSyncExternalStore } from 'react';
import { listenToKeyboard } from '../keyboard-top.js';

/** The keyboard's top edge in window coordinates; Infinity while none is shown. */
export function useKeyboardTop() {
  const [top, setTop] = useState(Infinity);
  useEffect(() => listenToKeyboard({ show: setTop, hide: () => setTop(Infinity) }), []);
  return top;
}

/**
 * Whether the keyboard is there for a form's fields, or about to be.
 * @param {object} keyboard their `useKeyboardAwareScroll`
 */
export const useTypingInFields = (keyboard) =>
  useSyncExternalStore(keyboard.subscribe, keyboard.isUp);
