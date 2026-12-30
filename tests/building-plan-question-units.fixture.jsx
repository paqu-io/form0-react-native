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

async function openFloor(FormRenderer, schema, record) {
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
}

export function runBuildingPlanQuestionUnitsTests(FormRenderer) {
  afterEach(cleanup);
  it('Native names a shared wall question’s heights in feet and inches, as the fields show them', async () => {
    const { schema, record } = imperialPlan();
    await openFloor(FormRenderer, schema, record);
    const rooms = (await screen.findByText('Rooms', { exact: true })).closest('div').parentElement;
    fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
    fireEvent.click((await listRows('Rooms'))[0]);
    await showFields();
    const height = (await screen.findAllByLabelText(/Structural clear height \[ft\]/)).at(-1);
    fireEvent.change(height, { target: { value: `8' 2 3/8"` } });
    fireEvent.blur(height);

    await screen.findByText('Shared wall: choose one value');
    expect(screen.getByRole('button', { name: `Bedroom: 8' 2 3/8"` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `Kitchen: 9' 10 1/8"` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
    await waitFor(() => expect(screen.queryByText('Shared wall: choose one value')).toBeNull());
    // Cancelled, the field shows the height the room still has.
    const heights = () => screen.getAllByLabelText(/Structural clear height \[ft\]/);
    await waitFor(() => expect(heights().at(-1).value).toBe(`9' 10 1/8"`));
  });

  // 2026-12-30: the plan's own lengths take feet and inches, its thicknesses inches, and keep what
  // is typed until they are left.
  it('Native takes a plan’s lengths in feet and inches and its thicknesses in inches', async () => {
    const { schema, record } = imperialPlan();
    await openFloor(FormRenderer, schema, record);
    const field = (label) => screen.getAllByLabelText(label).at(-1);
    const type = (label, text) => {
      for (let length = 1; length <= text.length; length++) {
        fireEvent.change(field(label), { target: { value: text.slice(0, length) } });
        expect(field(label).value).toBe(text.slice(0, length));
      }
    };
    const thickness = /Interior predominant wall thickness \[in\]/;
    expect(field(thickness).value).toBe('7 7/8"');
    for (const text of ['4 7/8', '4.875']) {
      type(thickness, text);
      fireEvent.blur(field(thickness));
      await waitFor(() => expect(field(thickness).value).toBe('4 7/8"'));
    }
    const elevation = /elevation \[ft\]/i;
    expect(field(elevation).value).toBe('0"');
    type(elevation, `-8' 6`);
    fireEvent.blur(field(elevation));
    await waitFor(() => expect(field(elevation).value).toBe(`-8' 6"`));
    const message = () => screen.queryByText(`Not a length: type it like 8' 6"`);
    type(elevation, 'abc');
    expect(message()).toBeNull();
    fireEvent.blur(field(elevation));
    expect(message()).toBeTruthy();
    expect(field(elevation).value).toBe('abc');
    type(elevation, `1'`);
    expect(message()).toBeNull();
  });
}
