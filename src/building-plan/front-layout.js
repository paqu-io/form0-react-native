/**
 * How Front, a wall seen from inside its room, and 3D stand on a phone's plan (core's
 * `setFrontLayout` and `set3dMargin`): clear of what lies over them. Front's heights are on the
 * left only, or the wall is drawn too small.
 */

// Under the row with the switch and the wall's name; over the buttons and the small map
// (`plan-top.jsx`, `plan-over.jsx`).
const TOP = 72;
const MAP_LEFT = 12;
const MAP_BOTTOM = 66;
const OVER_MAP = 240;
// On a plan this low the wall needs the map's room.
const LOW = 476;
const OVER_BUTTONS = 152;

/**
 * @param {{ whole: boolean, height: number }} options `whole`: the plan of a room's entry, `height`
 *   points high; else the strip of it over an entry's fields, too low for lengths
 */
export function frontLayout({ whole, height }) {
  if (!whole)
    return { margin: { left: 20, right: 20, top: 60, bottom: 14 }, lengths: false, map: null };
  const map = height >= LOW ? { left: MAP_LEFT, bottom: MAP_BOTTOM } : null;
  return {
    margin: { left: 14, right: 20, top: TOP, bottom: map ? OVER_MAP : OVER_BUTTONS },
    lengths: true,
    heights: 'left',
    map,
  };
}

/**
 * What stands over 3D, under and over which it is fitted: the row with the switch and the buttons;
 * on a strip, that row alone, and only over an element's fields (`topRow`).
 */
export function view3dMargin({ whole, topRow }) {
  if (whole) return { top: 58, bottom: 50 };
  return { top: topRow ? 44 : 0, bottom: 10 };
}
