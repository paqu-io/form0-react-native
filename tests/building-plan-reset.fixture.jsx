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
 * Bedroom (3 m) and Kitchen (2.5 m) sharing Bedroom's east wall W2, whose height is the wall's
 * own 3 m (chosen by the shared-value question).
 */
// A wall side's own note: an author's field, answered on its side and inheriting nothing.
const WALL_NOTE = {
  type: 'TextField',
  key: 'wall_note',
  data_name: 'wall_note',
  label: 'Wall note',
  display: 'default',
  description: null,
  description_mode: null,
  required: false,
  required_conditions: null,
  visible: true,
  visible_conditions: null,
  read_only: false,
  read_only_conditions: null,
  default_value: null,
  pattern: null,
  pattern_description: null,
  supporting_image: false,
  supporting_image_path: null,
  supporting_image_display: null,
};

function fixture({ sideNote = false } = {}) {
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
          node_overrides: sideNote ? { walls: { extra_elements: [WALL_NOTE] } } : null,
        },
      ],
    },
  };
  const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  const session = createBuildingPlanSession({ properties: meta.properties });
  const floorId = session.apply({
    type: 'create_floor',
    values: {
      floor_name: name('Ground Floor'),
      floor_elevation: 0,
      floor_structural_clear_height: 3,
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
  // Kitchen's height as its room screen sends it; the shared wall asks and keeps Bedroom's 3 m.
  const kitchen = session.getSnapshot().floors[0].rooms[1];
  const asked = session.apply({
    type: 'set_provider',
    floorId,
    nodeKey: 'rooms',
    roomId: kitchen.id,
    property: 'wall_height',
    fieldName: 'room_structural_clear_height',
    value: 2.5,
  });
  const { requestId } = asked.uiOperations[0].params;
  const applied = session.resolveUIRequest(requestId, { value: 'candidate:0' });
  if (applied.status !== 'applied') throw new Error(JSON.stringify(applied.issues));
  // Bedroom's side of its first wall noted.
  if (sideNote) {
    const bedroom = session.getSnapshot().floors[0].rooms[0];
    const face = bedroom.faces[0];
    const set = session.apply({
      type: 'set_property',
      floorId,
      nodeKey: 'walls',
      scope: 'wall_face',
      property: 'wall_note',
      value: 'Damp',
      wallId: face.wallId,
      faceId: face.id,
      activeRoomId: bedroom.id,
    });
    if (set.status !== 'applied') throw new Error(JSON.stringify(set.issues));
  }
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  return { schema, record };
}

/**
 * The rows of the list named `label` on the screen on top: stacked screens stay mounted but
 * hidden, and role queries see only the visible one. Trash buttons are left out.
 */
function listRows(label) {
  return waitFor(() =>
    within(screen.getAllByLabelText(label, { exact: true }).at(-1))
      .getAllByRole('button')
      .filter((button) => !/^Remove /.test(button.getAttribute('aria-label') || ''))
  );
}

/** Opens Bedroom's wall row `row` of a fixture made with `options`. */
async function openWall(FormRenderer, { row, ...options }) {
  const { schema, record } = fixture(options);
  render(
    <FormRenderer
      schema={schema}
      mode="edit"
      repeatableEntryMode="edit"
      initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
      engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
    />
  );
  for (let level = 0; level < 2; level++)
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Floors'))[0]);
  const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
  fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Rooms'))[0]);
  const walls = (await screen.findByText('Walls', { exact: true })).closest('div').parentElement;
  fireEvent.click(within(walls).getByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Walls'))[row]);
}

/** Opens Bedroom's shared east wall (its second wall row) and returns its reset button. */
async function openSharedWall(FormRenderer) {
  await openWall(FormRenderer, { row: 1 });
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

  // A room's own field following the floor (its elevation) sits on no side (2026-12-13): its
  // source shows, without the "Room side" tag a wall side's field has.
  it('Native shows no side tag on a room’s own fields', async () => {
    const { schema, record } = fixture();
    render(
      <FormRenderer
        schema={schema}
        mode="edit"
        repeatableEntryMode="edit"
        initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
        engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
      />
    );
    for (let level = 0; level < 2; level++)
      fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
    fireEvent.click((await listRows('Floors'))[0]);
    const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
    fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
    fireEvent.click((await listRows('Rooms'))[0]);
    await screen.findByText('Walls', { exact: true });
    expect(screen.getAllByText('Floor default').length).toBeGreaterThan(0);
    expect(screen.queryByText('Room side')).toBeNull();
  });

  // A side's own answer: core names its source `wall_face`, which showed as such (2026-12-13).
  it('Native names a side’s own answer as set on this side', async () => {
    await openWall(FormRenderer, { row: 0, sideNote: true });
    await screen.findByText('Wall note');
    expect(screen.queryByText('wall_face')).toBeNull();
    expect(screen.getAllByText('This side').length).toBeGreaterThan(0);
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
