import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from 'form0-core';

// Step 6, 2, unit 7 (2026-12-12), as on web: a record whose plan was saved by a newer version of
// the app than this one's core reads opens read-only, with a dialog saying why; the plan shows a
// message in its canvas's place, without its tools or Floors list; Edit stays, and does nothing.

const MESSAGE =
  /^This building plan was saved with a newer version of the app\. Update the app to see or change it\./;

/** A copy with every plan JSON's version set to `version`. */
function withPlanVersion(tree, version) {
  const copy = structuredClone(tree);
  (function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string' && value.startsWith('{"version":2'))
        node[key] = JSON.stringify({ ...JSON.parse(value), version });
      else visit(value);
    }
  })(copy);
  return copy;
}

function fixture(version) {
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
  domain.apply({
    type: 'create_room',
    floorId: domain.getSnapshot().floors[0].id,
    rectangle: { x: 0, y: 0, width: 5, height: 3 },
  });
  const record = writeBuildingPlanRecord({ meta, plan: domain.getSnapshot() });
  return { schema, repeatable: withPlanVersion(record.repeatable, version) };
}

/** Platform-adapter proof. Device acceptance comes with step 5. */
export function runNewerPlanTests(FormRenderer) {
  afterEach(cleanup);
  const open = (version) => {
    const { schema, repeatable } = fixture(version);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <FormRenderer
        schema={schema}
        initialSnapshot={{ raw_values: {}, repeatable }}
        mode="edit"
        repeatableEntryMode="edit"
        onSubmit={vi.fn()}
        engineOptions={{ events: { recordKind: 'existing' }, diagnostics: { console: false } }}
      />
    );
  };
  const closeDialog = async () => {
    await screen.findByText('This record opens read-only');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByText('This record opens read-only')).toBeNull());
  };

  it('Native opens a record holding a newer plan read-only, with a dialog saying why', async () => {
    open(3);
    await screen.findByText('This record opens read-only');
    expect(
      screen.getByText(
        'This building plan was saved with a newer version of the app. Update the app to see or ' +
          'change it. Plan version 3; this app reads version 2.'
      )
    ).toBeTruthy();
    await closeDialog();
    expect(screen.getByText('Viewing')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByText('Viewing')).toBeTruthy();
    expect(screen.queryByText('Editing')).toBeNull();
  });

  it("Native shows the plan's message in the canvas's place, without its Floors list", async () => {
    open(3);
    await closeDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
    expect(await screen.findByText(MESSAGE)).toBeTruthy();
    expect(screen.getByText('Plan version 3; this app reads version 2.')).toBeTruthy();
    expect(screen.queryByLabelText('Floors', { exact: true })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add floor' })).toBeNull();
  });

  it('Native opens a record holding a current plan as before', async () => {
    open(2);
    expect(await screen.findByText('Editing')).toBeTruthy();
    expect(screen.queryByText('This record opens read-only')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }));
    expect(await screen.findByRole('button', { name: 'Add floor' })).toBeTruthy();
    expect(screen.queryByText(MESSAGE)).toBeNull();
  });
}
