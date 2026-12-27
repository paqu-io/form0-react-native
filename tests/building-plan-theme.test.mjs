import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PLAN_THEME } from 'form0-core/building-plan/canvas';
import { mixColors, planThemeOf } from '../src/building-plan/plan-theme.js';
import { darkTheme, lightTheme } from '../src/theme.js';

test('colours mix as the web mixes them, and one written another way stays', () => {
  assert.equal(mixColors('#000', 50, '#ffffff'), 'rgb(128, 128, 128)');
  assert.equal(mixColors('rgb(255, 0, 0)', 25, '#0000ff'), 'rgb(64, 0, 191)');
  assert.equal(mixColors('#ff000080', 100, '#fff'), 'rgb(255, 0, 0)');
  assert.equal(mixColors('tomato', 50, '#fff'), 'tomato');
});

for (const [name, theme] of Object.entries({ lightTheme, darkTheme }))
  test(`every colour of the plan has one from the form's (${name})`, () => {
    const plan = planThemeOf(theme);
    assert.deepEqual(Object.keys(plan).sort(), Object.keys(DEFAULT_PLAN_THEME).sort());
    for (const [key, value] of Object.entries(plan))
      assert.ok(typeof value !== 'string' || value.length > 0, key);
    assert.equal(plan.room, theme.color.background);
    assert.equal(plan.accent, theme.color.primary);
    assert.match(plan.overlay, /^rgba\(/);
  });
