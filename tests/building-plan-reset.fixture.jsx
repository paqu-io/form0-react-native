import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from 'form0-core';

// Web retest 2026-11-16: "Reset to inheritance" on a wall shared by rooms of different heights
// did nothing. The reset asks which room's value applies; the hosts showed no question.

const name = (label) => ({ choice: [{ value: label.toLowerCase(), label }], other: [] });

/**
 * Bedroom (3 m) and Kitchen (2.5 m, its room-row value as the record stores it) sharing Bedroom's
 * east wall W2, whose height is the wall's own 3 m.
 */
function fixture() {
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
  const session = createBuildingPlanSession({ properties: meta.properties, derivedCommands: true });
  const floorId = session.apply({
    type: 'create_floor',
    values: {
      floor_name: name('Ground Floor'),
      floor_elevation: 0,
      floor_height: 3,
      floor_interior_wall_thickness: 0.2,
      floor_exterior_wall_thickness: 0.2,
    },
  }).created.id;
  for (const [label, x] of [
    ['Bedroom', 0],
    ['Kitchen', 5.2],
  ])
    session.apply({
      type: 'create_room',
      floorId,
      rectangle: { x, y: 0, width: 5, height: 4 },
      values: { room_name: name(label) },
    });
  const shared = session.getSnapshot().floors[0].walls.find((wall) => wall.exposure === 'interior');
  session.apply({
    type: 'set_property',
    floorId,
    wallId: shared.id,
    property: 'wall_height',
    value: 3,
  });
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  const nodes = meta.repeatablesByNodeKey;
  const kitchen =
    record.repeatable[nodes.floors.preferredKey][0].repeatable[nodes.rooms.preferredKey][1];
  const height = nodes.rooms.fieldsByOriginalDataName.room_structural_clear_height.dataName;
  const storage = nodes.rooms.fields.find((field) => field.binding?.role === 'storage').dataName;
  kitchen.values[height] = 2.5;
  kitchen.values[storage] = JSON.stringify({
    ...JSON.parse(kitchen.values[storage]),
    providerProperties: ['room_structural_clear_height'],
  });
  return { schema, record };
}

/** The View button of the list row titled `title`: the nearest container with one View. */
async function rowView(title) {
  let node = await screen.findByText(title, { exact: true });
  const views = (element) =>
    within(element).queryAllByRole('button', { name: 'View', exact: true });
  while (node.parentElement && views(node).length !== 1) node = node.parentElement;
  return views(node)[0];
}

/** Opens Bedroom's shared east wall (its second wall row) and returns its reset button. */
async function openSharedWall(FormRenderer) {
  const { schema, record } = fixture();
  render(
    <FormRenderer
      schema={schema}
      mode="edit"
      repeatableEntryMode="edit"
      buildingPlanDerivedCommands
      initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
      engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
    />
  );
  for (let level = 0; level < 3; level++)
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
  const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
  fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
  fireEvent.click(await rowView('Rooms 1'));
  const walls = (await screen.findByText('Walls', { exact: true })).closest('div').parentElement;
  fireEvent.click(within(walls).getByRole('button', { name: 'View', exact: true }));
  fireEvent.click(await rowView('Walls 2'));
  return screen.findByText('Reset to inheritance');
}

export function runBuildingPlanResetTests(FormRenderer) {
  afterEach(cleanup);
  it('Native Reset to inheritance on a shared wall asks which room applies', async () => {
    fireEvent.click(await openSharedWall(FormRenderer));
    expect(
      await screen.findByText(
        /is shared by Bedroom and Kitchen, which give different values for Height/
      )
    ).toBeTruthy();
    fireEvent.click(screen.getByText('Kitchen: 2.5 m'));
    await waitFor(() => expect(screen.queryByText(/is shared by Bedroom and Kitchen/)).toBeNull());
    await waitFor(() => expect(screen.getByDisplayValue('2.5')).toBeTruthy());
  });

  it('Native cancelling the question leaves the wall as it was', async () => {
    const errors = [];
    const spy = vi
      .spyOn(console, 'error')
      .mockImplementation((...args) => errors.push(args.map(String).join(' ')));
    try {
      fireEvent.click(await openSharedWall(FormRenderer));
      fireEvent.click(await screen.findByText('Cancel edit'));
      await waitFor(() =>
        expect(screen.queryByText(/is shared by Bedroom and Kitchen/)).toBeNull()
      );
      expect(screen.getByText('Reset to inheritance')).toBeTruthy();
      // Screens stack, so other inputs show 3 m too: Kitchen's 2.5 m was not applied.
      expect(screen.queryByDisplayValue('2.5')).toBeNull();
      expect(errors).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
}
