// Pulling the fields up over the plan and pushing them down again. Pure functions; the sheet
// applies them (`use-raised-sheet.js`). `raised` goes from 0, the plan in sight, to 1. It goes on
// where a finger leaves it as the form's other sheets do.
import { CLOSE_SHARE, FLICK_SPEED } from '../sheet-drag.js';

// Pulled up this far, the panel of an element opens the element's fields.
const PULL = 24;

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
  if (Math.abs(vy) > FLICK_SPEED) return vy < 0;
  if (Math.abs(raised - from) > CLOSE_SHARE) return raised > from;
  return from > 0.5;
}

/** Whether a drag of the panel asked for the element's fields. */
export const pulledUp = ({ dy, vy }) => dy < -PULL || vy < -FLICK_SPEED;

/**
 * How much of the plan's bottom lies under what is over it: the typing panel, an entry's fields, a
 * sheet.
 * @param {object} options
 * @param {{ height: number } | null} options.place the entry's part of the screen, down to its end
 * @param {number} options.planHeight
 * @param {number} options.strip what the fields leave of the plan
 * @param {number | null} options.typingTop where the typing panel starts, if it is there
 * @param {boolean} options.fieldsUp they lie over the plan, not under it
 * @param {number} options.sheetHeight Show's or the issues', from the bottom of the screen
 */
export function coveredBy({ place, planHeight, strip, typingTop, fieldsUp, sheetHeight }) {
  if (!place) return 0;
  if (typingTop != null) return planHeight - typingTop;
  const underSheet = sheetHeight - (place.height - planHeight);
  return Math.max(0, underSheet, fieldsUp ? planHeight - strip : 0);
}

/**
 * How far a list of fields scrolls.
 * @param {{ fields: number, height: number, padding: number }} list the height of its fields, its
 *   own, and the room after the last field
 */
export const listEnd = ({ fields, height, padding }) => Math.max(0, fields + padding - height);
