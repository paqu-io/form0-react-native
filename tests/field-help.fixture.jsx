import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

// Review round 5 (2026-11-18): a field's description and supporting image open as bottom
// sheets titled with the field's label; an inline image is a figure that opens the image sheet.
// Pinch to zoom is checked on a device; its geometry in tests/pinch-zoom.test.mjs.

const image = (path, display) => ({
  supporting_image: true,
  supporting_image_path: path,
  supporting_image_display: display,
});

function schemaWith(field) {
  return {
    form: {
      name: 'Field help',
      elements: [
        field('TextField', 'crack', {
          label: 'Widest crack (mm)',
          description: 'Measure at the widest point.',
          description_mode: 'subtext',
          ...image('crack-guide.png', 'default'),
        }),
        field('TextField', 'moisture', {
          label: 'Moisture reading (%)',
          description: 'Take three readings and enter the highest one.',
          description_mode: 'default',
          ...image('meter.png', 'dialog'),
        }),
      ],
    },
  };
}

const resolver = (path) => ({ uri: `https://example.test/${path}` });

async function renderForm(FormRenderer, field) {
  render(
    <FormRenderer
      schema={schemaWith(field)}
      imageResolver={resolver}
      engineOptions={{ events: { recordKind: 'new' }, diagnostics: { console: false } }}
    />
  );
  await screen.findByText('Measure at the widest point.');
}

// The sheet's title is the label as written; the field's own label ends with a space (and an
// asterisk when required), so an exact match finds only the title.
const sheetTitle = (label) => screen.queryByText(label, { exact: true, normalizer: (t) => t });

export function runNativeFieldHelpTests(FormRenderer, field) {
  afterEach(cleanup);

  it('Native inline image is a figure that opens the image sheet titled with the label', async () => {
    await renderForm(FormRenderer, field);
    expect(sheetTitle('Widest crack (mm)')).toBeNull();
    fireEvent.click(screen.getByLabelText('View supporting image for Widest crack (mm)'));
    expect(sheetTitle('Widest crack (mm)')).not.toBeNull();
    expect(screen.queryByText('Supporting Image')).toBeNull();

    fireEvent.click(screen.getByText('Done'));
    await waitFor(() => expect(sheetTitle('Widest crack (mm)')).toBeNull());
  });

  it('Native description opens a sheet titled with the label, with Done and no footer', async () => {
    await renderForm(FormRenderer, field);
    fireEvent.click(screen.getByLabelText('View description for Moisture reading (%)'));
    expect(sheetTitle('Moisture reading (%)')).not.toBeNull();
    expect(screen.getByText('Take three readings and enter the highest one.')).toBeTruthy();
    expect(screen.queryByText('Field Information')).toBeNull();
    expect(screen.queryByText('Got it')).toBeNull();

    fireEvent.click(screen.getByText('Done'));
    await waitFor(() =>
      expect(screen.queryByText('Take three readings and enter the highest one.')).toBeNull()
    );
  });

  it('Native image button of dialog mode opens the same image sheet', async () => {
    await renderForm(FormRenderer, field);
    fireEvent.click(screen.getByLabelText('View supporting image for Moisture reading (%)'));
    expect(sheetTitle('Moisture reading (%)')).not.toBeNull();
    expect(screen.queryByText('Close')).toBeNull();

    // The backdrop closes it too.
    fireEvent.click(screen.getAllByLabelText('Close').at(-1));
    await waitFor(() => expect(sheetTitle('Moisture reading (%)')).toBeNull());
  });
}
