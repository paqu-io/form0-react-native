import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { listRows, oneRoom, openFloor, show } from './fixtures/building-plan-one-room.jsx';

// Save in an entry of the plan, as on the web (2026-12-27): a value the plan refused is its field's
// error and keeps the entry open; a floor with a problem in its plan stays open too, and lists it.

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
    // Put away as the fields are: by the plan above it or its handle, without a Done.
    expect(screen.queryAllByText('Done', { exact: true })).toHaveLength(0);
    fireEvent.click(screen.getByLabelText('Close', { exact: true }));
    await waitFor(() => expect(screen.queryAllByText('Show on the plan')).toHaveLength(0));
    expect(
      await screen.findByRole('button', { name: 'Show on the plan · some hidden' })
    ).toBeTruthy();
  });
}
