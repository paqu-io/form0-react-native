import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSE_SHARE,
  dragEnd,
  dragFrame,
  isPull,
  pulledPastTop,
  pullOf,
  TAKES_FINGER,
} from '../src/sheet-drag.js';

// A sheet that opened at 400 and may grow to 780.
const stops = { initial: 400, expanded: 780 };

test('dragging up grows the sheet, no further than the expanded stop', () => {
  assert.deepEqual(dragFrame({ startHeight: 400, dy: -150, ...stops }), { height: 550, offset: 0 });
  assert.deepEqual(dragFrame({ startHeight: 400, dy: -900, ...stops }), { height: 780, offset: 0 });
});

test('dragging below where it opened moves the sheet down instead of shrinking it', () => {
  assert.deepEqual(dragFrame({ startHeight: 400, dy: 60, ...stops }), { height: 400, offset: 60 });
  // From the expanded stop, all the way past the opening height.
  assert.deepEqual(dragFrame({ startHeight: 780, dy: 450, ...stops }), { height: 400, offset: 70 });
});

test('letting go settles on the nearer stop', () => {
  const end = (startHeight, dy) => dragEnd({ startHeight, dy, vy: 0, canClose: true, ...stops });
  assert.deepEqual(end(400, -150), { height: 400 });
  assert.deepEqual(end(400, -250), { height: 780 });
  assert.deepEqual(end(780, 150), { height: 780 });
  assert.deepEqual(end(780, 250), { height: 400 });
});

test('a flick goes to the stop it points to', () => {
  const flick = (startHeight, dy, vy) => dragEnd({ startHeight, dy, vy, canClose: true, ...stops });
  assert.deepEqual(flick(400, -30, -1.5), { height: 780 });
  assert.deepEqual(flick(780, 30, 1.5), { height: 400 });
});

test('far enough down, or flicked down below the opening height, closes the sheet', () => {
  const end = (dy, vy) => dragEnd({ startHeight: 400, dy, vy, canClose: true, ...stops });
  assert.deepEqual(end(400 * CLOSE_SHARE + 10, 0), { close: true });
  assert.deepEqual(end(40, 0), { height: 400 });
  assert.deepEqual(end(40, 1.5), { close: true });
  // An easy swipe is enough, a finger that has stopped isn't.
  assert.deepEqual(end(40, 0.4), { close: true });
  assert.deepEqual(end(40, 0.1), { height: 400 });
});

test('a list at its top, dragged further down, pulls its sheet down', () => {
  const end = (y, speed) => pulledPastTop({ contentOffset: { y }, velocity: { y: speed } });
  assert.equal(end(0, 1.2), true, 'Android stops it at the top');
  assert.equal(end(-60, 0), true, 'iOS lets it past it');
  assert.equal(end(0, 0.1), false);
  assert.equal(end(120, -2), false, 'scrolled instead');
  assert.equal(pulledPastTop({}), false);
});

test('without a way to close, the sheet comes back to where it opened', () => {
  assert.deepEqual(dragEnd({ startHeight: 400, dy: 300, vy: 2, canClose: false, ...stops }), {
    height: 400,
  });
});

test('a sheet that opened as tall as allowed only moves down', () => {
  const full = { initial: 780, expanded: 780 };
  assert.deepEqual(dragFrame({ startHeight: 780, dy: -100, ...full }), { height: 780, offset: 0 });
  assert.deepEqual(dragEnd({ startHeight: 780, dy: -100, vy: -2, canClose: true, ...full }), {
    height: 780,
  });
});

test('a handle takes the finger as it goes down, before the Modal does, and follows it', () => {
  // Found on a phone, 2026-12-27: asked only about the finger's way, the handle never got it.
  const told = [];
  const sheet = {
    grant: () => told.push('grant'),
    move: (dy) => told.push(dy),
    release: (dy, vy) => told.push(['release', dy, vy]),
  };
  const handle = pullOf(sheet, { asks: isPull, atOnce: true });
  assert.equal(handle.onStartShouldSetPanResponder(), true);
  assert.equal(TAKES_FINGER.onStartShouldSetResponder(), true, 'and so does the sheet under it');
  assert.equal('onStartShouldSetPanResponder' in pullOf(sheet, { asks: isPull }), false);

  handle.onPanResponderGrant();
  handle.onPanResponderRelease({}, { dy: 0, vy: 0 });
  assert.deepEqual(told, [], 'a touch alone moves nothing');
  handle.onPanResponderGrant();
  handle.onPanResponderMove({}, { dy: 2 });
  handle.onPanResponderMove({}, { dy: 40 });
  handle.onPanResponderRelease({}, { dy: 40, vy: 0.4 });
  assert.deepEqual(told, ['grant', 2, 40, ['release', 40, 0.4]]);
});
