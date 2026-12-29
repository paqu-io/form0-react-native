import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BuildingPlanCanvasController,
  createBuildingPlanEditor,
  expandBuildingPlanSchema,
} from 'form0-core';
import { PhonePlanView, pictureShift } from '../src/building-plan/phone-plan-view.js';
import { frontLayout } from '../src/building-plan/front-layout.js';
import { insetInside } from '../src/building-plan/inset-inside.js';
import { pictureGiver } from '../src/building-plan/skia-pictures.js';
import { SvgContext } from '../src/building-plan/svg-context.js';

const place = (point, { panOffset, zoomLevel }) => ({
  x: point.x * zoomLevel + panOffset.x,
  y: point.y * zoomLevel + panOffset.y,
});

test('a moved picture puts every point where a new drawing would', () => {
  const drawn = { panOffset: { x: 12, y: -30 }, zoomLevel: 1.5 };
  const view = { panOffset: { x: -40, y: 18 }, zoomLevel: 2.4 };
  const { x, y, scale } = pictureShift(drawn, view);
  for (const point of [{ x: 0, y: 0 }, { x: 80, y: 35 }, { x: -20, y: 400 }]) {
    const old = place(point, drawn);
    const now = place(point, view);
    assert.ok(Math.abs(old.x * scale + x - now.x) < 1e-9);
    assert.ok(Math.abs(old.y * scale + y - now.y) < 1e-9);
  }
});

/** An empty plan's view with frames run by hand, and the drawings it gave. */
function drawnPlan(t, { context = null, sized = true } = {}) {
  const frames = new Map();
  let last = 0;
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const own = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  globalThis.requestAnimationFrame = (callback) => (frames.set(++last, callback), last);
  globalThis.cancelAnimationFrame = (frame) => frames.delete(frame);
  const { buildingPlanMeta } = expandBuildingPlanSchema({
    form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
  });
  const [meta] = buildingPlanMeta;
  const editor = createBuildingPlanEditor({ meta, record: { values: {}, repeatable: {} } });
  const controller = new BuildingPlanCanvasController({
    meta,
    managedTransactions: true,
    readRecord: () => editor.getRecord(),
    writeRecord: (_record, { operation }) => editor.apply(operation),
  });
  const view = new PhonePlanView({ controller, context });
  const drawings = [];
  if (sized) view.setSize(390, 600, 2);
  view.start();
  view.listenToDrawing((drawing) => drawings.push(drawing));
  const run = () => {
    const due = [...frames.values()];
    frames.clear();
    due.forEach((callback) => callback(0));
  };
  t.after(() => {
    view.destroy();
    [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = own;
  });
  run();
  drawings.length = 0;
  return { view, drawings, run };
}

test('several changes before a frame are drawn once', (t) => {
  const { view, drawings, run } = drawnPlan(t);
  view.render();
  view.render();
  assert.equal(drawings.length, 0);
  run();
  assert.equal(drawings.length, 1);
});

test("after a drag's step longer than a frame, the next starts once JavaScript is free", (t) => {
  const { view, run } = drawnPlan(t);
  const idle = new Map();
  let last = 0;
  const own = [globalThis.requestIdleCallback, globalThis.cancelIdleCallback];
  globalThis.requestIdleCallback = (callback) => (idle.set(++last, callback), last);
  globalThis.cancelIdleCallback = (one) => idle.delete(one);
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  t.after(() => ([globalThis.requestIdleCallback, globalThis.cancelIdleCallback] = own));
  const taken = [];
  let stepMs = 5;
  view.previewMove = ({ x }) => {
    assert.ok(view.inFrame, 'it draws in the same frame');
    taken.push(x);
    now += stepMs;
  };
  const move = (x) => view.movePointer({ pointerId: 1, pointerType: 'touch', x, y: 0 });

  // Steps shorter than a frame: one a frame, with the last move there is.
  move(1);
  move(2);
  assert.equal(idle.size, 0);
  run();
  assert.deepEqual(taken, [2]);
  stepMs = 40;
  move(3);
  assert.equal(idle.size, 0);
  run();

  // After a long one, not later than JavaScript is free, and once.
  move(4);
  move(5);
  assert.equal(idle.size, 1);
  [...idle.values()][0]();
  assert.deepEqual(taken, [2, 3, 5]);
  run();
  assert.deepEqual([taken.length, idle.size], [3, 0]);

  // The frame first, when that comes sooner: the other doesn't take the move again.
  move(6);
  run();
  assert.deepEqual([taken.at(-1), idle.size], [6, 0]);

  // Its screen closed, nothing is left to run.
  move(7);
  view.destroy();
  run();
  assert.deepEqual([taken.at(-1), idle.size], [6, 0]);
});

test('hidden under another screen, it draws nothing until it is shown again', (t) => {
  const { view, drawings, run } = drawnPlan(t);
  view.setShown(false);
  view.render();
  run();
  assert.equal(drawings.length, 0);
  view.setShown(true);
  run();
  assert.equal(drawings.length, 1);
  // Nothing new to draw: shown and hidden costs nothing.
  view.setShown(false);
  view.setShown(true);
  run();
  assert.equal(drawings.length, 1);
});

test('before the plan has its size nothing is drawn; then once', (t) => {
  const { view, drawings, run } = drawnPlan(t, { sized: false });
  let drawn = 0;
  const { takeDrawing } = view.ctx;
  view.ctx.takeDrawing = (...args) => ((drawn += 1), takeDrawing.apply(view.ctx, args));
  view.render();
  run();
  assert.equal(drawn, 0);
  view.setSize(390, 600, 2);
  run();
  assert.deepEqual([drawn, drawings.length], [1, 1]);
});

test("shown again, Skia's view gets the picture there is: iOS made it anew", (t) => {
  const { view, drawings, run } = drawnPlan(t, { context: new SvgContext() });
  view.render();
  run();
  view.setShown(false);
  view.setShown(true);
  run();
  assert.equal(drawings.length, 2);
  assert.equal(drawings[1].shapes, drawings[0].shapes);
});

/**
 * Skia's view as `RNSkView.h` has it (2.14): asked for a drawing while one is asked for, it does
 * nothing, and the end of any drawing forgets what was asked for. `during`: what comes meanwhile.
 */
class SkiaView {
  asked = false;
  picture = null;
  shown = null;
  posted = [];

  setPicture(picture) {
    this.picture = picture;
    if (this.asked) return;
    this.asked = true;
    this.posted.push(() => this.asked && this.redraw());
  }

  redraw(during = () => {}) {
    const { picture } = this;
    during();
    this.shown = picture;
    this.asked = false;
  }

  runPosted() {
    this.posted.splice(0).forEach((task) => task());
  }
}

test('a picture that Skia misses is given again, the last one only', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const skia = new SkiaView();
  const given = [];
  const pictures = pictureGiver((picture) => {
    given.push(picture);
    skia.setPicture(picture);
  });
  // The plan's first picture comes while the new view draws its empty self.
  skia.redraw(() => pictures.give('first'));
  skia.runPosted();
  assert.equal(skia.shown, null, 'missed: the plan is empty');
  t.mock.timers.tick(60);
  skia.runPosted();
  assert.equal(skia.shown, 'first');

  // Fingers move the view: each picture once, and again only the one they leave.
  given.length = 0;
  for (const picture of ['a', 'b', 'c']) {
    pictures.give(picture);
    skia.runPosted();
    t.mock.timers.tick(16);
  }
  assert.deepEqual(given, ['a', 'b', 'c']);
  [60, 240, 1000].forEach((ms) => t.mock.timers.tick(ms));
  assert.deepEqual(given, ['a', 'b', 'c', 'c', 'c']);

  pictures.give('d');
  pictures.stop();
  t.mock.timers.tick(1000);
  assert.equal(given.at(-1), 'd');
  assert.equal(given.length, 6);
});

test('while a finger moves the view, the picture there is moves with it', (t) => {
  const { view, drawings, run } = drawnPlan(t);
  view.render();
  run();
  view.isPanning = true;
  view.panOffset = { x: view.panOffset.x + 30, y: view.panOffset.y };
  view.render();
  run();
  assert.equal(drawings.length, 2);
  assert.equal(drawings[1].shapes, drawings[0].shapes);
  assert.deepEqual(drawings[1].shift, { scale: 1, x: 30, y: 0 });
});

test('Front stands clear of what lies over it, without its map on a low plan', () => {
  const high = frontLayout({ whole: true, height: 640 });
  assert.equal(high.heights, 'left');
  // Under the one row at the top, a mark on a wall's corner too.
  assert.ok(high.margin.top >= 12 + 42 + 12);
  // The map over the buttons, the wall's lengths over the map.
  assert.ok(high.map.bottom >= 12 + 42 && high.margin.bottom >= high.map.bottom + 84);
  const low = frontLayout({ whole: true, height: 460 });
  assert.equal(low.map, null);
  assert.ok(low.margin.bottom < high.margin.bottom);
  const strip = frontLayout({ whole: false, height: 200 });
  assert.deepEqual([strip.lengths, strip.map], [false, null]);
});

test("the phone's bar counts only where the app doesn't keep clear of it", () => {
  const windowHeight = 844;
  assert.equal(insetInside({ place: { top: 80, height: 764 }, inset: 34, windowHeight }), 34);
  assert.equal(insetInside({ place: { top: 80, height: 730 }, inset: 34, windowHeight }), 0);
  assert.equal(insetInside({ place: { top: 80, height: 750 }, inset: 34, windowHeight }), 20);
  assert.equal(insetInside({ place: null, inset: 34, windowHeight }), 0);
});
