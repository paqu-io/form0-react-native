// Dragging a bottom sheet by its handle and header, or by its list once that is at its top. Pure
// functions; the sheets apply them: the form's (`use-sheet-drag.js`) and the one with the fields
// over a building plan (`building-plan/use-raised-sheet.js`), which feel the same.
//
// A sheet has two stops: where it opened (`initial`) and as tall as the screen allows
// (`expanded`). Dragging up grows the sheet; dragging down past where it opened moves it down
// instead, and letting go far enough down (or with a quick flick) closes it. Otherwise it settles
// on the nearer stop, or on the one a flick points to.

// Letting go after moving down by this share of the opening height closes the sheet.
export const CLOSE_SHARE = 0.2;
// PanResponder speeds are in pixels per millisecond; above this a release counts as a flick: an
// easy swipe, not a throw.
export const FLICK_SPEED = 0.3;
// A list dragged past its top this far, or let go there at this speed, pulls its sheet down. (Its
// speed is in the screen's own pixels on Android, whichever way it goes.)
const PAST_TOP = 36;
const LIST_SPEED = 0.5;

/** Up and down only, taken even from a button; sideways is the buttons' own scrolling. */
export const isPull = (_event, { dx, dy }) => Math.abs(dy) > 5 && Math.abs(dy) > Math.abs(dx);

/**
 * For what is on a sheet: a finger that nothing else took as it went down. A list still scrolls it.
 *
 * A phone's Modal takes such a finger, and then only what is around the finger's owner is asked
 * about its way. So what can be pulled in a Modal takes the finger itself, or has this in it.
 */
export const TAKES_FINGER = { onStartShouldSetResponder: () => true };

/**
 * A pull on a sheet, for PanResponder.
 * @param {{ grant: () => void, move: (dy: number) => void,
 *   release: (dy: number, vy: number) => void }} sheet told only of a finger that moves
 * @param {{ asks: (event: object, move: { dx: number, dy: number }) => boolean,
 *   atOnce?: boolean }} how `asks`: whether a finger's way pulls it; `atOnce`: nothing to press
 *   there, the finger is taken as it goes down and the sheet follows from the first point
 */
export function pullOf(sheet, { asks, atOnce = false }) {
  let moves = false;
  const release = (_event, { dy, vy }) => {
    if (moves) sheet.release(dy, vy);
  };
  return {
    ...(atOnce ? { onStartShouldSetPanResponder: () => true } : null),
    onMoveShouldSetPanResponderCapture: asks,
    onMoveShouldSetPanResponder: asks,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      moves = false;
    },
    onPanResponderMove: (_event, { dy }) => {
      if (!moves) sheet.grant();
      moves = true;
      sheet.move(dy);
    },
    onPanResponderRelease: release,
    onPanResponderTerminate: release,
  };
}

/**
 * Whether a sheet's own list, let go after a drag that began at its top, asked for the sheet to go
 * down: where the system scrolls, the sheet isn't told of the finger.
 * @param {{ contentOffset?: { y: number }, velocity?: { y: number } }} end the scroll's end
 */
export function pulledPastTop({ contentOffset, velocity }) {
  const y = contentOffset?.y ?? 0;
  return y < -PAST_TOP || (y <= 0 && Math.abs(velocity?.y ?? 0) > LIST_SPEED);
}

/**
 * The sheet while a finger drags it.
 * @param {{ startHeight: number, dy: number, initial: number, expanded: number }} drag
 *   `dy` is the finger's movement since it went down (positive downwards)
 * @returns {{ height: number, offset: number }} offset: how far the sheet is moved down
 */
export function dragFrame({ startHeight, dy, initial, expanded }) {
  const wanted = startHeight - dy;
  if (wanted >= initial)
    return { height: Math.min(wanted, Math.max(expanded, initial)), offset: 0 };
  return { height: initial, offset: initial - wanted };
}

/**
 * Where the sheet goes when the finger lifts.
 * @param {{ startHeight: number, dy: number, vy: number, initial: number, expanded: number,
 *   canClose: boolean }} drag
 * @returns {{ close: true } | { height: number }}
 */
export function dragEnd({ startHeight, dy, vy, initial, expanded, canClose }) {
  const { height, offset } = dragFrame({ startHeight, dy, initial, expanded });
  if (canClose && offset > 0 && (offset > initial * CLOSE_SHARE || vy > FLICK_SPEED)) {
    return { close: true };
  }
  if (!(expanded > initial)) return { height: initial };
  if (vy < -FLICK_SPEED) return { height: expanded };
  if (vy > FLICK_SPEED) return { height: initial };
  return { height: height - initial > (expanded - initial) / 2 ? expanded : initial };
}
