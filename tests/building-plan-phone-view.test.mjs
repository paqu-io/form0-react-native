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
function drawnPlan(t) {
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
  const view = new PhonePlanView({ controller });
  const drawings = [];
  view.setSize(390, 600, 2);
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
