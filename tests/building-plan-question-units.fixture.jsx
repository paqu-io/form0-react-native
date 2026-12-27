import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from 'form0-core';

// G33 (aligned 2026-12-16): a plan question's values in the form's measurement system, as the
// fields show them. The renderer gives its plan editor the schema's `measurement_system` beside
// the locale; before, the session wrote metres and millimetres whatever the form's units.

/** The rows of the list named `label` on the screen on top (stacked screens stay mounted). */
function listRows(label) {
  return waitFor(() =>
    within(screen.getAllByLabelText(label, { exact: true }).at(-1))
      .getAllByRole('button')
      .filter((button) => !/^Remove /.test(button.getAttribute('aria-label') || ''))
  );
}

/** The fields of the floor or room on top, pulled up over its plan. */
async function showFields() {
  fireEvent.click(await screen.findByRole('button', { name: 'Show the fields' }));
}

const answer = (value) => ({ choice: [{ value, label: value }], other: [] });
const named = (label) => ({ choice: [], other: [{ label }] });

/** Bedroom and Kitchen side by side, 3 m high, on an imperial form. */
function imperialPlan() {
  const schema = {
    form: {
      name: 'Building',
      measurement_system: 'imperial',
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
    },
  }).created.id;
  for (const [label, x] of [
    ['Bedroom', 0],
    ['Kitchen', 4.2],
  ])
    session.apply({
      type: 'create_room',
      floorId,
      rectangle: { x, y: 0, width: 4, height: 3 },
      values: { room_name: named(label) },
    });
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  return { schema, record };
}

export function runBuildingPlanQuestionUnitsTests(FormRenderer) {
  afterEach(cleanup);
  it('Native names a shared wall question’s heights in feet, as the fields show them', async () => {
    const { schema, record } = imperialPlan();
    render(
      <FormRenderer
        schema={schema}
        initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
        mode="edit"
        repeatableEntryMode="edit"
        engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
      />
    );
    for (let level = 0; level < 2; level++)
      fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
    fireEvent.click((await listRows('Floors'))[0]);
    await showFields();
    const rooms = (await screen.findByText('Rooms', { exact: true })).closest('div').parentElement;
    fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
    fireEvent.click((await listRows('Rooms'))[0]);
    await showFields();
    const height = (await screen.findAllByLabelText(/Structural clear height \[ft\]/)).at(-1);
    fireEvent.change(height, { target: { value: '8.2' } });
    fireEvent.blur(height);

    await screen.findByText('Shared wall: choose one value');
    expect(screen.getByRole('button', { name: 'Bedroom: 8.2 ft' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kitchen: 9.84 ft' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
    await waitFor(() => expect(screen.queryByText('Shared wall: choose one value')).toBeNull());
    // Cancelled, the field shows the height the room still has.
    const heights = () => screen.getAllByLabelText(/Structural clear height \[ft\]/);
    await waitFor(() => expect(heights().at(-1).value).toBe('9.84'));
  });
}
