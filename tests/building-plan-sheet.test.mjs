import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pulledPastTop,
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

test('the fields at their top, dragged further down, push the sheet down', () => {
  const end = (y, speed) => pulledPastTop({ contentOffset: { y }, velocity: { y: speed } });
  assert.equal(end(0, 1.2), true, 'Android stops them at the top');
  assert.equal(end(-60, 0), true, 'iOS lets them past it');
  assert.equal(end(0, 0.1), false);
  assert.equal(end(120, -2), false, 'scrolled instead');
  assert.equal(pulledPastTop({}), false);
});

test("an element's panel pulled up opens its fields; pushed down or barely moved, nothing", () => {
  assert.equal(pulledUp({ dy: -40, vy: -0.2 }), true);
  assert.equal(pulledUp({ dy: -12, vy: -0.5 }), true);
  assert.equal(pulledUp({ dy: -12, vy: -0.2 }), false);
  assert.equal(pulledUp({ dy: 60, vy: 0.4 }), false);
});
