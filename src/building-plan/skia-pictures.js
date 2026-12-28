/**
 * Pictures on their way to Skia's own view, which can miss one: given while the view draws the one
 * before, or while it is only being made, it isn't drawn until something newer comes. A plan opened
 * again then stayed empty until it was zoomed (on a phone, 2026-12-27; Skia 2.14, `RNSkView.h`:
 * `redraw` and a finished draw both forget what was asked for meanwhile). So the last one is given
 * again once nothing newer has come for a moment, and a second time for a slow phone.
 */
const AGAIN_MS = [60, 240];

/**
 * @param {(picture: object) => void} give
 * @returns {{ give: (picture: object) => void, stop: () => void }}
 */
export function pictureGiver(give) {
  let timer = null;
  const again = (picture, times) => {
    if (!times.length) return;
    timer = setTimeout(() => {
      give(picture);
      again(picture, times.slice(1));
    }, times[0]);
  };
  const stop = () => clearTimeout(timer);
  return {
    give(picture) {
      stop();
      give(picture);
      again(picture, AGAIN_MS);
    },
    stop,
  };
}
