/**
 * Where the plan's 3D is drawn (core's `planScene`): the app's OpenGL canvas under the plan's own
 * drawing, which then shows the names. It is there from when 3D is first pressed, for as long as
 * its screen is the one on top: a phone has little memory for these.
 */
import React, { useEffect, useRef, useState } from 'react';
import { PixelRatio } from 'react-native';
import { planScene } from 'form0-core/building-plan/canvas';
import { usePlanGLView } from './plan-gl-context.jsx';

/**
 * @param {object} props
 * @param {object} props.view the plan's
 * @param {boolean} props.shown 3D is what is looked at
 * @param {boolean} props.active its screen is the one on top
 * @param {number} props.width
 * @param {number} props.height
 * @param {() => void} props.onFailed it couldn't start, and the plan is back
 */
export function PlanSceneView({ view, shown, active, width, height, onFailed }) {
  const GLView = usePlanGLView();
  const [wanted, setWanted] = useState(shown);
  if (shown && !wanted) setWanted(true);
  // Hidden on the plan, it is made again only when 3D is pressed again.
  if (!shown && !active && wanted) setWanted(false);
  const [broken, setBroken] = useState(false);
  const there = Boolean(GLView) && wanted && !broken && active && width > 0 && height > 0;
  // Another size takes another canvas, and its own scene.
  const size = `${width} ${height}`;
  const [made, setMade] = useState(null);
  const scene = there && made?.size === size ? made.scene : null;
  const failed = useRef(onFailed);
  failed.current = onFailed;
  // It couldn't start: the plan again, then why. Pressed again, 3D gets another canvas.
  useEffect(() => {
    if (!broken) return;
    if (shown) {
      view.showPlan();
      return;
    }
    setBroken(false);
    setWanted(false);
    failed.current();
  }, [view, broken, shown]);
  useEffect(() => {
    if (!there) setMade(null);
  }, [there]);
  useEffect(() => {
    if (!scene) return undefined;
    view.setScene(scene);
    return () => view.setScene(null);
  }, [view, scene]);
  if (!there) return null;
  const start = (gl) => {
    try {
      setMade({ size, scene: planScene(gl, { pixelRatio: PixelRatio.get() }) });
    } catch (error) {
      console.warn('form0:', error.message);
      setBroken(true);
    }
  };
  return (
    <GLView
      key={size}
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, width, height }}
      onContextCreate={start}
    />
  );
}
