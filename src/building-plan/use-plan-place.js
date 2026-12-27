import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Where the plan's part of the screen is: its size, its top in the window (the keyboard's
 * coordinates) and its corner on the page (a finger's). `height` stays as it was while `held` or
 * while the keyboard is up, so the plan isn't drawn again smaller on a phone whose window shrinks
 * for the keyboard; `now` is what there is.
 * @param {{ held: boolean, keyboardTop: number }} options
 */
export function usePlanPlace({ held, keyboardTop }) {
  const ref = useRef(null);
  const corner = useRef({ x: 0, y: 0 });
  const steady = !held && !Number.isFinite(keyboardTop);
  const last = useRef(steady);
  last.current = steady;
  const [place, setPlace] = useState(null);

  const settle = useCallback((current) => {
    if (!current) return current;
    const { now, full, width, height } = current;
    return height === now && width === full ? current : { ...current, width: full, height: now };
  }, []);

  const onLayout = useCallback(({ nativeEvent }) => {
    const { width, height } = nativeEvent.layout;
    // A screen hidden under another one has no size.
    if (!(width > 0) || !(height > 0)) return;
    setPlace((current) => {
      const next = { top: 0, height, width, ...current, now: height, full: width };
      // Turned, the screen has another width: nothing to hold on to.
      return last.current || width !== next.width ? { ...next, width, height } : next;
    });
    ref.current?.measure?.((_x, _y, _width, _height, pageX, pageY) => {
      if (Number.isFinite(pageX)) corner.current = { x: pageX, y: pageY };
    });
    ref.current?.measureInWindow?.((_x, y) => {
      if (Number.isFinite(y))
        setPlace((current) => (!current || current.top === y ? current : { ...current, top: y }));
    });
  }, []);

  useEffect(() => {
    if (steady) setPlace(settle);
  }, [steady, settle]);

  return { ref, onLayout, place, steady, cornerOf: useCallback(() => corner.current, []) };
}
