import { useEffect, useLayoutEffect, useState } from 'react';

// Android tells of its keyboard only once it is open: until then the panel goes to where the
// keyboard ended last time, this long at most (a keyboard of one's own shows none).
const WAIT_MS = 700;
let lastLift = 0;

/**
 * How far over the bottom the typing panel stands: on the keyboard, or where it is about to be.
 * @param {{ typing: boolean, keyboardShown: boolean, overlap: number }} options `overlap`: how much
 *   of the plan's part of the screen the keyboard covers
 */
export function useKeyboardLift({ typing, keyboardShown, overlap }) {
  const [waits, setWaits] = useState(false);
  useLayoutEffect(() => {
    setWaits(typing);
    if (!typing) return undefined;
    const timer = setTimeout(() => setWaits(false), WAIT_MS);
    return () => clearTimeout(timer);
  }, [typing]);
  useEffect(() => {
    if (typing && keyboardShown) lastLift = overlap;
  }, [typing, keyboardShown, overlap]);
  if (!typing) return 0;
  if (keyboardShown) return overlap;
  return waits ? lastLift : 0;
}
