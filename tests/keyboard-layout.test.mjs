import test from 'node:test';
import assert from 'node:assert/strict';
import {
  keyboardOverlap,
  keyboardTopInWindow,
  keyboardScrollDelta,
  orderByPosition,
  adjacentName,
} from '../src/keyboard-layout.js';

// A phone: the form's scroll viewport runs from y=100 (under the header) to y=844.
const viewport = { y: 100, height: 744 };

test('overlap is the part of the viewport under the keyboard', () => {
  assert.equal(keyboardOverlap(viewport, 544), 300);
  // Android without edge-to-edge: the window was resized, the viewport ends above the keyboard.
  assert.equal(keyboardOverlap({ y: 100, height: 444 }, 560), 0);
  assert.equal(keyboardOverlap(viewport, Infinity), 0);
  assert.equal(keyboardOverlap(null, 544), 0);
});

test('a field already visible above the keyboard does not scroll', () => {
  const target = { y: 200, height: 90 };
  assert.equal(keyboardScrollDelta({ target, viewport, overlap: 300 }), 0);
});

test('the whole field, error row included, ends offset above the keyboard', () => {
  // Field bottom at 700, keyboard top at 544, offset 16: scroll by 700 - (544 - 16) = 172.
  const target = { y: 610, height: 90 };
  const delta = keyboardScrollDelta({ target, viewport, overlap: 300, offset: 16 });
  assert.equal(delta, 172);
  assert.equal(target.y + target.height - delta, 544 - 16);
});

test('the last field of the form scrolls as far as needed (content is padded by the overlap)', () => {
  const target = { y: 780, height: 90 };
  assert.equal(keyboardScrollDelta({ target, viewport, overlap: 300, offset: 16 }), 342);
});

test('the keyboard toolbar is kept clear too', () => {
  const target = { y: 610, height: 90 };
  assert.equal(keyboardScrollDelta({ target, viewport, overlap: 300, toolbarHeight: 44 }), 216);
});

test('a field taller than the visible area aligns its control instead', () => {
  const target = { y: 300, height: 600 };
  const input = { y: 760, height: 48 };
  const delta = keyboardScrollDelta({ target, input, viewport, overlap: 300, offset: 16 });
  assert.equal(input.y + input.height - delta, 544 - 16);
});

test('a field above the visible top scrolls down to it', () => {
  const target = { y: 40, height: 90 };
  assert.equal(keyboardScrollDelta({ target, viewport, overlap: 300, offset: 16 }), -76);
});

test('scrolling never pushes a field top above the visible top', () => {
  const target = { y: 120, height: 400 };
  const delta = keyboardScrollDelta({ target, viewport, overlap: 300, offset: 16 });
  assert.ok(target.y - viewport.y - delta >= 16);
});

test('no visible room means no scroll', () => {
  const target = { y: 610, height: 90 };
  assert.equal(keyboardScrollDelta({ target, viewport, overlap: 740 }), 0);
});

test('inputs are ordered as they appear on screen', () => {
  const order = orderByPosition([
    { name: 'notes', y: 900, x: 16 },
    { name: 'width', y: 300, x: 200 },
    { name: 'length', y: 302, x: 16 },
    { name: 'reference', y: 120, x: 16 },
  ]);
  assert.deepEqual(order, ['reference', 'length', 'width', 'notes']);
  assert.equal(adjacentName(order, 'length', 1), 'width');
  assert.equal(adjacentName(order, 'reference', -1), null);
  assert.equal(adjacentName(order, 'notes', 1), null);
  assert.equal(adjacentName(order, 'missing', 1), null);
});

test('the keyboard top on Android comes from its height, the window without the bars', () => {
  // Measured on an Android phone: screen 914, window 844 (status bar 46 and gesture bar 24
  // outside it), keyboard 341 tall reported at screenY 549.
  const end = { height: 340.95, screenY: 549.33 };
  const clearOfBars = { windowHeight: 844.19, screenHeight: 914.29 };
  const top = keyboardTopInWindow({ platform: 'android', end, ...clearOfBars });
  assert.equal(Math.round(top), 503);
  // The form's scroll view ran from 63 to 728 in the window: 224 of it is covered, not 178.
  assert.equal(keyboardOverlap({ y: 63.24, height: 664.38 }, top), 224);
});

test('the keyboard top on Android where the window is the whole screen is its screenY', () => {
  // The same phone edge to edge: the window's height has the bars in it, the keyboard's hasn't, so
  // the window height minus it is 24 too low, behind the keyboard's top.
  const end = { height: 340.95, screenY: 549.33 };
  const edgeToEdge = { platform: 'android', end, windowHeight: 914.29, screenHeight: 914.29 };
  assert.equal(Math.round(keyboardTopInWindow(edgeToEdge)), 549);
  const clearOfBars = { platform: 'android', end, windowHeight: 844.19, screenHeight: 914.29 };
  assert.equal(Math.round(keyboardTopInWindow(clearOfBars)), 503);
});

test('the keyboard top on iOS is its screenY, and a hidden keyboard has none', () => {
  assert.equal(
    keyboardTopInWindow({ platform: 'ios', end: { height: 336, screenY: 508 }, windowHeight: 844 }),
    508
  );
  assert.equal(
    keyboardTopInWindow({ platform: 'ios', end: { height: 336 }, windowHeight: 844 }),
    508
  );
  assert.equal(
    keyboardTopInWindow({ platform: 'android', end: { height: 0 }, windowHeight: 844 }),
    Infinity
  );
});
