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

/** The fields of the floor or room on top, pulled up over its plan. */
async function showFields() {
  fireEvent.click(await screen.findByRole('button', { name: 'Show the fields' }));
}

/** Opens Bedroom's wall row `row` of a fixture made with `options`, in `locale`. */
async function openWall(FormRenderer, { row, locale = 'en', ...options }) {
  const { schema, record } = fixture(options);
  render(
    <FormRenderer
      schema={schema}
      locale={locale}
      mode="edit"
      repeatableEntryMode="edit"
      initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
      engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
    />
  );
  for (let level = 0; level < 2; level++)
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Floors'))[0]);
  await showFields();
  const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
  fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Rooms'))[0]);
  await showFields();
  const walls = (await screen.findByText('Walls', { exact: true })).closest('div').parentElement;
  fireEvent.click(within(walls).getByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Walls'))[row]);
}

/** Opens Bedroom's shared east wall (its second wall row) and returns its reset button. */
async function openSharedWall(FormRenderer) {
  await openWall(FormRenderer, { row: 1 });
  const reset = await screen.findByRole('button', { name: 'Reset to inheritance' });
  // Its words are core's (G35, 2026-12-15): "Reset", named in full for assistive technology.
  expect(reset.textContent).toBe('Reset');
  return reset;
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
    await showFields();
    const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
    fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
    fireEvent.click((await listRows('Rooms'))[0]);
    await showFields();
    await screen.findByText('Walls', { exact: true });
    expect(screen.getAllByText('Floor default').length).toBeGreaterThan(0);
    expect(screen.queryByText('Room side')).toBeNull();
  });

  // The pills (G35, 2026-12-15): core words a field's tag and source, as on the web. The tags
  // in pairs (Room side / Exterior side); a side's own answer with nothing behind it shows no
  // chip ("This side" names only a free wall's side).
  it('Native tags a wall’s sides in pairs and shows no chip for a side’s own answer', async () => {
    await openWall(FormRenderer, { row: 0, sideNote: true });
    await screen.findByText('Wall note');
    expect(screen.getByDisplayValue('Damp')).toBeTruthy();
    expect(screen.queryByText('wall_face')).toBeNull();
    expect(screen.queryByText('This side')).toBeNull();
    expect(screen.getAllByText('Room side').length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Exterior side')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Exterior')).toBeNull();
    expect(screen.queryByText('Opposite face')).toBeNull();
  });

  // Core decides Shared wall from the rooms on the wall's sides, the same on every platform. As on
  // the web, the tag opens its note: here in the sheet field help uses (G35 alignment, 2026-12-15).
  it('Native tags a shared wall’s whole-wall fields Shared wall, and opens its note', async () => {
    await openSharedWall(FormRenderer);
    expect(screen.queryByText('Whole wall')).toBeNull();
    const tags = screen.getAllByRole('button', { name: /^Shared wall: / });
    expect(tags.length).toBeGreaterThan(0);
    expect(tags[0].textContent).toBe('Shared wall');
    expect(screen.queryByText(/applies to Kitchen too/)).toBeNull();
    fireEvent.click(tags[0]);
    expect(
      await screen.findByText(
        'This wall stands between both rooms, so a value set here applies to Kitchen too.'
      )
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText(/applies to Kitchen too/)).toBeNull());
  });

  it('Native words the tags and sources in the plan’s language', async () => {
    await openWall(FormRenderer, { row: 0, locale: 'fr' });
    // Each waits: the exterior copies render after the room's.
    for (const words of ['Côté pièce', 'Côté extérieur', 'Valeur du niveau'])
      expect((await screen.findAllByText(words)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Room side')).toBeNull();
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
      expect(screen.getByRole('button', { name: 'Reset to inheritance' })).toBeTruthy();
      // Screens stack, so other inputs show 3 m too: Kitchen's 2.5 m was not applied.
      expect(screen.queryByDisplayValue('2.5')).toBeNull();
      expect(errors).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
}
