import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanEditor,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from 'form0-core';
import { openBuildingPlanEditorRow } from '../src/building-plan/open-editor-row.js';
import { pickOwnedValues } from '../src/utils/value-updates.js';

function floorEditor() {
  const schema = {
    form: {
      name: 'Building',
      elements: [
        {
          type: 'BuildingPlanSection',
          key: 'plan',
          data_name: 'plan',
          label: 'Plan',
          description: null,
          description_mode: null,
          visible: true,
          visible_conditions: null,
          read_only: false,
          read_only_conditions: null,
          node_overrides: null,
        },
      ],
    },
  };
  const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  const session = createBuildingPlanSession();
  session.apply({
    type: 'create_floor',
    values: { floor_elevation: 0, floor_height: 3 },
    defaults: { wall_height_m: 3 },
  });
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  const key = meta.repeatablesByNodeKey.floors.preferredKey;
  const editor = createBuildingPlanEditor({ meta, record });
  return {
    editor,
    path: [{ key, id: record.repeatable[key][0].id }],
    row: record.repeatable[key][0],
  };
}

// Mobile round 2026-11-13, issue 2: a subscriber that threw while a row opened left its scope open.
test('a row whose opening throws in a subscriber leaves no editor scope open', () => {
  const { editor, path, row } = floorEditor();
  editor.subscribe(() => {
    throw new TypeError('subscriber failed');
  });
  assert.throws(
    () => openBuildingPlanEditorRow(editor, { path, scopeId: 'floor', parentScopeId: null, row }),
    /subscriber failed/
  );
  assert.equal(editor.hasEditor('floor'), false);
});

test('a row opens through the helper as through the editor', () => {
  const { editor, path, row } = floorEditor();
  const opened = openBuildingPlanEditorRow(editor, {
    path,
    scopeId: 'floor',
    parentScopeId: null,
    row,
  });
  assert.equal(opened.status, 'opened');
  assert.equal(editor.hasEditor('floor'), true);
});

test('pickOwnedValues keeps only the fields the scope owns', () => {
  const fields = new Map([
    ['name', {}],
    ['height', {}],
  ]);
  assert.deepEqual(pickOwnedValues(fields, { name: 'A', height: 3, system_section: null }), {
    name: 'A',
    height: 3,
  });
  assert.deepEqual(pickOwnedValues(undefined, { name: 'A' }), {});
});
