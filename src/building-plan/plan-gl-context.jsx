import React, { createContext, useContext } from 'react';

/**
 * The building plan's 3D is drawn on an OpenGL canvas, which React Native has none of: the app
 * passes a component that gives one, `expo-gl`'s `GLView`, so that the package depends on no
 * native module for it. It takes `style` and `onContextCreate(gl)`, called with a WebGL 2 context,
 * again with another one when the first is lost; `gl.endFrameEXP()` shows a picture. Without one,
 * the plan offers no 3D.
 */
const PlanGLContext = createContext(null);

export function PlanGLProvider({ glView, children }) {
  return <PlanGLContext.Provider value={glView || null}>{children}</PlanGLContext.Provider>;
}

/** The app's component, or null. */
export const usePlanGLView = () => useContext(PlanGLContext);
