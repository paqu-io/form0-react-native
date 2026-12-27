import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from 'form0-core';

// Save in an entry of the plan, as on the web (2026-12-27): a value the plan refused is its field's
// error and keeps the entry open; a floor with a problem in its plan stays open too, and lists it.

/** The rows of the list named `label` on the screen on top (stacked screens stay mounted). */
function listRows(label) {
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
function oneRoom({ band = false, typed = true } = {}) {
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

const show = (FormRenderer, { schema, record }) =>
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

async function openFloor(FormRenderer, building) {
  show(FormRenderer, building);
  for (let level = 0; level < 2; level++)
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Floors'))[0]);
  await screen.findByRole('button', { name: 'Show the fields' });
}

const save = () => fireEvent.click(screen.getAllByText('Save', { exact: true }).at(-1));

export function runBuildingPlanSaveTests(FormRenderer) {
  afterEach(cleanup);

  it('Native keeps an entry open whose value the plan refused, and says why at its field', async () => {
    await openFloor(FormRenderer, oneRoom());
    fireEvent.click(screen.getByRole('button', { name: 'Show the fields' }));
    const height = (await screen.findAllByLabelText(/Structural clear height/)).at(-1);
    fireEvent.change(height, { target: { value: '0' } });
    fireEvent.blur(height);
    const ZERO = "A wall's sizes must be above zero.";
    const sayingIt = () =>
      screen.queryAllByText(
        (_, element) =>
          element.textContent.includes(ZERO) &&
          ![...element.children].some((child) => child.textContent.includes(ZERO))
      );
    // Once: at its field, no longer over the fields too.
    await waitFor(() => expect(sayingIt()).toHaveLength(1));
    save();
    // Still open, its header counting it.
    expect(await screen.findByText('1', { exact: true })).toBeTruthy();
    expect(screen.getAllByLabelText(/Structural clear height/).length).toBeGreaterThan(0);
  });

  it('Native saves a floor only once its plan has no problem left, and lists them', async () => {
    await openFloor(FormRenderer, oneRoom({ band: true }));
    // Said from the start, over the plan.
    expect(await screen.findAllByRole('button', { name: '1 issue' })).toHaveLength(1);
    save();
    expect(await screen.findByText('Window 1 and Lintel band · Plan')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Open Window 1 and Lintel band/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show the fields' })).toBeTruthy();
  });

  it('Native lists on the plan what a Submit found in its rows, by their labels', async () => {
    show(FormRenderer, oneRoom({ typed: false }));
    fireEvent.click(await screen.findByRole('button', { name: 'Submit', exact: true }));
    // It opens the first one, the window, and every entry on the way to it, as on the web.
    const press = (name) => fireEvent.click(screen.getAllByText(name, { exact: true }).at(-1));
    await waitFor(() =>
      expect(screen.getAllByLabelText(/^Label/).at(-1).value).toBe('Window 1')
    );
    press('Cancel');
    // The list it belongs to, over its wall, whose fields aren't made before they are seen.
    expect(await listRows('Windows')).toHaveLength(1);
    expect(screen.queryAllByLabelText(/^Distance from wall start/)).toHaveLength(0);
    expect(screen.getAllByText('Windows', { exact: true })).toHaveLength(1);
    press('Back');
    expect(await screen.findAllByRole('button', { name: 'View', exact: true })).not.toHaveLength(0);
    expect(screen.getAllByText('Windows', { exact: true })).toHaveLength(1);
    press('Cancel');
    await waitFor(() => expect(screen.queryAllByText('Windows', { exact: true })).toHaveLength(0));
    fireEvent.click(await screen.findByRole('button', { name: /^\d+ issues?$/ }));
    expect(await screen.findByText('Type: This field is required')).toBeTruthy();
  });

  it('Native has one setting for what every plan of the form shows', async () => {
    await openFloor(FormRenderer, oneRoom());
    fireEvent.click(screen.getByRole('button', { name: 'Show on the plan' }));
    // Its accessibility role, a switch, is not a DOM role in this adapter.
    fireEvent.click(await screen.findByLabelText('Lengths', { exact: true }));
    expect(
      await screen.findByRole('button', { name: 'Show on the plan · some hidden' })
    ).toBeTruthy();
  });
}
