// Pure geometry for keeping the focused field above the keyboard. No React Native imports, so
// it runs under `node --test`.
//
// All rectangles are window coordinates as returned by `measureInWindow`: { y, height }.

// A phone's own bars take less than this together: a window shorter than the screen by more shares
// it with another app.
const BARS_AT_MOST = 160;
// The tallest bar at the bottom of a screen, a tablet's.
const BAR_AT_MOST = 96;

/**
 * The keyboard's top edge in window coordinates (those of `measureInWindow`).
 *
 * Android tells its `screenY` from the top of the screen, and a `height` without the phone's own
 * bar at the bottom. What the window's coordinates start from depends on React Native: under the
 * status bar up to 0.85; from 0.86 there too, or at the window's own top in an app that is edge to
 * edge. The window's height leaves out the phone's bars from 0.86, unless the app is edge to edge;
 * before, it depends on the phone, and `screenY` is used instead. An app that shares the screen
 * with another can't tell where on it it is: there the keyboard ends at the window's bottom.
 *
 * iOS tells `screenY` in the window's coordinates, which is used as is.
 * @param {object} params
 * @param {string} params.platform
 * @param {{ height?: number, screenY?: number }} params.end
 * @param {number} params.windowHeight
 * @param {number} [params.screenHeight]
 * @param {number} [params.statusBar] its height
 * @param {number} [params.reactNative] the minor version, 85 for 0.85
 * @param {boolean} [params.edgeToEdge] what React Native says of the app
 * @returns {number} Infinity when no keyboard is shown
 */
export function keyboardTopInWindow({
  platform,
  end = {},
  windowHeight,
  screenHeight = windowHeight,
  statusBar = 0,
  reactNative = Infinity,
  edgeToEdge = Math.abs(screenHeight - windowHeight) < 1,
}) {
  const { screenY } = end;
  const height = Number(end.height);
  if (!(height > 0)) return Infinity;
  const fromBottom = windowHeight - height;
  if (!(Number.isFinite(screenY) && screenY > 0)) return fromBottom;
  if (platform !== 'android') return screenY;
  if (reactNative < 86)
    return screenHeight - windowHeight > BARS_AT_MOST ? fromBottom : screenY - statusBar;
  if (!edgeToEdge) return fromBottom;
  const bar = screenHeight - screenY - height;
  return bar > 0 && bar <= BAR_AT_MOST ? fromBottom - bar : fromBottom;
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
 * Where the keyboard's bar stands, from the form's top: on the keyboard, or at the form's end where
 * that is higher.
 * @param {{y: number, height: number}} form its part of the window
 * @param {number} keyboardTop
 * @param {number} barHeight
 * @returns {number}
 */
export const barTopInForm = (form, keyboardTop, barHeight) =>
  Math.min(keyboardTop - form.y, form.height) - barHeight;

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
