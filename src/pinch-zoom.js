// Geometry for supporting images: the size an image is shown at, and pinch to zoom.
//
// Zoom model: the image is centred in a larger pinch area (the image sheet's body). Its transform
// is a translation (tx, ty) then a scale around its centre, so a point p measured from the
// centre is drawn at t + s·p. Pure functions: the component feeds them touch positions in page
// coordinates and the area's centre, which is also the image's.

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;

/**
 * The size an image is shown at inside a box: its own shape, never enlarged.
 * @param {{ width: number, height: number } | null} natural
 * @param {number} maxWidth
 * @param {number} maxHeight
 * @returns {{ width: number, height: number } | null} null when the size is not known
 */
export function fitImage(natural, maxWidth, maxHeight) {
  if (!natural || !(natural.width > 0) || !(natural.height > 0)) return null;
  if (!(maxWidth > 0) || !(maxHeight > 0)) return null;
  const ratio = Math.min(1, maxWidth / natural.width, maxHeight / natural.height);
  return { width: natural.width * ratio, height: natural.height * ratio };
}

/** @param {number} scale */
export function clampScale(scale) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/**
 * Keeps the zoomed image in its area: along each axis, an image wider than the area may move
 * until its edge reaches the area's edge; one that still fits stays centred.
 * @param {{ scale: number, tx: number, ty: number }} view
 * @param {{ width: number, height: number }} image the image's size at 1x
 * @param {{ width: number, height: number }} [area] the pinch area; the image itself by default
 */
export function clampView(view, image, area = image) {
  const scale = clampScale(view.scale);
  const limitX = Math.max(0, (scale * image.width - area.width) / 2);
  const limitY = Math.max(0, (scale * image.height - area.height) / 2);
  return {
    scale,
    // `|| 0` turns the -0 of a clamp at 1x into 0.
    tx: Math.min(limitX, Math.max(-limitX, view.tx)) || 0,
    ty: Math.min(limitY, Math.max(-limitY, view.ty)) || 0,
  };
}

const midpoint = (touches) => ({
  x: touches.reduce((sum, touch) => sum + touch.x, 0) / touches.length,
  y: touches.reduce((sum, touch) => sum + touch.y, 0) / touches.length,
});
const spread = (touches) =>
  touches.length < 2 ? 0 : Math.hypot(touches[1].x - touches[0].x, touches[1].y - touches[0].y);

/**
 * What a gesture starts from. Taken again whenever the number of fingers changes, so lifting
 * one finger of a pinch continues as a pan without a jump.
 * @param {{ scale: number, tx: number, ty: number }} view the view when the fingers went down
 * @param {{ x: number, y: number }[]} touches page coordinates, first two used
 */
export function startGesture(view, touches) {
  const used = touches.slice(0, 2);
  return { view, count: used.length, focal: midpoint(used), distance: spread(used) };
}

/**
 * The view for the fingers' current positions.
 * - Two fingers: the scale follows their spread, around their midpoint; the point that was
 *   under the midpoint stays under it, so moving both fingers also pans.
 * - One finger: pans, only while zoomed in.
 * @param {ReturnType<typeof startGesture>} start
 * @param {{ x: number, y: number }[]} touches page coordinates
 * @param {{ x: number, y: number }} centre the area's centre, page coordinates
 * @param {{ width: number, height: number }} image the image's size at 1x
 * @param {{ width: number, height: number }} [area] the pinch area; the image itself by default
 */
export function moveGesture(start, touches, centre, image, area = image) {
  const used = touches.slice(0, 2);
  const { view } = start;
  if (start.count >= 2 && used.length >= 2 && start.distance > 0) {
    const scale = clampScale((view.scale * spread(used)) / start.distance);
    const focal = midpoint(used);
    // The image point under the starting midpoint, from the centre, unscaled.
    const px = (start.focal.x - centre.x - view.tx) / view.scale;
    const py = (start.focal.y - centre.y - view.ty) / view.scale;
    return clampView(
      { scale, tx: focal.x - centre.x - scale * px, ty: focal.y - centre.y - scale * py },
      image,
      area
    );
  }
  if (used.length === 1 && view.scale > MIN_SCALE) {
    const focal = midpoint(used);
    return clampView(
      {
        scale: view.scale,
        tx: view.tx + focal.x - start.focal.x,
        ty: view.ty + focal.y - start.focal.y,
      },
      image,
      area
    );
  }
  return view;
}
