import { useEffect, useMemo, useRef, useState } from 'react';
import { barTopInForm, keyboardOverlap } from './keyboard-layout.js';
import { KEYBOARD_TOOLBAR_HEIGHT } from './keyboard-toolbar.jsx';
import { listenToKeyboard } from './keyboard-top.js';
import { measureInWindow } from './measure-in-window.js';

const NONE = { visible: false, overlap: 0, bar: 0 };

/**
 * What the keyboard covers of a form's scroll view, and where the keyboard's bar stands in it.
 *
 * The form's end can move after the keyboard has said that it is there: an app that keeps clear of
 * the phone's own bar may be told the keyboard's height for it a moment later, and some phones make
 * the window smaller. So both are worked out again whenever the form is laid out, and the bar's
 * place is told from the form's top, which stays where it is.
 * @param {object} keyboard `useKeyboardAwareScroll`'s
 * @returns {{ covered: { visible: boolean, overlap: number, bar: number },
 *   barAt: (overlap: number) => number, onLayout: (event: object) => void }} `barAt`: where the bar
 *   stands over a keyboard that is about to cover that much
 */
export function useCoveredForm(keyboard) {
  const [covered, setCovered] = useState(NONE);
  // The keyboard's top, and the form's part of the window as last told: `{ y, height }`.
  const now = useRef({ top: Infinity, place: null, measured: 0 }).current;

  const follow = useMemo(() => {
    const settle = () => {
      const { top, place } = now;
      if (!place || !Number.isFinite(top)) return;
      const overlap = keyboardOverlap(place, top);
      const bar = barTopInForm(place, top, KEYBOARD_TOOLBAR_HEIGHT);
      keyboard.setKeyboard(true, overlap, top);
      setCovered((current) =>
        current.visible && current.overlap === overlap && current.bar === bar
          ? current
          : { visible: true, overlap, bar }
      );
    };
    const measure = () => {
      const mine = ++now.measured;
      measureInWindow(keyboard.scrollRef.current).then((place) => {
        // A form hidden under another screen has no size.
        if (mine !== now.measured || !(place?.height > 0)) return;
        now.place = place;
        settle();
      });
    };
    return {
      show(top) {
        now.top = top;
        settle();
        measure();
      },
      hide() {
        now.top = Infinity;
        keyboard.setKeyboard(false, 0);
        setCovered(NONE);
      },
      onLayout({ nativeEvent }) {
        const { height } = nativeEvent.layout;
        if (!(height > 0)) return;
        // Its new end at once: where it starts is asked for, and answered a little later.
        if (now.place) now.place = { ...now.place, height };
        settle();
        measure();
      },
    };
  }, [keyboard, now]);

  useEffect(() => {
    keyboard.state.covers = (top, place = now.place) => keyboardOverlap(place, top);
    return listenToKeyboard(follow);
  }, [keyboard, follow, now]);

  return {
    covered,
    barAt: (overlap) => (now.place?.height ?? 0) - overlap - KEYBOARD_TOOLBAR_HEIGHT,
    onLayout: follow.onLayout,
  };
}
