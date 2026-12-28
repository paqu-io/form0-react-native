/**
 * A value typed in an entry goes to the plan when its field is left, and that is also when the sheet
 * with the fields goes down and the plan slides to its place. Working the plan out keeps a phone
 * from drawing for a moment, so it waits for what is on its way.
 */

// However long something goes on moving, a finger on 3D for one, the edit is made by then.
const MOST_MS = 2000;

/**
 * Resolves once `isStill()` answers true, asked at each frame, or after `MOST_MS`; where it does
 * already, right away.
 * @param {() => boolean} isStill
 * @param {{ nextFrame?: Function, now?: () => number }} [options]
 * @returns {Promise<void>}
 */
export function whenStill(isStill, options = {}) {
  const { nextFrame = requestAnimationFrame, now = Date.now } = options;
  if (isStill()) return Promise.resolve();
  const latest = now() + MOST_MS;
  return new Promise((resolve) => {
    const look = () => (isStill() || now() >= latest ? resolve() : nextFrame(look));
    nextFrame(look);
  });
}
