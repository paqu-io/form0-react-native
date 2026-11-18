import test from 'node:test';
import assert from 'node:assert/strict';
import { dragFrame, dragEnd, CLOSE_SHARE } from '../src/sheet-drag.js';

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
