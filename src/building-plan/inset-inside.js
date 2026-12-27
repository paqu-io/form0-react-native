/**
 * How much of the phone's own bar at the bottom is still over the plan's part of the screen: none
 * where the app already keeps clear of it. It goes by the place's height as it is held, not by the
 * room a keyboard leaves: the plan would have another size each time the keyboard comes or goes.
 * @param {object} options
 * @param {{ top: number, height: number } | null} options.place `usePlanPlace`'s
 * @param {number} options.inset the bar's height, from the screen's bottom
 * @param {number} options.windowHeight
 */
export function insetInside({ place, inset, windowHeight }) {
  if (!place || !(inset > 0)) return 0;
  const below = windowHeight - (place.top + place.height);
  return Math.max(0, Math.min(inset, Math.round(inset - below)));
}
