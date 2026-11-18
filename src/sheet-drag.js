// Dragging a bottom sheet by its handle and header. Pure functions; the sheet applies them.
//
// A sheet has two stops: where it opened (`initial`) and as tall as the screen allows
// (`expanded`). Dragging up grows the sheet; dragging down past where it opened moves it down
// instead, and letting go far enough down (or with a quick flick) closes it. Otherwise it settles
// on the nearer stop, or on the one a flick points to.

// Letting go after moving down by this share of the opening height closes the sheet.
export const CLOSE_SHARE = 0.3;
// PanResponder speeds are in pixels per millisecond; above this a release counts as a flick.
export const FLICK_SPEED = 0.9;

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
