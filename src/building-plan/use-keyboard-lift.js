import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

// Android tells of its keyboard late: until then the panel goes to where the keyboard ended last
// time, this long at most (a keyboard of one's own shows none).
const WAIT_MS = 700;
let lastLift = 0;

/**
 * How far over the bottom the typing panel stands: on the keyboard, or where it is about to be.
 * @param {{ typing: boolean, keyboardShown: boolean, overlap: number }} options `overlap`: how much
 *   of the plan's part of the screen the keyboard covers
 * @returns {{ lift: number, expectKeyboard: () => void }} `expectKeyboard`: its field was touched
 */
export function useKeyboardLift({ typing, keyboardShown, overlap }) {
  const [waits, setWaits] = useState(false);
  const [touches, setTouches] = useState(0);
  useLayoutEffect(() => {
    setWaits(typing);
    if (!typing) return undefined;
    const timer = setTimeout(() => setWaits(false), WAIT_MS);
    return () => clearTimeout(timer);
  }, [typing, touches]);
  useEffect(() => {
    if (!typing || !keyboardShown) return;
    lastLift = overlap;
    // Put away again at once, it isn't waited for.
    setWaits(false);
  }, [typing, keyboardShown, overlap]);
  const expectKeyboard = useCallback(() => setTouches((count) => count + 1), []);
  const lift = !typing ? 0 : keyboardShown ? overlap : waits ? lastLift : 0;
  return { lift, expectKeyboard };
}
