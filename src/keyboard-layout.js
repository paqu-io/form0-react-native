// Pure geometry for keeping the focused field above the keyboard. No React Native imports, so
// it runs under `node --test`.
//
// All rectangles are window coordinates as returned by `measureInWindow`: { y, height }.

/**
 * The keyboard's top edge in window coordinates (those of `measureInWindow`).
 *
 * Android reports `screenY` from the top of the screen, and a `height` without the phone's own bar
 * at the bottom. Where the window keeps clear of the phone's bars the two do not line up (a
 * Pixel-sized phone: screenY 549, while the keyboard starts at 503 in the window, 46 lower being
 * the status bar): the keyboard then ends at the window's bottom, so its top is the window height
 * minus its height. Where the window is the whole screen (edge to edge, as from Android 16),
 * `screenY` is in its coordinates, and the height is short by the phone's bar. iOS reports
 * `screenY` in the window's coordinates, which is used as is.
 * @param {{platform: string, end: {height?: number, screenY?: number}, windowHeight: number,
 *   screenHeight?: number}} params
 * @returns {number} Infinity when no keyboard is shown
 */
export function keyboardTopInWindow({ platform, end = {}, windowHeight, screenHeight }) {
  const height = Number(end.height);
  if (!(height > 0)) return Infinity;
  const told = Number.isFinite(end.screenY) && end.screenY > 0;
  const keepsClear = platform === 'android' && !(Math.abs(screenHeight - windowHeight) < 1);
  return told && !keepsClear ? end.screenY : windowHeight - height;
}

/**
 * How much of the scroll viewport the keyboard covers.
 *
 * On Android without edge-to-edge the window is resized before `keyboardDidShow`, so the
 * viewport already ends above the keyboard and this is 0. With edge-to-edge (and on iOS) the
 * viewport reaches under the keyboard and this is the covered height.
 * @param {{y: number, height: number} | null} viewport
 * @param {number} keyboardTop window y of the keyboard's top edge; Infinity when hidden
 * @returns {number}
 */
export function keyboardOverlap(viewport, keyboardTop) {
  if (!viewport || !Number.isFinite(keyboardTop)) return 0;
  return Math.max(0, Math.round(viewport.y + viewport.height - keyboardTop));
}

/**
 * Scroll change (positive scrolls the content up) that shows `target` between the top of the
 * viewport and the keyboard, `offset` away from both edges.
 *
 * `target` is the whole field: label, control and error row. When the field is taller than
 * the visible area, `input` (the control alone) is aligned instead, so the place being typed
 * in is what stays visible.
 * @param {object} params
 * @param {{y: number, height: number}} params.target
 * @param {{y: number, height: number} | null} [params.input]
 * @param {{y: number, height: number}} params.viewport
 * @param {number} [params.overlap] part of the viewport covered by the keyboard
 * @param {number} [params.toolbarHeight] keyboard toolbar shown above the keyboard
 * @param {number} [params.offset] gap kept between the field and the visible edges
 * @returns {number} 0 when the field is already fully visible
 */
export function keyboardScrollDelta({
  target,
  input = null,
  viewport,
  overlap = 0,
  toolbarHeight = 0,
  offset = 16,
}) {
  if (!target || !viewport) return 0;
  const visibleTop = offset;
  const visibleBottom = viewport.height - overlap - toolbarHeight - offset;
  if (visibleBottom <= visibleTop) return 0;
  const room = visibleBottom - visibleTop;

  const fits = target.height <= room;
  const subject = fits || !input ? target : input;
  const top = subject.y - viewport.y;
  const bottom = top + subject.height;

  if (top < visibleTop) return Math.round(top - visibleTop);
  if (bottom > visibleBottom) {
    // Never push the subject's top above the visible top.
    return Math.round(Math.min(bottom - visibleBottom, top - visibleTop));
  }
  return 0;
}

/**
 * Order of focusable inputs as they appear on screen: top to bottom, then left to right.
 * Inputs within `rowTolerance` pixels vertically count as one row.
 * @param {Array<{name: string, y: number, x?: number}>} entries
 * @param {number} [rowTolerance]
 * @returns {string[]} names in screen order
 */
export function orderByPosition(entries, rowTolerance = 8) {
  return [...entries]
    .sort((a, b) => (Math.abs(a.y - b.y) <= rowTolerance ? (a.x ?? 0) - (b.x ?? 0) : a.y - b.y))
    .map((entry) => entry.name);
}

/**
 * The name of the input before or after `current` in `ordered`, or null at either end.
 * @param {string[]} ordered
 * @param {string | null} current
 * @param {1 | -1} direction
 */
export function adjacentName(ordered, current, direction) {
  const index = ordered.indexOf(current);
  if (index === -1) return null;
  return ordered[index + direction] ?? null;
}
