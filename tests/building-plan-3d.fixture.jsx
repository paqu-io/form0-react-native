import React, { useEffect } from 'react';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { oneRoom, openFloor } from './fixtures/building-plan-one-room.jsx';

// 3D on the phone (2026-12-28): the switch's third choice, on the canvas the app gives. What a
// finger does on it, and what is drawn, is core's, tested there. The plan needs a size for it, which
// the adapter's views take from `viewSize`.

const choice = (name) => screen.getAllByLabelText(name, { exact: true }).at(-1);
const last = (name) => screen.getAllByRole('button', { name, exact: true }).at(-1);
/** 3D, once the plan has its room to show. */
async function press3d() {
  await screen.findByText(/^1 room · /);
  fireEvent.click(choice('3D'));
}
const canvases = () => screen.queryAllByTestId('gl');

/** A WebGL context that takes everything it is told; `works: false`: its shaders don't. */
function context({ works = true } = {}) {
  const known = { drawingBufferWidth: 780, drawingBufferHeight: 1300, endFrameEXP: vi.fn() };
  return new Proxy(known, {
    get(target, name) {
      if (name in target) return target[name];
      if (/^[A-Z0-9_]+$/.test(name)) return name;
      if (/^get(Shader|Program)Parameter$/.test(name)) return () => works;
      return () => ({});
    },
  });
}

/** As `expo-gl`'s: the context comes once the view is there. */
const glView = (gl) =>
  function GLView({ onContextCreate }) {
    useEffect(() => onContextCreate(gl), []);
    return <div data-testid="gl" />;
  };

export function runBuildingPlan3dTests(FormRenderer) {
  beforeEach(() => {
    globalThis.viewSize = { width: 390, height: 700 };
  });
  afterEach(() => {
    cleanup();
    delete globalThis.viewSize;
  });
  const withGL = (gl) => {
    const GLView = glView(gl);
    return (props) => <FormRenderer {...props} buildingPlanGLView={GLView} />;
  };

  it('Native has no 3D in an app without a GL view', async () => {
    await openFloor(FormRenderer, oneRoom());
    expect(choice('Front')).toBeTruthy();
    expect(screen.queryAllByLabelText('3D', { exact: true })).toHaveLength(0);
  });

  it('Native shows 3D on the app’s GL view, edits nothing there, and goes back', async () => {
    const gl = context();
    await openFloor(withGL(gl), oneRoom());
    expect(canvases()).toHaveLength(0);
    await press3d();
    await waitFor(() => expect(canvases()).toHaveLength(1));
    await waitFor(() => expect(gl.endFrameEXP).toHaveBeenCalled());
    expect(await screen.findByText(/drag to turn, pinch to zoom/)).toBeTruthy();
    fireEvent.click(last('Wall'));
    expect(await screen.findByText('Switch to Plan to edit')).toBeTruthy();
    expect(last('Show in 3D')).toBeTruthy();
    fireEvent.click(choice('Plan'));
    await waitFor(() => expect(last('Show on the plan')).toBeTruthy());
    // Kept for the next time.
    expect(canvases()).toHaveLength(1);
  });

  it('Native goes back to the plan where 3D can’t be drawn, and says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await openFloor(withGL(context({ works: false })), oneRoom());
    await press3d();
    expect(await screen.findByText("3D couldn't start. Press 3D to try again.")).toBeTruthy();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(last('Show on the plan')).toBeTruthy();
    expect(canvases()).toHaveLength(0);
    warn.mockRestore();
  });
}
