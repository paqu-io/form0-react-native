import assert from 'node:assert/strict';
import test from 'node:test';
import { SvgContext } from '../src/building-plan/svg-context.js';
import { figtreeWidth } from '../src/building-plan/figtree-widths.js';

const drawn = (draw, ratio = 1) => {
  const context = new SvgContext();
  context.ratio = ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  draw(context);
  return context.takeDrawing();
};

test('a path keeps the place its transform gave it, in points whatever the screen', () => {
  const draw = (context) => {
    context.translate(10, 20);
    context.scale(2, 2);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(5, 1);
    context.closePath();
    context.fill();
  };
  for (const ratio of [1, 2.625]) assert.equal(drawn(draw, ratio).shapes[0].d, 'M10 20L20 22Z');
});

test('a line is as thick, and its dashes as long, as the transform makes them', () => {
  const [line] = drawn((context) => {
    context.scale(3, 3);
    context.lineWidth = 0.5;
    context.setLineDash([2, 1]);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(4, 0);
    context.stroke();
  }).shapes;
  assert.equal(line.width, 1.5);
  assert.deepEqual(line.dash, [6, 3]);
});

test('restore brings back everything save kept', () => {
  const context = new SvgContext();
  context.save();
  Object.assign(context, { fillStyle: 'red', lineWidth: 9, globalAlpha: 0.2, font: '700 20px x' });
  context.translate(5, 5);
  context.setLineDash([1]);
  context.restore();
  const fresh = new SvgContext();
  for (const name of ['fillStyle', 'lineWidth', 'globalAlpha', 'font', 'matrix', 'dash'])
    assert.deepEqual(context[name], fresh[name], name);
});

test('neighbours painted alike are one shape, but not see-through ones', () => {
  const dots = (context) => {
    for (let x = 0; x < 50; x += 1) context.fillRect(x * 10, 0, 1, 1);
  };
  assert.equal(drawn(dots).shapes.length, 1);
  assert.equal(
    drawn((context) => {
      context.globalAlpha = 0.5;
      dots(context);
    }).shapes.length,
    50
  );
});

test('a full circle comes back to where it started, a rounded corner ends on its side', () => {
  const [circle] = drawn((context) => {
    context.beginPath();
    context.arc(50, 50, 10, 0, Math.PI * 2);
    context.fill();
  }).shapes;
  assert.match(circle.d, /^M60 50.* 60 50$/);
  assert.equal(circle.d.split('C').length - 1, 4);
  const [corner] = drawn((context) => {
    context.beginPath();
    context.moveTo(0, 0);
    context.arcTo(10, 0, 10, 10, 4);
    context.stroke();
  }).shapes;
  assert.match(corner.d, /^M0 0L6 0C.* 10 4$/);
});

test('a clip holds until restore, inside the clip there was', () => {
  const { shapes, clips } = drawn((context) => {
    const inside = (rule) => {
      context.beginPath();
      context.rect(0, 0, 10, 10);
      context.clip(rule);
    };
    context.save();
    inside('evenodd');
    inside();
    context.fillRect(0, 0, 5, 5);
    context.restore();
    context.fillRect(0, 0, 5, 5);
  });
  assert.deepEqual(clips.map(({ rule, inside }) => [rule, inside]), [['evenodd', null], ['nonzero', 0]]);
  assert.deepEqual(shapes.map(({ clip }) => clip), [1, null]);
});

test('a text says its place, turn, size and weight, and its outline is a shape of its own', () => {
  const { shapes } = drawn((context) => {
    context.font = '600 12px Inter, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.translate(100, 40);
    context.rotate(-Math.PI / 2);
    context.lineWidth = 3;
    context.strokeText('Kitchen', 0, 0);
    context.fillText('Kitchen', 0, 0);
  });
  assert.deepEqual(shapes.map(({ outline }) => outline), [3, 0]);
  const { x, y, turn, size, weight, anchor, drop } = shapes[1];
  assert.deepEqual({ x, y, size, weight, anchor, drop }, { x: 100, y: 40, size: 12, weight: 600, anchor: 'middle', drop: 4.2 });
  assert.deepEqual(turn.map(Math.abs), [0, 1]);
});

test("a text is as wide as Figtree's characters, a length as its fixed-width digits", () => {
  const context = new SvgContext();
  context.font = '600 14px Inter, sans-serif';
  assert.equal(context.measureText('Living Room').width, figtreeWidth('Living Room', 14, 600));
  assert.ok(figtreeWidth('Living Room', 14, 700) > figtreeWidth('Living Room', 14, 400));
  assert.ok(figtreeWidth('漢', 10) > 0);
  context.font = '600 11px ui-monospace, Menlo, monospace';
  assert.equal(context.measureText('5.00').width.toFixed(2), '26.40');
});

test('clearing starts a new drawing', () => {
  const { shapes, clips } = drawn((context) => {
    context.rect(0, 0, 1, 1);
    context.clip();
    context.fillRect(0, 0, 5, 5);
    context.clearRect(0, 0, 10, 10);
  });
  assert.deepEqual([shapes, clips], [[], []]);
});
