import React from 'react';
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from 'form0-core';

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

function fixture(withRoom = false, withCut = false, withSecondRoom = false, overrides = null) {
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
          node_overrides: overrides,
        },
      ],
    },
  };
  const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  const domain = createBuildingPlanSession();
  domain.apply({
    type: 'create_floor',
    values: {
      floor_name: { choice: [{ value: 'ground_floor', label: 'Ground Floor' }], other: [] },
      floor_elevation: 0,
      floor_structural_clear_height: 3,
      floor_interior_wall_thickness: 0.2,
      floor_exterior_wall_thickness: 0.2,
    },
    defaults: { wall_height: 3 },
  });
  if (withRoom)
    domain.apply({
      type: 'create_room',
      floorId: domain.getSnapshot().floors[0].id,
      rectangle: { x: 0, y: 0, width: 5, height: 3 },
      ...(withCut
        ? { values: { room_name: { choice: [{ value: 'bedroom', label: 'Bedroom' }], other: [] } } }
        : {}),
    });
  if (withSecondRoom)
    domain.apply({
      type: 'create_room',
      floorId: domain.getSnapshot().floors[0].id,
      rectangle: { x: 6, y: 0, width: 4, height: 3 },
    });
  if (withCut) {
    const floor = domain.getSnapshot().floors[0];
    domain.apply({
      type: 'split_face',
      floorId: floor.id,
      faceId: floor.rooms[0].faces[0].id,
      offset: 2.5,
    });
  }
  const record = writeBuildingPlanRecord({ meta, plan: domain.getSnapshot() });
  return { schema, meta, record };
}

/** A floor row's container keys, each null, as a record prepared before 2026-11-13 saved them. */
function floorContainerNulls(schema) {
  const plan = expandBuildingPlanSchema(schema).schema.form.elements[0];
  const floors = plan.elements.find((element) => element.type === 'RepeatableSection');
  const names = {};
  const walk = (elements) => {
    for (const element of elements) {
      if (!['Section', 'RepeatableSection'].includes(element.type)) continue;
      names[element.data_name] = null;
      if (element.type === 'Section') walk(element.elements);
    }
  };
  walk(floors.elements);
  return names;
}

/** Platform-adapter editor proof. Actual touch and Hermes/device acceptance are separate. */
export function runBuildingPlanEditorTests(FormRenderer) {
  afterEach(cleanup);
  it('Native accepts a dynamic host locale without resetting the open floor draft', async () => {
    const { schema, record } = fixture(true);
    const props = {
      schema,
      initialSnapshot: { raw_values: {}, repeatable: record.repeatable },
      mode: 'edit',
      repeatableEntryMode: 'edit',
      engineOptions: { events: { recordKind: 'existing' }, diagnostics: { console: false } },
    };
    const view = render(<FormRenderer {...props} locale="en" />);
    for (let level = 0; level < 2; level++)
      fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
    // Rows carry the plan's own names, as the canvas tabs do.
    expect((await listRows('Floors')).map((row) => row.getAttribute('aria-label'))).toEqual([
      'Ground Floor',
    ]);
    fireEvent.click((await listRows('Floors'))[0]);
    await showFields();
    const height = await screen.findByLabelText(/Structural clear height/);
    fireEvent.change(height, { target: { value: '3.75' } });
    fireEvent.blur(height);
    view.rerender(<FormRenderer {...props} locale="fr" />);
    const translated = await screen.findByLabelText(/Hauteur libre sous structure/);
    expect(translated).toBe(height);
    expect(translated.value).toBe('3,75');
    expect(screen.getByLabelText(/Épaisseur prédominante des murs extérieurs/).value).toBe('200');
  });
  it('Native keeps a decimal sign while it is typed, a comma or a dot', async () => {
    const { schema, record } = fixture(true);
    render(
      <FormRenderer
        schema={schema}
        locale="it"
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
    const height = await screen.findByLabelText(/Altezza libera strutturale/);
    for (const text of ['2', '2,', '2,8', '2,85', '3', '3.', '3.1']) {
      fireEvent.change(height, { target: { value: text } });
      expect(height.value).toBe(text);
    }
    fireEvent.change(height, { target: { value: '3.1x' } });
    expect(height.value).toBe('3.1');
    // Left, it shows its value as the form's language writes it.
    fireEvent.blur(height);
    await waitFor(() => expect(height.value).toBe('3,1'));
  });
  it('Native Cancel asks nothing about an entry only looked at', async () => {
    const { schema, record } = fixture(true);
    render(
      <FormRenderer
        schema={schema}
        mode="edit"
        initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
        engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
      />
    );
    for (let level = 0; level < 2; level++)
      fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
    fireEvent.click((await listRows('Floors'))[0]);
    await showFields();
    const height = await screen.findByLabelText(/Structural clear height/);
    const cancel = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel', exact: true }));
      await waitFor(() => expect(screen.queryByLabelText('Building plan canvas')).toBeNull());
    };
    await cancel();
    expect(screen.queryByText('Discard changes?')).toBeNull();

    // The same entry changed: it asks.
    fireEvent.click((await listRows('Floors'))[0]);
    await showFields();
    const again = await screen.findByLabelText(/Structural clear height/);
    expect(again.value).toBe(height.value);
    fireEvent.change(again, { target: { value: '3.75' } });
    fireEvent.blur(again);
    await act(() => new Promise((taken) => setTimeout(taken, 50)));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', exact: true }));
    expect(await screen.findByText('Discard changes?')).toBeTruthy();
  });
  for (const security of ['trusted', 'safe'])
    it(`Native uses the existing thickness field for a split portion through normal Save controls (${security})`, async () => {
      const { schema, meta, record } = fixture(true, true);
      let latest;
      render(
        <FormRenderer
          schema={schema}
          mode="edit"
          repeatableEntryMode="edit"
          initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
          engineOptions={{
            events: { recordKind: 'existing' },
            security: { mode: security },
            diagnostics: { console: false },
          }}
          onSnapshotChange={(snapshot) => {
            latest = snapshot;
          }}
        />
      );
      for (let level = 0; level < 2; level++)
        fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Floors'))[0]);
      await showFields();
      const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
      fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Rooms')).at(-1));
      await showFields();
      const walls = (await screen.findByText('Walls', { exact: true })).closest(
        'div'
      ).parentElement;
      fireEvent.click(within(walls).getByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Walls'))[0]);
      const name =
        meta.repeatablesByNodeKey.walls.fieldsByOriginalDataName.wall_thickness.dataName;
      const input = await waitFor(() => {
        const fields = document.querySelectorAll(`input[name="${name}"]`);
        expect(fields.length).toBe(1);
        return fields[0];
      });
      fireEvent.change(input, { target: { value: '400' } });
      expect(screen.queryByRole('button', { name: 'Done', exact: true })).toBeNull();
      fireEvent.blur(input);
      // The value is set on this wall portion, with the floor's behind it: the field offers the
      // reset (G35: a value with nothing behind it shows no chip).
      await screen.findByRole('button', { name: 'Reset to inheritance' });
      fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
      await listRows('Walls');
      fireEvent.click(await screen.findByRole('button', { name: 'Back', exact: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
      await listRows('Rooms');
      fireEvent.click(await screen.findByRole('button', { name: 'Back', exact: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
      await waitFor(() => {
        const floor = readBuildingPlanRecord({
          meta,
          record: { values: {}, repeatable: latest.repeatable },
        }).floors[0];
        expect(floor.walls.length).toBe(5);
        expect(
          floor.walls.some(
            (wall) =>
              wall.properties.wall_thickness === 0.4 &&
              wall.overrides.wall_thickness === 0.4 &&
              wall.segments.length === 1
          )
        ).toBe(true);
      });
    });
  for (const security of ['trusted', 'safe'])
    it(`Native drawing tools stay in the room's own entry and change nothing by themselves (${security})`, async () => {
      const { schema, record } = fixture(true);
      let latest;
      render(
        <FormRenderer
          schema={schema}
          mode="edit"
          repeatableEntryMode="edit"
          initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
          engineOptions={{
            events: { recordKind: 'existing' },
            security: { mode: security },
            diagnostics: { console: false },
          }}
          onSnapshotChange={(snapshot) => {
            latest = snapshot;
          }}
        />
      );
      for (let level = 0; level < 2; level++)
        fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Floors'))[0]);
      await showFields();
      const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
      fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Rooms')).at(-1));
      const before = JSON.stringify(latest.repeatable);
      // A room is drawn on its floor, not in another room's entry.
      const room = await screen.findByRole('button', { name: 'Room', exact: true });
      expect(room.getAttribute('aria-disabled') ?? 'true').toBe('true');
      fireEvent.click(screen.getByRole('button', { name: 'Wall', exact: true }));
      expect(await screen.findByText('Drag to draw · or tap its first end, then type')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Close', exact: true }));
      expect(await screen.findByText(/tap a wall, a door or a length/)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Cancel', exact: true })).toBeTruthy();
      expect(JSON.stringify(latest.repeatable)).toBe(before);
    });
  for (const security of ['trusted', 'safe'])
    it(`Native BuildingPlan keeps the standard floor editor controls and canonical record state (${security})`, async () => {
      const { schema, meta, record } = fixture();
      let latest;
      render(
        <FormRenderer
          schema={schema}
          mode="edit"
          repeatableEntryMode="edit"
          initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
          engineOptions={{
            events: { recordKind: 'existing' },
            security: { mode: security },
            diagnostics: { console: false },
          }}
          onSnapshotChange={(snapshot) => {
            latest = snapshot;
          }}
        />
      );
      fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
      fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Floors'))[0]);
      await showFields();
      expect(await screen.findByLabelText('Building plan canvas')).toBeTruthy();
      expect(screen.queryByText('Building plan model')).toBeNull();
      expect(screen.queryByText('Physical walls', { exact: true })).toBeNull();
      expect(screen.queryByText('Observations', { exact: true })).toBeNull();
      expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Apply', exact: true })).toBeNull();
      const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
      fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
      // The header's Add (an empty list also offers "+ Add the first entry").
      fireEvent.click(await screen.findByRole('button', { name: /^\+ (?!Add the first entry)/ }));
      expect(await screen.findByRole('button', { name: 'Cancel', exact: true })).toBeTruthy();
      // The new room's walls arrive from the plan just after it opens; once they have, Cancel asks.
      expect(await screen.findByText('4 items')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel', exact: true }));
      fireEvent.click(await screen.findByRole('button', { name: 'Discard', exact: true }));
      expect((await screen.findAllByText('0 items')).length).toBeGreaterThan(0);
      fireEvent.click(await screen.findByRole('button', { name: 'Back', exact: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
      await waitFor(() =>
        expect(
          latest.repeatable[meta.repeatablesByNodeKey.floors.preferredKey][0].repeatable[
            meta.repeatablesByNodeKey.rooms.preferredKey
          ]
        ).toEqual([])
      );
    });
  for (const security of ['trusted', 'safe'])
    it(`Native BuildingPlan readonly navigation preserves the nested wall workflow (${security})`, async () => {
      const { schema, record } = fixture(true);
      render(
        <FormRenderer
          schema={schema}
          mode="edit"
          repeatableEntryMode="readonly"
          initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
          engineOptions={{
            events: { recordKind: 'existing' },
            security: { mode: security },
            diagnostics: { console: false },
          }}
        />
      );
      for (let level = 0; level < 2; level++)
        fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Floors'))[0]);
      await showFields();
      expect(await screen.findByLabelText('Building plan canvas')).toBeTruthy();
      const rooms = screen.getByText('Rooms', { exact: true }).closest('div').parentElement;
      fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Rooms')).at(-1));
      await showFields();
      const wallsLabel = await screen.findByText('Walls', { exact: true });
      const walls = wallsLabel.closest('div').parentElement;
      for (const label of ['Columns', 'Beams', 'Objects'])
        expect(screen.getByText(label, { exact: true })).toBeTruthy();
      fireEvent.click(within(walls).getByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Walls')).at(-1));
      expect(await screen.findByText('Doors', { exact: true })).toBeTruthy();
      expect(screen.getByText('Windows', { exact: true })).toBeTruthy();
      expect(screen.queryByText('Physical walls', { exact: true })).toBeNull();
      expect(screen.queryByText('Observations', { exact: true })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Save', exact: true })).toBeNull();
    });
  // Mobile round 2026-11-13, issue 4: rows opened read-only while the record was being edited.
  for (const rootMode of ['edit', 'readonly'])
    it(`Native floor rows follow the record's mode by default (${rootMode} record)`, async () => {
      const { schema, record } = fixture(true);
      render(
        <FormRenderer
          schema={schema}
          mode={rootMode}
          initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
          engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
        />
      );
      // A record opened in view mode: its Edit puts the record, and so its rows, in edit mode.
      if (rootMode === 'readonly')
        fireEvent.click(await screen.findByRole('button', { name: 'Edit', exact: true }));
      for (let level = 0; level < 2; level++)
        fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
      fireEvent.click((await listRows('Floors'))[0]);
      expect(await screen.findByLabelText('Building plan canvas')).toBeTruthy();
      expect(await screen.findByRole('button', { name: 'Save', exact: true })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Edit', exact: true })).toBeNull();
    });
  // Retest 2026-11-13: after a blocked Submit, the jump to an issue inside a wall threw ("The
  // selected row does not belong to this BuildingPlanSection"). It now opens the floor, whose
  // canvas opens the wall.
  it('Native opens a wall issue after a blocked Submit through its floor', async () => {
    const note = {
      type: 'TextField',
      key: 'wall_note',
      data_name: 'wall_note',
      label: 'Wall note',
      display: 'default',
      description: null,
      description_mode: null,
      required: true,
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
    const { schema, record } = fixture(true, false, false, { walls: { extra_elements: [note] } });
    const onSubmit = vi.fn(async () => ({}));
    const errors = [];
    const spy = vi
      .spyOn(console, 'error')
      .mockImplementation((...args) => errors.push(args.map(String).join(' ')));
    try {
      render(
        <FormRenderer
          schema={schema}
          mode="edit"
          onSubmit={onSubmit}
          initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
          engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
        />
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Submit', exact: true }));
      expect(await screen.findByRole('button', { name: 'W1', exact: true })).toBeTruthy();
      expect(onSubmit).not.toHaveBeenCalled();
      expect(errors.filter((error) => /does not belong|Submit failed/.test(error))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
  // Mobile round 2026-11-13, issue 1: every room screen was titled "Rooms 1".
  it('Native titles a room screen with its position on the floor', async () => {
    const { schema, record } = fixture(true, false, true);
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
    fireEvent.click((await listRows('Rooms')).at(-1));
    await showFields();
    expect(await screen.findByRole('button', { name: 'Room 2', exact: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Room 1', exact: true })).toBeNull();
  });
  // Mobile round 2026-11-13, issue 2: the page's Save submitted the whole record.
  it('Native BuildingPlanSection page goes Back like a plain section and never submits', async () => {
    const { schema, record } = fixture(true);
    const onSubmit = vi.fn(async () => ({}));
    render(
      <FormRenderer
        schema={schema}
        mode="edit"
        onSubmit={onSubmit}
        initialSnapshot={{ raw_values: {}, repeatable: record.repeatable }}
        engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
      />
    );
    expect(await screen.findByRole('button', { name: 'Submit', exact: true })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
    const back = await screen.findByRole('button', { name: 'Back', exact: true });
    for (const name of ['Save', 'Cancel', 'Submit'])
      expect(screen.queryByRole('button', { name, exact: true })).toBeNull();
    fireEvent.click(back);
    expect(await screen.findByRole('button', { name: 'Submit', exact: true })).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  // Mobile round 2026-11-13, issue 2: the floor screen copied the whole saved row into its engine
  // and the opening room's publish threw, leaving the room's editor scope open.
  it('Native opens a room from an editable floor whose saved row carries container keys', async () => {
    const { schema, meta, record } = fixture(true);
    const floor = record.repeatable[meta.repeatablesByNodeKey.floors.preferredKey][0];
    Object.assign(floor.values, floorContainerNulls(schema));
    expect(Object.keys(floorContainerNulls(schema)).length).toBeGreaterThan(2);
    const errors = [];
    const spy = vi
      .spyOn(console, 'error')
      .mockImplementation((...args) => errors.push(args.map(String).join(' ')));
    try {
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
      fireEvent.click((await listRows('Rooms')).at(-1));
      await showFields();
      expect(await screen.findByText('Walls', { exact: true })).toBeTruthy();
      expect(screen.queryByText(/value-update field/)).toBeNull();
      expect(errors.filter((error) => /value-update field|child editor/.test(error))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
  // Removing a room's boundary wall row is refused (K1): the room's outline keeps its walls.
  it('Native BuildingPlan refuses removing a room\'s boundary wall row', async () => {
    const { schema, record } = fixture(true);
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
    fireEvent.click((await listRows('Rooms')).at(-1));
    await showFields();
    const walls = (await screen.findByText('Walls', { exact: true })).closest('div').parentElement;
    fireEvent.click(within(walls).getByRole('button', { name: 'View', exact: true }));
    await listRows('Walls');
    // The last wall row's trash button (role queries see only the screen on top).
    fireEvent.click(screen.getAllByRole('button', { name: /^Remove / }).at(-1));
    expect(await screen.findByText(/boundary walls follow its outline/)).toBeTruthy();
  });
}
