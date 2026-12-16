import test from "node:test";
import assert from "node:assert/strict";
import {
  VIEW_MOTION_MS,
  moveViewport,
  viewportBetween,
} from "../src/building-plan/view-motion.js";

// G34 hand test (2026-12-16): framing what a question names, and going back after it, eases
// there rather than jumping, as on web; a touch stops it where it is.

function frames(t) {
  const due = new Map();
  let next = 0;
  globalThis.requestAnimationFrame = (callback) => {
    due.set(++next, callback);
    return next;
  };
  globalThis.cancelAnimationFrame = (id) => due.delete(id);
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  return {
    run(time) {
      const now = [...due.values()];
      due.clear();
      for (const callback of now) callback(time);
    },
    get size() {
      return due.size;
    },
  };
}

function canvas(viewport) {
  return {
    viewport,
    getViewport() {
      return this.viewport;
    },
    setViewport(next) {
      this.viewport = next;
    },
  };
}

const anchor = { x: 160, y: 160 };

test("it eases to where it goes, a part of the way at each frame", (t) => {
  const clock = frames(t);
  const view = canvas({ x: 20, y: 20, scale: 1 });
  const target = { x: 20, y: -120, scale: 1 };
  const move = moveViewport(view, target, { anchor });
  assert.deepEqual(view.viewport, { x: 20, y: 20, scale: 1 });
  clock.run(500);
  clock.run(500 + VIEW_MOTION_MS / 2);
  assert.ok(view.viewport.y < 20 && view.viewport.y > -120, String(view.viewport.y));
  assert.equal(move.running, true);
  clock.run(500 + VIEW_MOTION_MS);
  assert.deepEqual(view.viewport, target);
  assert.equal(move.running, false);
  assert.equal(clock.size, 0);
});

test("stopped, it stays where it is", (t) => {
  const clock = frames(t);
  const view = canvas({ x: 20, y: 20, scale: 1 });
  const move = moveViewport(view, { x: 20, y: -120, scale: 1 }, { anchor });
  clock.run(0);
  clock.run(VIEW_MOTION_MS / 2);
  const stopped = view.viewport;
  move.stop();
  clock.run(VIEW_MOTION_MS);
  assert.equal(view.viewport, stopped);
  assert.equal(clock.size, 0);
});

test("with less motion asked for, or nothing to move, it moves at once", (t) => {
  const clock = frames(t);
  const view = canvas({ x: 20, y: 20, scale: 1 });
  assert.equal(
    moveViewport(view, { x: 0, y: 0, scale: 0.5 }, { anchor, reduced: true }),
    null,
  );
  assert.deepEqual(view.viewport, { x: 0, y: 0, scale: 0.5 });
  assert.equal(moveViewport(view, { x: 0, y: 0, scale: 0.5 }, { anchor }), null);
  assert.equal(clock.size, 0);
});

test("a zoom glides: the same ratio at each step, the anchored point on a straight line", () => {
  const from = { x: 20, y: 20, scale: 1 };
  const to = { x: 100, y: 60, scale: 0.25 };
  const half = viewportBetween(from, to, 0.5, anchor);
  assert.ok(Math.abs(half.scale - 0.5) < 1e-12);
  // The plan point under the anchor, halfway between where it is at the start and at the end.
  const under = (view) => (anchor.x - view.x) / view.scale;
  assert.ok(Math.abs(under(half) - (under(from) + under(to)) / 2) < 1e-9);
  assert.deepEqual(viewportBetween(from, to, 1, anchor), {
    x: 100,
    y: 60,
    scale: 0.25,
  });
});
