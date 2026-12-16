/**
 * The plan canvas's viewport moved over a moment rather than at once, as form0-react's
 * `legacy/view-motion.js` (G34 hand test, 2026-12-16: framing what a question names, and going
 * back after it, jumped). Viewports are `{ x, y, scale }` (screen = point × scale + x, y); a move
 * eases there over VIEW_MOTION_MS, at once when the system asks for less motion; a touch or a zoom
 * button stops it where it is.
 */

export const VIEW_MOTION_MS = 300;

const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * The viewport a fraction `e` of the way from `from` to `to`: the scale changes by the same ratio
 * at each step and the point under `anchor` (screen pixels) moves in a straight line, so the move
 * reads as one glide, not a pan and a zoom pulling apart.
 */
export function viewportBetween(from, to, e, anchor) {
  const scale = from.scale * (to.scale / from.scale) ** e;
  const under = (view, axis) => (anchor[axis] - view[axis]) / view.scale;
  const at = (axis) =>
    anchor[axis] -
    (under(from, axis) + (under(to, axis) - under(from, axis)) * e) * scale;
  return { x: at("x"), y: at("y"), scale };
}

const same = (a, b) => a.x === b.x && a.y === b.y && a.scale === b.scale;

/**
 * Moves a canvas's viewport (`viewport`: its getViewport and setViewport) to `target`, eased about
 * `anchor`; at once when `reduced`. Returns the move: its `target` and its `stop()`, or null when
 * there was nothing to move or it moved at once.
 */
export function moveViewport(viewport, target, { anchor, reduced = false }) {
  const from = viewport.getViewport();
  if (same(from, target)) return null;
  if (reduced || typeof requestAnimationFrame !== "function") {
    viewport.setViewport(target);
    return null;
  }
  let start = null;
  let frame = 0;
  const step = (time) => {
    start ??= time;
    const t = Math.min(1, (time - start) / VIEW_MOTION_MS);
    if (t === 1) {
      frame = 0;
      move.running = false;
      return viewport.setViewport(target);
    }
    viewport.setViewport(viewportBetween(from, target, easeInOut(t), anchor));
    frame = requestAnimationFrame(step);
  };
  const move = {
    target,
    running: true,
    stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      move.running = false;
    },
  };
  frame = requestAnimationFrame(step);
  return move;
}
