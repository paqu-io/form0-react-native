/**
 * The plan canvas while a plan question is open on it (G34, 2026-12-15), as web's: what the
 * question names is drawn over the plan (`question-marks.jsx`), the canvas only pans and
 * pinch-zooms, it moves so what the question names sits above the sheet, and goes back to where it
 * was once the question is answered. Points are the canvas's (32 units a metre), viewports
 * `{ x, y, scale }` (screen = point × scale + x, y).
 */
import { BUILDING_PLAN_ZOOM_LIMITS } from "form0-core";

// A name's pill, in screen pixels: its height, its text's side padding, its gap from the edge,
// and the width of a character of its 12 px text (0.6 em, as the room names estimate it).
const PILL_HEIGHT = 20;
const PILL_PADDING = 8;
const PILL_GAP = 6;
const CHARACTER = 7.2;
// What framing keeps clear around the marks and their names, in screen pixels.
const MARGIN = 16;

/** A mark's pill at `scale`: its box, centred off `tag.at` along `tag.normal`. */
export function questionPill(mark, scale) {
  const width = (String(mark.label).length * CHARACTER + PILL_PADDING * 2) / scale;
  const height = PILL_HEIGHT / scale;
  const { at, normal } = mark.tag;
  const reach =
    PILL_GAP / scale +
    (Math.abs(normal.x) * width) / 2 +
    (Math.abs(normal.y) * height) / 2;
  const centre = { x: at.x + normal.x * reach, y: at.y + normal.y * reach };
  return {
    x: centre.x - width / 2,
    y: centre.y - height / 2,
    width,
    height,
    centre,
  };
}

function bounds(marks, scale) {
  const points = marks.flatMap((mark) => {
    const pill = mark.label ? questionPill(mark, scale) : null;
    return [
      ...mark.polygons.flat(),
      ...(pill
        ? [
            { x: pill.x, y: pill.y },
            { x: pill.x + pill.width, y: pill.y + pill.height },
          ]
        : []),
    ];
  });
  if (!points.length) return null;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/**
 * The viewport that shows what the question names in the canvas's visible part (`area`, screen
 * pixels from the canvas's top left: the part above the sheet), moved the least it can; zoomed
 * out only when it doesn't fit there.
 * @param {Array<object>} marks
 * @param {{ x: number, y: number, scale: number }} viewport
 * @param {{ width: number, height: number }} area
 */
export function frameQuestionViewport(marks, viewport, area) {
  const inner = {
    left: MARGIN,
    top: MARGIN,
    right: area.width - MARGIN,
    bottom: area.height - MARGIN,
  };
  if (!(inner.right - inner.left > 40) || !(inner.bottom - inner.top > 40))
    return viewport;
  let scale = viewport.scale;
  let box = bounds(marks || [], scale);
  if (!box) return viewport;
  const fit = Math.min(
    (inner.right - inner.left) / Math.max((box.right - box.left) * scale, 1),
    (inner.bottom - inner.top) / Math.max((box.bottom - box.top) * scale, 1),
  );
  if (fit < 1) {
    scale = Math.max(BUILDING_PLAN_ZOOM_LIMITS.min, scale * fit * 0.98);
    box = bounds(marks, scale);
    return {
      scale,
      x: (inner.left + inner.right) / 2 - ((box.left + box.right) / 2) * scale,
      y: (inner.top + inner.bottom) / 2 - ((box.top + box.bottom) / 2) * scale,
    };
  }
  const shift = (low, high, from, min, max) =>
    low * scale + from < min
      ? min - (low * scale + from)
      : high * scale + from > max
        ? max - (high * scale + from)
        : 0;
  return {
    scale,
    x: viewport.x + shift(box.left, box.right, viewport.x, inner.left, inner.right),
    y: viewport.y + shift(box.top, box.bottom, viewport.y, inner.top, inner.bottom),
  };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * The viewport a pan (one finger) or a pinch (two) gives while a question is open: from `start`
 * (the touches and viewport when it began) to `touches`.
 * @param {{ touches: Array<{ x: number, y: number }>, viewport: object }} start
 * @param {Array<{ x: number, y: number }>} touches
 */
export function questionGesture(start, touches) {
  const from = start.viewport;
  if (start.touches.length > 1 && touches.length > 1) {
    const { min, max } = BUILDING_PLAN_ZOOM_LIMITS;
    const scale = Math.min(
      max,
      Math.max(
        min,
        (from.scale * distance(touches[0], touches[1])) /
          Math.max(distance(start.touches[0], start.touches[1]), 1),
      ),
    );
    const before = middle(start.touches[0], start.touches[1]);
    const now = middle(touches[0], touches[1]);
    const point = { x: (before.x - from.x) / from.scale, y: (before.y - from.y) / from.scale };
    return { scale, x: now.x - point.x * scale, y: now.y - point.y * scale };
  }
  return {
    ...from,
    x: from.x + touches[0].x - start.touches[0].x,
    y: from.y + touches[0].y - start.touches[0].y,
  };
}
