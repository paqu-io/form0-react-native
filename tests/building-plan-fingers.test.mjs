import assert from 'node:assert/strict';
import test from 'node:test';
import { planFingers } from '../src/building-plan/plan-fingers.js';

const touch = (identifier, pageX, pageY) => ({ identifier, pageX, pageY });
const event = (...changedTouches) => ({ nativeEvent: { changedTouches } });

test('each finger is a pointer of its own, from the plan\'s top left', () => {
  const told = [];
  const view = { getViewSize: () => ({ width: 300, height: 400 }) };
  for (const name of ['pointerDown', 'pointerMove', 'pointerUp', 'pointerCancel'])
    view[name] = (pointer) => told.push([name, pointer?.pointerId, pointer?.x, pointer?.y]);
  const fingers = planFingers(view, () => ({ x: 10, y: 100 }));
  fingers.onResponderStart(event(touch(0, 60, 150)));
  fingers.onResponderStart(event(touch(1, 110, 250)));
  fingers.onResponderMove(event(touch(0, 50, 140), touch(1, 120, 260)));
  // On the toolbar above the plan, which is not the plan's.
  fingers.onResponderStart(event(touch(2, 60, 40)));
  fingers.onResponderEnd(event(touch(1, 120, 260)));
  fingers.onResponderTerminate(event());
  assert.deepEqual(told, [
    ['pointerDown', 0, 50, 50],
    ['pointerDown', 1, 100, 150],
    ['pointerMove', 0, 40, 40],
    ['pointerMove', 1, 110, 160],
    ['pointerUp', 1, 110, 160],
    ['pointerCancel', undefined, undefined, undefined],
  ]);
});
