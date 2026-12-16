import test from "node:test";
import assert from "node:assert/strict";
import {
  frameQuestionViewport,
  questionGesture,
  questionPill,
} from "../src/building-plan/question-view.js";

// G34 (2026-12-15): mobile's canvas while a plan question is open on it, as web's: what the
// question names is moved into the part of the canvas above the sheet, the least it can; a drag
// pans and a pinch zooms; each name's pill stands off its outline's edge.

const wall = (y) => ({
  kind: "wall",
  id: "w1",
  label: "W1",
  state: "kept",
  polygons: [
    [
      { x: 100, y },
      { x: 300, y },
      { x: 300, y: y + 10 },
      { x: 100, y: y + 10 },
    ],
  ],
  tag: { at: { x: 200, y: y + 10 }, normal: { x: 0, y: 1 } },
});

test("a name's pill stands off the edge along its normal", () => {
  // W1: 2 × 7.2 + 16 wide, 20 tall; below the edge at y 10: centre 10 + 6 + 10.
  const pill = questionPill(wall(0), 1);
  assert.deepEqual(pill.centre, { x: 200, y: 26 });
  assert.equal(pill.height, 20);
  assert.ok(Math.abs(pill.width - 30.4) < 1e-9);
});

test("what it names moves up into the part above the sheet, the least it can", () => {
  // W1 at y 300..310, its name to 336; the visible part 200 tall: up to end at 200 - 16.
  const view = frameQuestionViewport([wall(300)], { x: 5, y: 7, scale: 1 }, {
    width: 400,
    height: 200,
  });
  assert.deepEqual(view, { scale: 1, x: 5, y: 7 - (336 + 7 - 184) });
});

test("the view stays when what it names already shows; zooms out when it can't fit", () => {
  const view = { x: 0, y: 0, scale: 1 };
  assert.deepEqual(
    frameQuestionViewport([wall(50)], view, { width: 400, height: 200 }),
    view,
  );
  // 800 wide in a part 400 - 2 × 16 wide: zoomed out to fit, 368 / 800 a little less.
  const wide = wall(50);
  wide.polygons[0][1].x = 900;
  wide.polygons[0][2].x = 900;
  const zoomed = frameQuestionViewport([wide], view, { width: 400, height: 200 });
  assert.ok(zoomed.scale < 0.46 && zoomed.scale > 0.44);
});

test("a drag pans and a pinch zooms about its middle", () => {
  const viewport = { x: 10, y: 20, scale: 1 };
  assert.deepEqual(
    questionGesture({ touches: [{ x: 0, y: 0 }], viewport }, [{ x: 30, y: 40 }]),
    { x: 40, y: 60, scale: 1 },
  );
  // Fingers from 100 apart to 200 apart, about (50, 0): the point under it stays.
  const pinched = questionGesture(
    { touches: [{ x: 0, y: 0 }, { x: 100, y: 0 }], viewport },
    [{ x: -50, y: 0 }, { x: 150, y: 0 }],
  );
  assert.equal(pinched.scale, 2);
  assert.deepEqual(
    { x: (50 - pinched.x) / 2, y: (0 - pinched.y) / 2 },
    { x: 40, y: -20 },
  );
});
