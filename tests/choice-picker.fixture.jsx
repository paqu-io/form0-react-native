import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

// Review of 2026-11-18: choice dropdowns open the shared bottom sheet titled with the field's
// label (Done in its header), search ignoring case and accents, keep "Other" last, and the field
// has an × that clears it.

const sites = [
  { value: 'cesena', label: 'Cesena – Ippodromo' },
  { value: 'forli', label: 'Forlì – Parco Urbano' },
  { value: 'forlimpopoli', label: 'Forlimpopoli – Rocca' },
  { value: 'meldola', label: 'Meldola – Lago di Quarto' },
];

function schemaWith(field) {
  const searchable = { is_searchable: true, is_searchable_mode: 'default' };
  return {
    form: {
      name: 'Pickers',
      elements: [
        field('SingleChoiceField', 'site', {
          label: 'Observation site',
          choices: sites,
          allow_other: true,
          ...searchable,
        }),
        field('MultiChoiceField', 'visited', {
          label: 'Sites visited',
          choices: sites,
          allow_other: true,
          ...searchable,
        }),
      ],
    },
  };
}

function renderForm(FormRenderer, field) {
  const onUpdate = vi.fn();
  render(
    <FormRenderer
      schema={schemaWith(field)}
      engineOptions={{ events: { recordKind: 'new' }, diagnostics: { console: false }, onUpdate }}
    />
  );
  return () => onUpdate.mock.calls.at(-1)?.[0]?.values || {};
}

// The sheet's title: the label as written (the field's own label ends with a space).
const sheetTitle = (label) => screen.queryByText(label, { exact: true, normalizer: (t) => t });

export function runNativeChoicePickerTests(FormRenderer, field) {
  afterEach(cleanup);

  it('Native single choice: sheet titled with the label, accent-insensitive search, × clears', async () => {
    const values = renderForm(FormRenderer, field);
    const [siteField] = await screen.findAllByText('Select an option...');
    fireEvent.click(siteField);
    expect(sheetTitle('Observation site')).not.toBeNull();
    expect(screen.queryByText('Select an option')).toBeNull();

    fireEvent.change(screen.getByLabelText('Search the options'), { target: { value: 'FORLI' } });
    expect(screen.queryByText('Cesena – Ippodromo')).toBeNull();
    expect(screen.getByText('Forlì – Parco Urbano')).toBeTruthy();
    expect(screen.getByText('Other')).toBeTruthy();
    fireEvent.click(screen.getByText('Forlimpopoli – Rocca'));
    await waitFor(() => expect(values().site?.choice?.[0]?.value).toBe('forlimpopoli'));
    await waitFor(() => expect(sheetTitle('Observation site')).toBeNull());
    expect(screen.getByText('Forlimpopoli – Rocca')).toBeTruthy();

    fireEvent.click(screen.getAllByLabelText('Clear')[0]);
    await waitFor(() => expect(values().site?.choice ?? []).toEqual([]));
  });

  it('Native search with no match shows "No results" and keeps "Other"', async () => {
    renderForm(FormRenderer, field);
    fireEvent.click((await screen.findAllByText('Select an option...'))[0]);
    fireEvent.change(screen.getByLabelText('Search the options'), { target: { value: 'ravenna' } });
    expect(screen.getByText('No results')).toBeTruthy();
    expect(screen.getByText('Other')).toBeTruthy();
  });

  it('Native multiple choice: quick toggles add up, the sheet stays open, Done closes, × clears', async () => {
    const values = renderForm(FormRenderer, field);
    fireEvent.click(await screen.findByText('Select options...'));
    expect(sheetTitle('Sites visited')).not.toBeNull();
    fireEvent.click(screen.getByText('Cesena – Ippodromo'));
    fireEvent.click(screen.getByText('Meldola – Lago di Quarto'));
    fireEvent.click(screen.getByText('Other'));
    await waitFor(() =>
      expect(values().visited?.choices?.map((choice) => choice.value)).toEqual([
        'cesena',
        'meldola',
      ])
    );
    expect(sheetTitle('Sites visited')).not.toBeNull();
    fireEvent.click(screen.getByText('Done'));
    await waitFor(() => expect(sheetTitle('Sites visited')).toBeNull());
    expect(screen.getByText('Cesena – Ippodromo, Meldola – Lago di Quarto, Other')).toBeTruthy();
    expect(screen.getByPlaceholderText('Please specify...')).toBeTruthy();

    fireEvent.click(screen.getAllByLabelText('Clear').at(-1));
    await waitFor(() => expect(values().visited?.choices ?? []).toEqual([]));
    expect(values().visited?.other ?? []).toEqual([]);
  });
}
