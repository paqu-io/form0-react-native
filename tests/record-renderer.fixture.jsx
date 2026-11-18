import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

/** Run against the packed Native adapter; actual Hermes/device acceptance is separate. */
export function runNativeRecordRendererTests(FormRenderer, field, repeatable, security) {
  afterEach(cleanup);
  const testCase = (name, run) => it(`${name} (${security?.mode || 'trusted'})`, run);
  const schema = (confirm = false) => ({
    form: {
      name: 'Invoice',
      ...(confirm ? { repeatable_recalculation: 'confirm' } : {}),
      elements: [
        field('NumericField', 'tax', { format: 'float' }),
        field('CalculatedField', 'grand', {
          calculate: "REPEATABLESUM($lines, 'total')",
        }),
        repeatable('lines', [
          field('NumericField', 'amount'),
          field('CalculatedField', 'total', {
            calculate: '$amount * (1 + $tax)',
          }),
        ]),
      ],
    },
  });
  const initial = () => ({
    raw_values: { tax: 0.2, grand: 330 },
    repeatable: {
      lines: [
        {
          id: 0,
          values: { amount: 100, total: 110 },
          attachment: { media_id: 'kept' },
        },
        { id: 'B', values: { amount: 200, total: 220 } },
      ],
    },
  });
  testCase('Native default lifecycle requires classification', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => render(<FormRenderer schema={schema()} />)).toThrow(/recordKind/);
    } finally {
      quiet.mockRestore();
    }
  });
  for (const recordKind of ['new', 'existing'])
    testCase(`Native default ${recordKind} lifecycle and input interactions`, async () => {
      const form = schema();
      form.form.elements.splice(1, 0, field('TextField', 'note'));
      const seen = vi.fn();
      let controller;
      form.form.events = {
        code: `
        ON('load-record', function() { seen('load'); });
        ON('new-record', function() { seen('new'); });
        ON('edit-record', function() { seen('edit'); });
        ON('focus', 'tax', function() { seen('focus'); });
        ON('blur', 'tax', function() { seen('blur'); });
        ON('click', 'tax', function() { seen('click'); });
        ON('focus', 'note', function() { seen('note:focus'); });
        ON('blur', 'note', function() { seen('note:blur'); });
        ON('click', 'note', function() { seen('note:click'); });
      `,
      };
      render(
        <FormRenderer
          schema={form}
          initialSnapshot={initial()}
          engineOptions={{
            security,
            helpers: { seen },
            onEventController: (next) => (controller = next),
            events: { recordKind },
            diagnostics: { console: false },
          }}
        />
      );
      await waitFor(() =>
        expect(seen.mock.calls.map(([v]) => v)).toEqual([
          'load',
          recordKind === 'new' ? 'new' : 'edit',
        ])
      );
      const input = screen.getByDisplayValue('0.2');
      fireEvent.focus(input);
      fireEvent.blur(input);
      fireEvent.click(input);
      const note = screen.getByDisplayValue('');
      fireEvent.focus(note);
      fireEvent.blur(note);
      fireEvent.click(note);
      await waitFor(() =>
        expect(seen.mock.calls.slice(2).map(([v]) => v)).toEqual([
          'focus',
          'blur',
          'note:focus',
          'note:blur',
        ])
      );
      await act(async () => {
        expect((await controller.dispatch({ type: 'click', fieldKey: 'tax' })).issues).toEqual([]);
      });
      expect(seen.mock.calls.slice(2).map(([v]) => v)).toEqual([
        'focus',
        'blur',
        'note:focus',
        'note:blur',
        'click',
      ]);
    });

  testCase(
    'Native applying an evaluated submission does not replay root calculations',
    async () => {
      const form = schema();
      form.form.elements.find((field) => field.data_name === 'grand').calculate =
        "countRoot(REPEATABLESUM($lines, 'total'))";
      let controller;
      const countRoot = vi.fn((value) => value);
      render(
        <FormRenderer
          schema={form}
          initialSnapshot={initial()}
          engineOptions={{events: { recordKind: 'existing' },
            security,
            helpers: { countRoot },
            diagnostics: { console: false },
            onEventController: (next) => (controller = next),
          }}
        />
      );
      await screen.findByText('330');
      await waitFor(() => expect(controller).toBeTruthy());
      const previous = countRoot.mock.calls.length;
      let result;
      await act(async () => {
        result = await controller.prepareSave({ intent: 'submit' });
      });
      expect(result.eligible).toBe(true);
      await screen.findByText('360');
      expect(countRoot.mock.calls.length - previous).toBe(1);
      expect(result.payload.form_values.grand).toBe(360);
    }
  );

  testCase(
    'Native schema replacement refreshes calculations, collections and event registrations',
    async () => {
      const form = schema();
      form.form.elements.splice(
        1,
        0,
        field('TextField', 'event_marker'),
        field('CalculatedField', 'tax_percent', { calculate: '$tax * 100' })
      );
      form.form.events = {
        code: "ON('change', 'tax', function() { SETVALUE('event_marker', ($event_marker || '') + 'A'); });",
      };
      const seed = initial(),
        snapshots = vi.fn();
      const engineOptions = {
        security,
        diagnostics: { console: false },
        events: { lifecycle: true, recordKind: 'existing' },
      };
      const props = {
        initialSnapshot: seed,
        onSnapshotChange: snapshots,
        engineOptions,
      };
      const mounted = render(<FormRenderer {...props} schema={form} />);
      await screen.findByText('20');
      fireEvent.change(screen.getByDisplayValue('0.2'), {
        target: { value: '0.3' },
      });
      await screen.findByText('30');
      await waitFor(() => expect(snapshots.mock.calls.at(-1)[0].raw_values.event_marker).toBe('A'));

      const updated = structuredClone(form);
      updated.form.elements.find((entry) => entry.data_name === 'tax_percent').calculate =
        '$tax * 1000';
      updated.form.elements.find((entry) => entry.data_name === 'grand').calculate =
        "REPEATABLESUM($lines, 'amount')";
      updated.form.elements.push(
        field('CalculatedField', 'added', { calculate: '$tax_percent + 1' })
      );
      updated.form.events.code = form.form.events.code.replace("+ 'A'", "+ 'B'");
      mounted.rerender(<FormRenderer {...props} schema={updated} />);
      await screen.findByText('added');
      await waitFor(() => expect(snapshots.mock.calls.at(-1)[0].raw_values.grand).toBe(300));
      const before = snapshots.mock.calls.at(-1)[0].raw_values.event_marker || '';
      fireEvent.change(screen.getByDisplayValue('0.2'), {
        target: { value: '0.4' },
      });
      await screen.findByText('400');
      await screen.findByText('401');
      await waitFor(() =>
        expect(snapshots.mock.calls.at(-1)[0].raw_values.event_marker).toBe(`${before}B`)
      );
      expect(form.form.elements.find((entry) => entry.data_name === 'tax_percent').calculate).toBe(
        '$tax * 100'
      );
    }
  );

  testCase('Native cached calculations follow repeated and rapid live input edits', async () => {
    const form = schema();
    form.form.elements.splice(
      2,
      0,
      field('CalculatedField', 'tax_percent', { calculate: '$tax * 100' })
    );
    const seed = initial(),
      original = structuredClone(seed),
      snapshots = vi.fn();
    render(
      <FormRenderer
        schema={form}
        initialSnapshot={seed}
        repeatableEntryMode="readonly"
        onSnapshotChange={snapshots}
        engineOptions={{events: { recordKind: 'existing' },  security, diagnostics: { console: false } }}
      />
    );
    await screen.findByText('20');
    const tax = screen.getByDisplayValue('0.2');
    fireEvent.change(tax, { target: { value: '0.3' } });
    await screen.findByText('30');
    fireEvent.change(tax, { target: { value: '0.4' } });
    await screen.findByText('40');
    fireEvent.change(tax, { target: { value: '0.5' } });
    fireEvent.change(tax, { target: { value: '0.6' } });
    await screen.findByText('60');
    expect(snapshots.mock.calls.at(-1)[0].raw_values.grand).toBe(330);
    fireEvent.click(screen.getByText('lines'));
    fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }));
    fireEvent.click(await screen.findByRole('button', { name: 'lines 1', exact: true }));
    await screen.findByText('110');
    fireEvent.click(screen.getByText('Edit'));
    await screen.findByText('160');
    const amount = screen.getByDisplayValue('100');
    fireEvent.change(amount, { target: { value: '150' } });
    await screen.findByText('240');
    fireEvent.change(amount, { target: { value: '200' } });
    fireEvent.change(amount, { target: { value: '300' } });
    await screen.findByText('480');
    expect(snapshots.mock.calls.at(-1)[0].repeatable.lines.map((row) => row.values.total)).toEqual([
      110, 220,
    ]);
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => {
      expect(snapshots.mock.calls.at(-1)[0].raw_values.grand).toBe(700);
      expect(
        snapshots.mock.calls.at(-1)[0].repeatable.lines.map((row) => row.values.total)
      ).toEqual([480, 220]);
    });
    expect(seed).toEqual(original);
  });
  testCase(
    'Native returning to View after persistence failure retains selected unsaved values',
    async () => {
      const form = schema(),
        seed = initial(),
        original = structuredClone(seed);
      const save = vi.fn().mockRejectedValue(new Error('Storage unavailable'));
      const snapshots = vi.fn();
      const props = {
        schema: form,
        initialSnapshot: seed,
        onSubmit: save,
        onSnapshotChange: snapshots,
        engineOptions: {events: { recordKind: 'existing' },  security, diagnostics: { console: false } },
      };
      const mounted = render(<FormRenderer {...props} mode="edit" />);
      fireEvent.click(await screen.findByText('Submit'));
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      await screen.findByText('360');
      mounted.rerender(<FormRenderer {...props} mode="readonly" />);
      await screen.findByText('Edit');
      expect(screen.getByText('360')).toBeTruthy();
      expect(
        snapshots.mock.calls.at(-1)[0].repeatable.lines.map((row) => row.values.total)
      ).toEqual([120, 240]);
      expect(snapshots.mock.calls.at(-1)[1].dirty).toBe(true);
      expect(seed).toEqual(original);
    }
  );
  testCase(
    'Native root view preserves supplied totals and load/edit receive the executing mode',
    async () => {
      const form = schema();
      const seen = vi.fn();
      form.form.events = {
        code: "ON('load-record', function(e) { seen(e.type, e.mode); }); ON('edit-record', function(e) { seen(e.type, e.mode); });",
      };
      const seed = initial();
      seed.raw_values.grand = 333;
      const original = structuredClone(seed);
      render(
        <FormRenderer
          schema={form}
          initialSnapshot={seed}
          mode="readonly"
          engineOptions={{
            security,
            helpers: { seen },
            diagnostics: { console: false },
            events: { lifecycle: true, recordKind: 'existing' },
          }}
        />
      );
      await waitFor(() => expect(seen.mock.calls).toEqual([['load-record', 'readonly']]));
      expect(screen.getByText('333')).toBeTruthy();
      fireEvent.click(screen.getByText('Edit'));
      expect(await screen.findByText('330')).toBeTruthy();
      await waitFor(() =>
        expect(seen.mock.calls).toEqual([
          ['load-record', 'readonly'],
          ['edit-record', 'edit'],
        ])
      );
      expect(seed).toEqual(original);
    }
  );
  testCase('Native view load rejects setter and alert before host delegation', async () => {
    const form = schema();
    form.form.events = {
      code: "ON('load-record', function(e) { e.mode = 'edit'; ALERT('Forbidden alert'); SETVALUE('tax', 9); });",
    };
    const delegate = vi.fn(),
      warning = vi.fn();
    let controller;
    render(
      <FormRenderer
        schema={form}
        initialSnapshot={initial()}
        mode="readonly"
        engineOptions={{
          security,
          diagnostics: { console: false },
          onOperations: delegate,
          onWarning: warning,
          events: { lifecycle: true, recordKind: 'existing' },
          onEventController: (value) => (controller = value),
        }}
      />
    );
    await waitFor(() => expect(controller).toBeTruthy());
    expect(warning).toHaveBeenCalled();
    expect(screen.getByText('330')).toBeTruthy();
    expect(screen.queryByText('Forbidden alert')).toBeNull();
    expect(delegate).not.toHaveBeenCalled();
    let result;
    await act(async () => {
      result = await controller.dispatch({
        type: 'load-record',
        metadata: { mode: 'edit' },
      });
    });
    expect(result.issues[0].code).toBe('readonly_operation_not_allowed');
    expect(delegate).not.toHaveBeenCalled();
  });
  testCase(
    'Native viewing preserves accepted calculations and editing isolates Cancel and Save',
    async () => {
      let controller;
      const snapshots = vi.fn();
      const seed = initial();
      const original = structuredClone(seed);
      render(
        <FormRenderer
          schema={schema(true)}
          initialSnapshot={seed}
          repeatableEntryMode="readonly"
          onSnapshotChange={snapshots}
          submissionOptions={{ allowRetain: true }}
          engineOptions={{
            security,
            diagnostics: { console: false },
            events: { lifecycle: true, recordKind: 'existing' },
            onEventController: (value) => (controller = value),
          }}
        />
      );
      await waitFor(() => expect(controller).toBeTruthy());
      fireEvent.click(screen.getByText('lines'));
      fireEvent.click((await screen.findAllByText('View'))[0]);
      fireEvent.click(await screen.findByRole('button', { name: 'lines 1', exact: true }));
      expect(await screen.findByDisplayValue('100')).toBeTruthy();
      expect(await screen.findByText('110')).toBeTruthy();
      expect(screen.getByDisplayValue('100').readOnly).toBe(true);
      expect(screen.queryByText('Save')).toBeNull();
      fireEvent.click(screen.getByText('Edit'));
      expect(await screen.findByText('120')).toBeTruthy();
      expect(screen.getByText('Save')).toBeTruthy();
      const assertAccepted = () => {
        const snapshot = snapshots.mock.calls.at(-1)[0];
        expect(snapshot.raw_values.grand).toBe(330);
        expect(snapshot.repeatable.lines.map((row) => row.values.total)).toEqual([110, 220]);
      };
      assertAccepted();
      fireEvent.click(screen.getByText('Cancel'));
      await waitFor(() => {
        expect(screen.queryByText('Discard') || !screen.queryByDisplayValue('100')).toBeTruthy();
      });
      if (screen.queryByText('Discard')) fireEvent.click(screen.getByText('Discard'));
      await waitFor(() => expect(screen.queryByDisplayValue('100')).toBeNull());
      assertAccepted();
      expect(seed).toEqual(original);
      let review;
      await act(async () => {
        review = await controller.prepareSave({ intent: 'submit' });
      });
      expect(review.status).toBe('requires_decision');
      const changes = await controller.getSaveChanges({
        preparationId: review.preparationId,
      });
      expect(changes.changes.map((change) => [change.before, change.after])).toEqual([
        [330, 360],
        [110, 120],
        [220, 240],
      ]);
      await act(async () => {
        await controller.prepareSave({
          intent: 'submit',
          decision: { reviewId: review.reviewId, action: 'cancel' },
        });
      });
      fireEvent.click(screen.getByRole('button', { name: 'lines 1', exact: true }));
      await screen.findByDisplayValue('100');
      fireEvent.click(screen.getByText('Edit'));
      fireEvent.click(screen.getByText('Save'));
      await waitFor(() => {
        const snapshot = snapshots.mock.calls.at(-1)[0];
        expect(snapshot.raw_values.grand).toBe(340);
        expect(snapshot.repeatable.lines.map((row) => row.values.total)).toEqual([120, 220]);
      });
      expect(seed).toEqual(original);
    }
  );
  testCase(
    'Native opening controls preserve row classification and explicit direct editing',
    async () => {
      for (const entryMode of ['readonly', 'edit']) {
        const form = schema();
        form.form.elements[2].elements.push(field('TextField', 'row_trace'));
        form.form.events = {
          code: [
            "ON('load-repeatable', 'lines', function (event) { if (event.mode === 'edit') SETVALUE('row_trace', 'load'); });",
            "ON('edit-repeatable', 'lines', function () { SETVALUE('row_trace', $row_trace + ':edit'); });",
            "ON('new-repeatable', 'lines', function () { SETVALUE('row_trace', $row_trace + ':new'); });",
          ].join('\n'),
        };
        const openingSeed = initial();
        openingSeed.repeatable.lines[0].values.row_trace = 'accepted';
        render(
          <FormRenderer
            schema={form}
            initialSnapshot={openingSeed}
            repeatableEntryMode={entryMode}
            engineOptions={{
              security,
              diagnostics: { console: false },
              events: { lifecycle: true, recordKind: 'existing' },
            }}
          />
        );
        fireEvent.click(await screen.findByText('lines'));
        fireEvent.click(screen.getByText('View'));
        fireEvent.click(await screen.findByRole('button', { name: 'lines 1', exact: true }));
        const input = await screen.findByDisplayValue('100');
        expect(input.readOnly).toBe(entryMode === 'readonly');
        if (entryMode === 'readonly') {
          await screen.findByDisplayValue('accepted');
          expect(screen.queryByText('Save')).toBeNull();
          fireEvent.click(screen.getByText('Edit'));
        }
        await screen.findByDisplayValue(entryMode === 'readonly' ? 'accepted:edit' : 'load:edit');
        expect(input.readOnly).toBe(false);
        fireEvent.click(screen.getByText('Cancel'));
        await screen.findByText('Discard');
        fireEvent.click(screen.getByText('Discard'));
        await screen.findByText('lines 1');
        fireEvent.click(screen.getByText('+ Add'));
        await screen.findByDisplayValue('load:new');
        expect(screen.queryByText('Edit')).toBeNull();
        expect(screen.getByText('Save')).toBeTruthy();
        cleanup();
      }
    }
  );
  testCase(
    'Native read-only ancestors permit nested browsing and prevent editing overrides',
    async () => {
      for (const rootReadOnly of [true, false]) {
        const form = schema();
        form.form.elements[2].elements.push(repeatable('children', [field('TextField', 'detail')]));
        const seed = initial();
        seed.repeatable.lines[0].repeatable = {
          children: [{ id: 0, values: { detail: 'Nested' } }],
        };
        render(
          <FormRenderer
            schema={form}
            initialSnapshot={seed}
            mode={rootReadOnly ? 'readonly' : 'edit'}
            repeatableEntryMode={rootReadOnly ? 'edit' : 'readonly'}
            engineOptions={{events: { recordKind: 'existing' },  security, diagnostics: { console: false } }}
          />
        );
        fireEvent.click(await screen.findByText('lines'));
        fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }));
        fireEvent.click(await screen.findByRole('button', { name: 'lines 1', exact: true }));
        expect((await screen.findByDisplayValue('100')).readOnly).toBe(true);
        expect(Boolean(screen.queryByRole('button', { name: 'Edit', exact: true }))).toBe(
          !rootReadOnly
        );
        fireEvent.click(screen.getByText('children'));
        fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }));
        await screen.findByText('children 1');
        expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
        expect(screen.queryByRole('button', { name: '+ Add', exact: true })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'children 1', exact: true }));
        expect((await screen.findByDisplayValue('Nested')).readOnly).toBe(true);
        expect(screen.queryByRole('button', { name: 'Edit', exact: true })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Save', exact: true })).toBeNull();
        cleanup();
      }
    }
  );
  testCase(
    'Native automatic submission uses the exact refreshed tree with legacy events disabled',
    async () => {
      const onSubmit = vi.fn();
      let controller;
      const seed = initial(),
        original = structuredClone(seed);
      render(
        <FormRenderer
          schema={schema()}
          initialSnapshot={seed}
          onSubmit={onSubmit}
          engineOptions={{events: { recordKind: 'existing' },
            security,
            diagnostics: { console: false },
            onEventController: (value) => (controller = value),
          }}
        />
      );
      await waitFor(() => expect(controller).toBeTruthy());
      fireEvent.click(screen.getByText('Submit'));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const [record, meta] = onSubmit.mock.calls[0];
      expect(record.form_values.grand).toBe(360);
      expect(meta.repeatable.lines.map((row) => row.values.total)).toEqual([120, 240]);
      expect(meta.repeatable.lines[0].id).toBe(0);
      expect(meta.repeatable.lines[0].attachment.media_id).toBe('kept');
      expect(seed).toEqual(original);
    }
  );
  testCase(
    'Native all-or-none retention persists pending metadata only after callback success',
    async () => {
      const onSubmit = vi
        .fn()
        .mockRejectedValueOnce(new Error('Offline write failed'))
        .mockResolvedValueOnce();
      render(
        <FormRenderer
          schema={schema(true)}
          initialSnapshot={initial()}
          onSubmit={onSubmit}
          submissionOptions={{ allowRetain: true }}
          engineOptions={{events: { recordKind: 'existing' },  security, diagnostics: { console: false } }}
        />
      );
      await screen.findByText('Submit');
      fireEvent.click(screen.getByText('Submit'));
      await screen.findByText('Update child calculations?');
      fireEvent.click(screen.getByText('Keep existing values and continue'));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(screen.queryByText('Some saved child calculations still need updating.')).toBeNull();
      fireEvent.click(screen.getByText('Submit'));
      await screen.findByText('Update child calculations?');
      fireEvent.click(screen.getByText('Keep existing values and continue'));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
      expect(onSubmit.mock.calls[1][0].form_values.grand).toBe(330);
      expect(
        await screen.findByText('Some saved child calculations still need updating.')
      ).toBeTruthy();
    }
  );
  testCase(
    'Native programmatic preparation is UI-free, cancellable, and invalid root drafts remain eligible',
    async () => {
      let controller;
      const form = schema(true);
      form.form.elements.unshift(field('TextField', 'required_note', { required: true }));
      render(
        <FormRenderer
          schema={form}
          initialSnapshot={initial()}
          engineOptions={{events: { recordKind: 'existing' },
            security,
            diagnostics: { console: false },
            onEventController: (value) => (controller = value),
          }}
        />
      );
      await waitFor(() => expect(controller).toBeTruthy());
      let review, cancelled, draft;
      await act(async () => {
        review = await controller.prepareSave({ intent: 'submit' });
      });
      expect(review.status).toBe('requires_decision');
      expect(screen.queryByText('Update child calculations?')).toBeNull();
      await act(async () => {
        cancelled = await controller.prepareSave({
          intent: 'submit',
          decision: { reviewId: review.reviewId, action: 'cancel' },
        });
      });
      expect(cancelled.status).toBe('cancelled');
      await act(async () => {
        draft = await controller.prepareSave({ intent: 'draft' });
      });
      expect(draft.eligible).toBe(true);
      expect(draft.validationSummary.hasErrors).toBe(true);
      expect(draft.payload.repeatable.lines.map((row) => row.values.total)).toEqual([110, 220]);
    }
  );
  testCase(
    'Native failed draft persistence releases its preparation without acknowledging pending freshness',
    async () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Draft persistence failed'));
      let controller;
      render(
        <FormRenderer
          schema={schema(true)}
          initialSnapshot={initial()}
          onSave={onSave}
          primaryActionMode="save"
          engineOptions={{events: { recordKind: 'existing' },
            security,
            diagnostics: { console: false },
            onEventController: (value) => {
              controller = value;
            },
          }}
        />
      );
      await waitFor(() => expect(controller).toBeTruthy());
      fireEvent.click(screen.getByText('Save'));
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      const [snapshot, meta] = onSave.mock.calls[0];
      expect(snapshot.repeatable.lines.map((row) => row.values.total)).toEqual([110, 220]);
      expect(meta.freshness.status).toBe('pending');
      await waitFor(async () =>
        expect(
          (
            await controller.getSaveChanges({
              preparationId: meta.preparationId,
            })
          ).status
        ).toBe('failed')
      );
    }
  );
}

export function runNativeRuntimeRetentionTests(FormRenderer, field, repeatable, security) {
  // Navigation is always available from the title since the review of 2026-11-17 (it used to
  // need sections or a failed submit).
  it(`Native keeps navigation available on a valid sectionless form after submit (${security?.mode || 'trusted'})`, async () => {
    const saved = vi.fn();
    render(
      <FormRenderer
        schema={{ form: { name: 'Valid form', elements: [field('TextField', 'answer')] } }}
        initialValues={{ answer: 'Valid' }}
        engineOptions={{ security, events: { lifecycle: false } }}
        onSubmit={saved}
      />
    );
    expect(screen.getByRole('button', { name: 'Valid form', exact: true })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Submit', exact: true }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(screen.getByRole('button', { name: 'Valid form', exact: true })).toBeTruthy();
  });
  it(`Native keeps row validation navigation after correcting the last error (${security?.mode || 'trusted'})`, async () => {
    render(
      <FormRenderer
        schema={{
          form: {
            name: 'Order',
            elements: [repeatable('items', [field('TextField', 'product', { required: true })])],
          },
        }}
        engineOptions={{ security, events: { lifecycle: false } }}
      />
    );
    fireEvent.click(await screen.findByText('items'));
    fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }));
    fireEvent.click(screen.getByText('+ Add'));
    expect(screen.getByRole('button', { name: 'items 1', exact: true })).toBeTruthy();
    fireEvent.click(await screen.findByText('Save'));
    await screen.findAllByText('This field is required');
    fireEvent.change(screen.getByDisplayValue(''), { target: { value: 'Apples' } });
    fireEvent.click(await screen.findByRole('button', { name: 'items 1', exact: true }));
    expect(await screen.findByText('No validation issues.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'items 1', exact: true }));
    expect(await screen.findByText('No validation issues.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
    await screen.findByText('items 1');
    fireEvent.click(screen.getByText('+ Add'));
    expect(screen.getByRole('button', { name: 'items 2', exact: true })).toBeTruthy();
  });
  for (const recovery of [false, true])
    it(`Native saves an empty added row independently of recovery=${recovery} (${security?.mode || 'trusted'})`, async () => {
      const saved = vi.fn();
      const resolve = vi.fn();
      render(
        <FormRenderer
          schema={{
            form: {
              name: 'Order',
              elements: [
                repeatable('items', [
                  field('TextField', 'product'),
                  field('NumericField', 'quantity'),
                ]),
              ],
            },
          }}
          engineOptions={{ security, events: { lifecycle: false } }}
          onResolveHiddenValue={recovery ? resolve : undefined}
          onSubmit={saved}
        />
      );
      fireEvent.click(await screen.findByText('items'));
      fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }));
      fireEvent.click(screen.getByText('+ Add'));
      fireEvent.click(await screen.findByText('Save'));
      await screen.findByText('items 1');
      fireEvent.click(screen.getByRole('button', { name: 'Back', exact: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Submit', exact: true }));
      await waitFor(() => expect(saved).toHaveBeenCalledOnce());
      const rows = saved.mock.calls[0][0].form_values.items;
      expect(rows).toHaveLength(1);
      expect(rows[0].id).toEqual(expect.any(String));
      expect(rows[0].form_values).toEqual({ product: null, quantity: null });
      expect(resolve).not.toHaveBeenCalled();
    });
  it(`Native offers application-controlled hidden-value recovery (${security?.mode || 'trusted'})`, async () => {
    const resolve = vi.fn(async () => ({ value: null }));
    const snapshots = vi.fn();
    const saved = vi.fn();
    render(
      <FormRenderer
        schema={{
          form: {
            name: 'Recovery',
            elements: [field('TextField', 'hidden', { visible: false })],
          },
        }}
        initialValues={{ hidden: 9 }}
        submissionOptions={{ validateHiddenValues: true }}
        engineOptions={{ security, events: { lifecycle: false } }}
        onResolveHiddenValue={resolve}
        onSnapshotChange={snapshots}
        onSubmit={saved}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Recovery' }));
    fireEvent.click((await screen.findByText(/Resolve hidden value/)).closest('button'));
    await waitFor(() => expect(snapshots.mock.calls.at(-1)[0].raw_values.hidden).toBeNull());
    expect(resolve.mock.calls[0][0]).toMatchObject({
      fieldName: 'hidden',
      value: 9,
      hidden: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Recovery', exact: true }));
    expect(await screen.findByText('No validation issues.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(saved.mock.calls[0][0].form_values.hidden).toBeNull();
  });
  it(`Native clears closed rows without collection calculations (${security?.mode || 'trusted'})`, async () => {
    let controller;
    const snapshots = vi.fn();
    const schema = {
      form: {
        name: 'Retention',
        elements: [
          field('NumericField', 'show_rows'),
          {
            ...repeatable('rows', [
              field('TextField', 'secret', { visible_preserve_value: false }),
            ]),
            visible: false,
            visible_conditions: {
              field_id: 'show_rows',
              operator: 'equal_to',
              value: 1,
            },
          },
        ],
      },
    };
    render(
      <FormRenderer
        schema={schema}
        initialSnapshot={{
          raw_values: { show_rows: 1 },
          repeatable: { rows: [{ id: 0, values: { secret: 'secret' } }] },
        }}
        engineOptions={{
          security,
          events: { lifecycle: false },
          onEventController: (next) => {
            controller = next;
          },
        }}
        onSnapshotChange={snapshots}
      />
    );
    const input = await screen.findByDisplayValue('1');
    await waitFor(() => expect(controller).toBeTruthy());
    fireEvent.change(input, { target: { value: '0' } });
    await waitFor(() =>
      expect(snapshots.mock.calls.at(-1)[0].repeatable.rows[0].values.secret).toBeNull()
    );
    let result;
    await act(async () => {
      result = await controller.prepareSave({ intent: 'submit' });
    });
    expect(result.eligible).toBe(true);
    expect(result.payload.form_values.rows[0].form_values.secret).toBeNull();
  });
}
