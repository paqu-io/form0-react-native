import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

// A required field's asterisk is drawn in the form's validation red (2026-12-14): a nested Text,
// so only its colour changes; the label's text stays "… *". The colour itself is checked on
// react-native-web (the harness's preview): this adapter's Text drops styles.

function schemaWith(field) {
  return {
    form: {
      name: 'Required mark',
      elements: [
        field('TextField', 'site', { label: 'Site name', required: true }),
        field('TextField', 'note', { label: 'Note' }),
      ],
    },
  };
}

export function runNativeRequiredMarkTests(FormRenderer, field) {
  afterEach(cleanup);

  it('Native draws a required field’s asterisk as its own Text, its label’s text unchanged', async () => {
    render(
      <FormRenderer
        schema={schemaWith(field)}
        engineOptions={{ events: { recordKind: 'new' }, diagnostics: { console: false } }}
      />
    );
    // The label's text runs across the nested Text: the innermost element holding all of it.
    const whole = (text) => (_, node) =>
      node?.textContent === text && ![...node.children].some((child) => child.textContent === text);
    const label = await screen.findByText(whole('Site name *'));
    const mark = [...label.querySelectorAll('*')].find((node) => node.textContent === '*');
    expect(mark).toBeTruthy();
    expect(screen.getByText(whole('Note ')).children.length).toBe(0);
  });
}
