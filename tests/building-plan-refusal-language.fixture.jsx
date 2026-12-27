import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import {
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from 'form0-core';

// The refusals unit (aligned 2026-12-16): core says a refusal in the plan's language and the
// form's units, and the renderer shows core's message as it is. Here a floor's exterior wall
// thickness that would make two rooms' walls overlap, typed in its entry: the refusal in French,
// its distance in inches as the canvas writes lengths.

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

/** Two 5 × 3 m rooms 0.5 m apart, exterior walls 0.2 m, on an imperial form. */
function roomsApart() {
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
  for (const y of [0, 3.5])
    session.apply({ type: 'create_room', floorId, rectangle: { x: 0, y, width: 5, height: 3 } });
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  return { schema, record };
}

export function runBuildingPlanRefusalLanguageTests(FormRenderer) {
  afterEach(cleanup);
  it('Native shows a refused value in the plan’s language, its distance in the form’s units', async () => {
    const { schema, record } = roomsApart();
    render(
      <FormRenderer
        schema={schema}
        locale="fr"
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
    const thickness = (
      await screen.findAllByLabelText(/Épaisseur prédominante des murs extérieurs/)
    ).at(-1);
    fireEvent.change(thickness, { target: { value: '11.8' } });
    fireEvent.blur(thickness);
    // On the plan above the fields (its accessibility role is not a DOM role in this adapter).
    expect(
      await screen.findByText(
        'W3 chevaucherait W5 de 3 15/16". Choisissez un mur plus mince ou éloignez les pièces.'
      )
    ).toBeTruthy();
  });

  // One sentence once (aligned 2026-12-17): the floor's clear height at 0 is refused once per
  // wall with one sentence; it said it eight times here. Now once, on the plan above the fields.
  it('Native says a refusal’s sentence once, not once per wall', async () => {
    const { schema, record } = roomsApart();
    render(
      <FormRenderer
        schema={schema}
        locale="fr"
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
    const height = (await screen.findAllByLabelText(/Hauteur libre sous structure/)).at(-1);
    fireEvent.change(height, { target: { value: '0' } });
    fireEvent.blur(height);
    const ZERO = 'Les dimensions d’un mur doivent être supérieures à zéro.';
    // The innermost elements that say it, wherever it shows.
    const sayingIt = () =>
      screen.queryAllByText(
        (_, element) =>
          element.textContent.includes(ZERO) &&
          ![...element.children].some((child) => child.textContent.includes(ZERO))
      );
    await waitFor(() => expect(sayingIt().length).toBeGreaterThan(0));
    for (const element of sayingIt()) expect(element.textContent.split(ZERO)).toHaveLength(2);
  });
}
