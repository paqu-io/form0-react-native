import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { listRows, oneRoom, openFloor } from './fixtures/building-plan-one-room.jsx';

// Front on the phone (2026-12-27): a wall seen from inside its room in the plan's place, from the
// switch at the plan's top left. What a finger does on it is core's, tested there.

const NOT_HERE = /^Front: open a room's or a wall's entry/;

/** The switch's two of the screen on top; its role, a radio, is not a DOM role in this adapter. */
const choice = (name) => screen.getAllByLabelText(name, { exact: true }).at(-1);
const last = (name) => screen.getAllByRole('button', { name, exact: true }).at(-1);
/** Front, once the plan is there to have it. */
const showFront = () =>
  waitFor(() => {
    fireEvent.click(choice('Front'));
    expect(screen.getByLabelText('Next wall')).toBeTruthy();
  });
/** The wall line: "W1 · 1 of 4". */
const line = (text) =>
  screen.findAllByLabelText(new RegExp(`^Front view of ${text}$`)).then((all) => all.at(-1));

async function openRoom(FormRenderer) {
  await openFloor(FormRenderer, oneRoom({ band: true }));
  fireEvent.click(last('Show the fields'));
  const rooms = (await screen.findByText('Rooms', { exact: true })).closest('div').parentElement;
  fireEvent.click(within(rooms).getByRole('button', { name: 'View', exact: true }));
  fireEvent.click((await listRows('Rooms'))[0]);
  // The floor's own switch is under its fields.
  await waitFor(() => expect(screen.getAllByLabelText('Front', { exact: true })).toHaveLength(1));
}

export function runBuildingPlanFrontTests(FormRenderer) {
  afterEach(cleanup);

  it('Native says on a floor where Front works, and stays on the plan', async () => {
    await openFloor(FormRenderer, oneRoom());
    fireEvent.click(choice('Front'));
    expect(await screen.findByText(NOT_HERE)).toBeTruthy();
    expect(screen.queryAllByLabelText('Next wall')).toHaveLength(0);
    fireEvent.click(choice('Plan'));
    expect(screen.queryAllByText(NOT_HERE)).toHaveLength(0);
  });

  it('Native keeps what Front says, tapped the moment the floor is shown', async () => {
    // Before the plan has told whether there are rooms for 3D: that took the words back.
    const watch = new MutationObserver(() => {
      if (!screen.queryAllByLabelText('Front', { exact: true }).length) return;
      watch.disconnect();
      choice('Front').click();
    });
    watch.observe(document.body, { subtree: true, childList: true });
    await openFloor(FormRenderer, oneRoom());
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.getByText(NOT_HERE)).toBeTruthy();
    watch.disconnect();
  });

  it('Native steps through a room’s walls on Front, and edits nothing there', async () => {
    await openRoom(FormRenderer);
    await showFront();
    expect(await line('W1, 1 of 4')).toBeTruthy();
    fireEvent.click(last('Next wall'));
    expect(await line('W2, 2 of 4')).toBeTruthy();
    fireEvent.click(last('Previous wall'));
    fireEvent.click(last('Previous wall'));
    expect(await line('W4, 4 of 4')).toBeTruthy();
    // What waits says why.
    fireEvent.click(last('Split'));
    expect(await screen.findByText('Switch to Plan to edit')).toBeTruthy();
    // The wall line is where "Show" stands on the plan: Front has nothing to show or hide.
    expect(screen.queryAllByRole('button', { name: 'Show on the plan' })).toHaveLength(0);
    fireEvent.click(choice('Plan'));
    await waitFor(() => expect(screen.queryAllByLabelText('Next wall')).toHaveLength(0));
    expect(last('Show on the plan')).toBeTruthy();
  });

  it('Native says why a tool waits, tapped the moment another wall is shown', async () => {
    await openRoom(FormRenderer);
    await showFront();
    await line('W1, 1 of 4');
    // Before anything that runs once the wall is on the screen.
    const watch = new MutationObserver(() => {
      if (!screen.queryAllByLabelText('Front view of W2, 2 of 4').length) return;
      watch.disconnect();
      last('Split').click();
    });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true });
    fireEvent.click(last('Next wall'));
    await line('W2, 2 of 4');
    expect(await screen.findByText('Switch to Plan to edit')).toBeTruthy();
    watch.disconnect();
  });

  it('Native opens a wall’s entry from Front, and comes back to that wall', async () => {
    await openRoom(FormRenderer);
    const viewOnly = () => screen.queryAllByText('View only', { exact: true });
    await showFront();
    await line('W1, 1 of 4');
    fireEvent.click(last('Next wall'));
    await line('W2, 2 of 4');
    fireEvent.click(last('Details'));
    // Its fields, the switch in the strip of the plan over them; under them the whole plan's bar.
    await waitFor(() => expect(viewOnly()).toHaveLength(2));
    expect(screen.getAllByLabelText('Front', { exact: true })).toHaveLength(2);
    // Lowered: its own wall only, whole, with "Show" and the wall line where a room has them.
    fireEvent.click(last('Back to the plan'));
    await waitFor(() => expect(viewOnly()).toHaveLength(1));
    expect(await line('W2, 1 of 1')).toBeTruthy();
    fireEvent.click(last('Details'));
    await waitFor(() => expect(viewOnly()).toHaveLength(2));
    fireEvent.click(screen.getAllByText('Cancel', { exact: true }).at(-1));
    await waitFor(() => expect(viewOnly()).toHaveLength(0));
    expect(await line('W2, 2 of 4')).toBeTruthy();
  });
}
