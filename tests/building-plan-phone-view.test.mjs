import assert from 'node:assert/strict';
import test from 'node:test';
import { pictureShift } from '../src/building-plan/phone-plan-view.js';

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
