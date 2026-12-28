import assert from 'node:assert/strict';
import test from 'node:test';
import {
  coveredBy,
  listEnd,
  pulledTo,
  pulledUp,
  staysRaised,
} from '../src/building-plan/sheet-pull.js';

// The fields' sheet over the plan: 0 is down, 1 up, `travel` the way between them.

test('the sheet follows the finger and stops at both ends', () => {
  assert.equal(pulledTo({ from: 0, dy: -100, travel: 400 }), 0.25);
  assert.equal(pulledTo({ from: 1, dy: 100, travel: 400 }), 0.75);
  assert.equal(pulledTo({ from: 0, dy: -900, travel: 400 }), 1);
  assert.equal(pulledTo({ from: 0, dy: 50, travel: 400 }), 0);
  assert.equal(pulledTo({ from: 1, dy: 50, travel: 0 }), 1, 'no way to go before the first layout');
});

test('let go, it goes on where it was pulled or swiped, and back after less', () => {
  assert.equal(staysRaised({ from: 1, raised: 0.75, vy: 0 }), false);
  assert.equal(staysRaised({ from: 1, raised: 0.9, vy: 0.1 }), true);
  assert.equal(staysRaised({ from: 0, raised: 0.25, vy: 0 }), true);
  assert.equal(staysRaised({ from: 0, raised: 0.1, vy: 0 }), false);
  assert.equal(staysRaised({ from: 1, raised: 0.95, vy: 0.4 }), false, 'an easy swipe down');
  assert.equal(staysRaised({ from: 1, raised: 0.6, vy: -0.4 }), true, 'changed their mind');
});

test("an element's panel pulled up opens its fields; pushed down or barely moved, nothing", () => {
  assert.equal(pulledUp({ dy: -40, vy: -0.2 }), true);
  assert.equal(pulledUp({ dy: -12, vy: -0.5 }), true);
  assert.equal(pulledUp({ dy: -12, vy: -0.2 }), false);
  assert.equal(pulledUp({ dy: 60, vy: 0.4 }), false);
});

test("the plan is covered by what is over it, Show's sheet and the issues' above the panel", () => {
  // The panel under the plan is 160 high; the fields leave 200 of the plan.
  const over = (what) =>
    coveredBy({ place: { height: 700 }, planHeight: 540, strip: 200, sheetHeight: 0, ...what });
  assert.equal(over({}), 0);
  assert.equal(over({ fieldsUp: true }), 340);
  assert.equal(over({ sheetHeight: 500 }), 340, 'as tall as the fields');
  assert.equal(over({ sheetHeight: 250 }), 90);
  assert.equal(over({ sheetHeight: 120 }), 0, 'no higher than the panel');
  assert.equal(over({ sheetHeight: 250, fieldsUp: true }), 340, 'over the fields');
  assert.equal(over({ typingTop: 380 }), 160);
  assert.equal(coveredBy({ place: null }), 0);
});

test('a list of fields scrolls to its last field and the room after it', () => {
  assert.equal(listEnd({ fields: 1500, height: 780, padding: 32 }), 752);
  assert.equal(listEnd({ fields: 1500, height: 780, padding: 32 + 220 }), 972, 'part of it unseen');
  assert.equal(listEnd({ fields: 300, height: 780, padding: 32 }), 0, 'all of it in sight');
});
