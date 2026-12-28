import assert from 'node:assert/strict';
import test from 'node:test';
import { whenStill } from '../src/building-plan/when-still.js';

// A value typed in a plan's entry waits for the sheet and the plan to come to rest (2026-12-28).

/** Frames run by hand, 16 ms apart. */
function frames() {
  let time = 0;
  let next = null;
  return {
    nextFrame: (step) => (next = step),
    now: () => time,
    async run(count) {
      for (let i = 0; i < count && next; i++) {
        const step = next;
        next = null;
        time += 16;
        step();
      }
      await null;
    },
    get waits() {
      return next !== null;
    },
  };
}

test('nothing moves: no frame is waited for', async () => {
  const clock = frames();
  await whenStill(() => true, clock);
  assert.equal(clock.waits, false);
});

test('it goes on once what moved is at rest', async () => {
  const clock = frames();
  let moving = true;
  let done = false;
  whenStill(() => !moving, clock).then(() => (done = true));
  await clock.run(10);
  assert.equal(done, false);
  moving = false;
  await clock.run(1);
  assert.equal(done, true);
  assert.equal(clock.waits, false);
});

test('and after two seconds in any case', async () => {
  const clock = frames();
  let done = false;
  whenStill(() => false, clock).then(() => (done = true));
  await clock.run(120);
  assert.equal(done, false);
  await clock.run(6);
  assert.equal(done, true);
});
