// Pulling the fields up over the plan and pushing them down again. Pure functions; the sheet
// applies them (`use-raised-sheet.js`). `raised` goes from 0, the plan in sight, to 1.

// Pulled up this far, the panel of an element opens the element's fields.
const PULL = 24;
// The sheet goes on where a finger leaves it after this share of its way, or at this speed (points
// a millisecond): an easy swipe, not a throw.
const GOES_ON = 0.2;
const SWIPE = 0.3;
// A list dragged past its top this far, or let go there at this speed, pulls its sheet down. (Its
// speed is in the screen's own pixels on Android, whichever way it goes.)
const PAST_TOP = 36;
const LIST_SPEED = 0.5;

/**
 * Where the sheet is while a finger drags it.
 * @param {{ from: number, dy: number, travel: number }} drag `dy` the finger's way since it went
 *   down (positive downwards), `travel` the sheet's whole way
 */
export function pulledTo({ from, dy, travel }) {
  if (!(travel > 0)) return from;
  return Math.min(1, Math.max(0, from - dy / travel));
}

/** How far under its place the sheet is while a finger pulls it down from there, in points. */
export const pulledDown = ({ dy, travel }) => Math.min(Math.max(0, travel), Math.max(0, dy));

/**
 * Whether the sheet is up once the finger lifts: where a swipe points, else on to where it was
 * being pulled, else back to where it came from.
 * @param {{ from: number, raised: number, vy: number }} drag
 */
export function staysRaised({ from, raised, vy }) {
  if (Math.abs(vy) > SWIPE) return vy < 0;
  if (Math.abs(raised - from) > GOES_ON) return raised > from;
  return from > 0.5;
}

/** Whether a drag of the panel asked for the element's fields. */
export const pulledUp = ({ dy, vy }) => dy < -PULL || vy < -SWIPE;

/**
 * Whether the sheet's own list, let go after a drag that began at its top, asked for the sheet to go
 * down: where the system scrolls, the sheet isn't told of the finger.
 * @param {{ contentOffset?: { y: number }, velocity?: { y: number } }} end the scroll's end
 */
export function pulledPastTop({ contentOffset, velocity }) {
  const y = contentOffset?.y ?? 0;
  return y < -PAST_TOP || (y <= 0 && Math.abs(velocity?.y ?? 0) > LIST_SPEED);
}
