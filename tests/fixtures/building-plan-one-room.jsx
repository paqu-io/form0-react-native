import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from 'form0-core';

// A form with a building plan of one room, on the screen, for the plan's screen tests.

/** The rows of the list named `label` on the screen on top (stacked screens stay mounted). */
export function listRows(label) {
  return waitFor(() =>
    within(screen.getAllByLabelText(label, { exact: true }).at(-1))
      .getAllByRole('button')
      .filter((button) => !/^Remove /.test(button.getAttribute('aria-label') || ''))
  );
}

const answer = (value) => ({ choice: [{ value, label: value }], other: [] });

/** Takes the windows' type, which a new one comes with, out of the record. */
function withoutType(repeatable) {
  for (const row of Object.values(repeatable || {}).flat()) {
    for (const name of Object.keys(row.values || {}))
      if (name.startsWith('window_type')) row.values[name] = null;
    withoutType(row.repeatable);
  }
}

/** A 5 × 3 m room, a window in its first wall whose head is at 2.3 m. */
export function oneRoom({ band = false, typed = true } = {}) {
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
  const session = createBuildingPlanSession({ properties: meta.properties });
  const floorId = session.apply({
    type: 'create_floor',
    values: {
      floor_name: answer('ground_floor'),
      floor_elevation: 0,
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: 0.2,
      floor_exterior_wall_thickness: 0.2,
      ...(band
        ? {
            floor_lintel_band: answer('yes'),
            floor_lintel_band_underside: 2.2,
            floor_lintel_band_depth: 0.25,
          }
        : {}),
    },
  }).created.id;
  session.apply({
    type: 'create_room',
    floorId,
    rectangle: { x: 0, y: 0, width: 5, height: 3 },
  });
  const asked = session.apply({
    type: 'create_opening',
    floorId,
    kind: 'window',
    wallId: session.getSnapshot().floors[0].walls[0].id,
    offset: 1,
    width: 1,
    height: 1.4,
    sillHeight: 0.9,
    values: { window_label: 'Window 1' },
  });
  if (asked.status !== 'applied') throw new Error(JSON.stringify(asked.issues || asked));
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  if (!typed) withoutType(record.repeatable);
  return { schema, record };
}

export const show = (FormRenderer, { schema, record }) =>
  render(
    <FormRenderer
      schema={schema}
      initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
      mode="edit"
      repeatableEntryMode="edit"
      onSubmit={() => {}}
      engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
    />
  );

export async function openFloor(FormRenderer, building) {
  show(FormRenderer, building);
  for (let level = 0; level < 2; level++)
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Floors'))[0]);
  await screen.findByRole('button', { name: 'Show the fields' });
}
