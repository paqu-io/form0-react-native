import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fitImage,
  clampScale,
  clampView,
  startGesture,
  moveGesture,
  MAX_SCALE,
} from '../src/pinch-zoom.js';

// The image sheet on a phone: a 900×540 image shown 360 wide, its box centred at (196, 500).
const box = { width: 360, height: 216 };
const centre = { x: 196, y: 500 };
const atRest = { scale: 1, tx: 0, ty: 0 };
const round = (view) => ({
  scale: Math.round(view.scale * 1000) / 1000,
  tx: Math.round(view.tx * 1000) / 1000,
  ty: Math.round(view.ty * 1000) / 1000,
});

test('fitImage keeps the shape, within both limits, and never enlarges', () => {
  assert.deepEqual(fitImage({ width: 900, height: 540 }, 360, 180), { width: 300, height: 180 });
  assert.deepEqual(fitImage({ width: 1200, height: 400 }, 360, 180), { width: 360, height: 120 });
  assert.deepEqual(fitImage({ width: 400, height: 600 }, 360, 180), { width: 120, height: 180 });
  assert.deepEqual(fitImage({ width: 100, height: 50 }, 360, 180), { width: 100, height: 50 });
});

test('fitImage returns null while a size is unknown', () => {
  assert.equal(fitImage(null, 360, 180), null);
  assert.equal(fitImage({ width: 0, height: 0 }, 360, 180), null);
  assert.equal(fitImage({ width: 900, height: 540 }, 0, 180), null);
});

test('the scale stays between 1x and 4x', () => {
  assert.equal(clampScale(0.4), 1);
  assert.equal(clampScale(2.5), 2.5);
  assert.equal(clampScale(9), MAX_SCALE);
});

test('at 1x the image cannot move; zoomed, it moves only as far as it still covers the box', () => {
  assert.deepEqual(clampView({ scale: 1, tx: 40, ty: -30 }, box), atRest);
  // At 2x the image is 720×432: it can move 180 sideways and 108 up or down.
  assert.deepEqual(clampView({ scale: 2, tx: 500, ty: -500 }, box), {
    scale: 2,
    tx: 180,
    ty: -108,
  });
  assert.deepEqual(clampView({ scale: 2, tx: 20, ty: 10 }, box), { scale: 2, tx: 20, ty: 10 });
});

test('spreading two fingers around the centre zooms in place', () => {
  const start = startGesture(atRest, [
    { x: 176, y: 500 },
    { x: 216, y: 500 },
  ]);
  const view = moveGesture(
    start,
    [
      { x: 156, y: 500 },
      { x: 236, y: 500 },
    ],
    centre,
    box
  );
  assert.deepEqual(round(view), { scale: 2, tx: 0, ty: 0 });
});

test('the point under the fingers stays under them', () => {
  // Pinch out around a point 100 right of and 40 above the centre.
  const focal = { x: centre.x + 100, y: centre.y - 40 };
  const start = startGesture(atRest, [
    { x: focal.x - 20, y: focal.y },
    { x: focal.x + 20, y: focal.y },
  ]);
  const view = moveGesture(
    start,
    [
      { x: focal.x - 40, y: focal.y },
      { x: focal.x + 40, y: focal.y },
    ],
    centre,
    box
  );
  // At 2x that image point (100, -40) is drawn at t + 2·p; it stays at (100, -40).
  assert.deepEqual(round(view), { scale: 2, tx: -100, ty: 40 });
  assert.equal(view.tx + 2 * 100, 100);
});

test('pinching past the limits stops at 4x and back at 1x, with no bounce', () => {
  const fingers = (half) => [
    { x: centre.x - half, y: centre.y },
    { x: centre.x + half, y: centre.y },
  ];
  const start = startGesture(atRest, fingers(20));
  assert.equal(moveGesture(start, fingers(400), centre, box).scale, MAX_SCALE);
  const zoomed = { scale: 3, tx: 60, ty: 20 };
  const back = moveGesture(startGesture(zoomed, fingers(60)), fingers(5), centre, box);
  assert.deepEqual(back, atRest);
});

test('one finger pans only while zoomed, within the edges', () => {
  const finger = (x, y) => [{ x, y }];
  assert.deepEqual(
    moveGesture(startGesture(atRest, finger(200, 500)), finger(260, 540), centre, box),
    atRest
  );
  const zoomed = { scale: 2, tx: 0, ty: 0 };
  const start = startGesture(zoomed, finger(200, 500));
  assert.deepEqual(moveGesture(start, finger(260, 540), centre, box), {
    scale: 2,
    tx: 60,
    ty: 40,
  });
  assert.deepEqual(moveGesture(start, finger(900, 900), centre, box), {
    scale: 2,
    tx: 180,
    ty: 108,
  });
});

test('lifting a finger of a pinch continues as a pan from where the pinch left the view', () => {
  const pinched = { scale: 2, tx: 30, ty: 0 };
  // The component starts a new gesture when the finger count changes.
  const start = startGesture(pinched, [{ x: 220, y: 500 }]);
  assert.deepEqual(moveGesture(start, [{ x: 220, y: 500 }], centre, box), pinched);
  assert.deepEqual(moveGesture(start, [{ x: 230, y: 510 }], centre, box), {
    scale: 2,
    tx: 40,
    ty: 10,
  });
});

// The image sheet's pinch area is larger than the image: 358×560 around a 358×215 image.
const area = { width: 358, height: 560 };
const wideImage = { width: 358, height: 215 };

test('in a larger area, an image that still fits along an axis stays centred on it', () => {
  // At 2x the image is 716×430: wider than the area, still shorter.
  assert.deepEqual(clampView({ scale: 2, tx: 500, ty: 300 }, wideImage, area), {
    scale: 2,
    tx: 179,
    ty: 0,
  });
  // At 4x it is 1432×860: 150 of slack up and down.
  assert.deepEqual(clampView({ scale: 4, tx: 0, ty: -400 }, wideImage, area), {
    scale: 4,
    tx: 0,
    ty: -150,
  });
});

test('pinching anywhere in the area zooms the image around the fingers, within its edges', () => {
  const sheetCentre = { x: 196, y: 480 };
  // Fingers below the image (the image spans y 372.5–587.5 around the centre): the zoom still
  // works, kept centred vertically until the image is taller than the area.
  const start = startGesture({ scale: 1, tx: 0, ty: 0 }, [
    { x: 176, y: 700 },
    { x: 216, y: 700 },
  ]);
  const view = moveGesture(
    start,
    [
      { x: 136, y: 700 },
      { x: 256, y: 700 },
    ],
    sheetCentre,
    wideImage,
    area
  );
  assert.equal(view.scale, 3);
  assert.equal(view.tx, 0);
  // 3x: 645 tall, 42.5 of slack each way. Zooming around a point below the image grows it
  // upwards, until its bottom edge sits on the area's bottom edge.
  assert.equal(view.ty, -42.5);
});
