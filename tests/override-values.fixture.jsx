import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

/** An application that writes `overrideValues={{ … }}` in place gives another object at each render. */
export function runNativeOverrideValuesTests(FormRenderer, field) {
  afterEach(cleanup);
  const schema = {
    form: {
      name: 'Override values',
      elements: [
        field('TextField', 'note', { default_value: 'a note' }),
        field('TextField', 'office'),
      ],
    },
  };
  const engineOptions = { events: { recordKind: 'existing' }, diagnostics: { console: false } };
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  const type = (from, value) =>
    fireEvent.change(screen.getByDisplayValue(from), { target: { value } });

  async function open(overrideValues) {
    const snapshots = vi.fn();
    const form = (values) => (
      <FormRenderer
        schema={schema}
        engineOptions={engineOptions}
        onSnapshotChange={snapshots}
        overrideValues={values}
      />
    );
    const view = render(form(overrideValues));
    await waitFor(() => expect(screen.getByDisplayValue('North')).toBeTruthy());
    await settle();
    return {
      snapshots,
      last: () => snapshots.mock.calls.at(-1),
      again: async (values) => {
        view.rerender(form(values));
        await settle();
      },
    };
  }

  it('the same values in another object change nothing', async () => {
    const { snapshots, last, again } = await open({ office: 'North' });
    type('a note', 'typed');
    type('North', 'corrected');
    await settle();
    const [before, meta] = last();
    expect(meta).toEqual({ kind: 'change', dirty: true });

    snapshots.mockClear();
    await again({ office: 'North' });
    expect(snapshots).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('corrected')).toBeTruthy();

    type('typed', 'more');
    await settle();
    expect(last()[1]).toEqual({ kind: 'change', dirty: true });
    expect(last()[0].timestamps.created_at_client).toBe(before.timestamps.created_at_client);
  });

  it('other values are followed, and what was typed still counts as a change', async () => {
    const { last, again } = await open({ office: 'North' });
    const created = last()[0].timestamps.created_at_client;
    type('a note', 'typed');
    await settle();

    await again({ office: 'South' });
    expect(last()[0].raw_values).toMatchObject({ note: 'typed', office: 'South' });
    expect(last()[0].timestamps.created_at_client).toBe(created);
    expect(last()[1]).toEqual({ kind: 'change', dirty: true });
  });

  it('a snapshot kept in state does not render for ever', async () => {
    let renders = 0;
    function Application() {
      const [, setSnapshot] = React.useState(null);
      renders += 1;
      if (renders > 50) throw new Error('It renders for ever');
      return (
        <FormRenderer
          schema={schema}
          engineOptions={engineOptions}
          overrideValues={{ office: 'North' }}
          onSnapshotChange={setSnapshot}
        />
      );
    }
    render(<Application />);
    await settle();
    const opened = renders;
    await settle();
    expect(renders).toBe(opened);
    expect(opened).toBeLessThan(10);
  });
}
