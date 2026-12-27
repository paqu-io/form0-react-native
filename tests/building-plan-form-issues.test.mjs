import assert from 'node:assert/strict';
import test from 'node:test';
import { floorEntryProblems, planEntryIssues } from '../src/building-plan/form-issues.js';

const problem = {
  id: 'p1',
  code: 'opening_into_band',
  message: "Window 1's head (2.3 m) is above Lintel band's underside (2.2 m).",
  wallName: 'W1',
  elements: [{ name: 'Window 1' }, { name: 'Lintel band' }],
  paths: [[{ key: 'floors', index: 0 }], [{ key: 'floors', index: 1 }]],
};

test("an entry's list starts with the plan's problems, then the values it refused", () => {
  const issues = planEntryIssues({
    problems: [problem],
    refusals: { height: ['Too low.', 'Too thin.'], '': ['Not now.'] },
    fields: [{ data_name: 'height', label: 'Height' }],
    presentField: ({ label }) => ({ label: `${label} [m]` }),
  });
  assert.deepEqual(
    issues.map(({ label, message, sectionLabel, fieldName }) => [
      label,
      message,
      sectionLabel,
      fieldName,
    ]),
    [
      ['Window 1 and Lintel band · Plan', problem.message, 'W1', null],
      ['Height [m]', 'Too low. Too thin.', null, 'height'],
      ['Plan', 'Not now.', null, null],
    ]
  );
  // Only a problem leads to the plan.
  assert.deepEqual(
    issues.map(({ planPath }) => planPath),
    [problem.paths[0], null, null]
  );
});

test("only a floor's entry waits for the plan's problems", () => {
  const presentation = { locale: 'en', measurementSystem: 'si' };
  const editor = { resolveRow: () => ({ node: { nodeKey: 'rooms' }, floorId: 'f' }) };
  assert.deepEqual(floorEntryProblems(null, presentation), []);
  assert.deepEqual(floorEntryProblems({ editor, meta: {}, path: [] }, presentation), []);
});
