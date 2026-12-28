import { useEffect } from 'react';
import { PixelRatio } from 'react-native';
import { frontLayout, view3dMargin } from './front-layout.js';

/**
 * Tells the plan's view its size, how much of its bottom is covered, and where Front and 3D stand
 * on what is left.
 * @param {{ view: object | null, width: number, height: number, covered: number, whole: boolean,
 *   topRow: boolean }} options `whole`: the plan is what is looked at, not the strip of it over a
 *   sheet; `topRow`: that strip has the row with the switch
 */
export function usePlanFrame({ view, width, height, covered, whole, topRow }) {
  useEffect(() => {
    if (!view) return;
    view.cover(Math.max(0, Math.round(covered)));
    if (height > 0) view.setFrontLayout(frontLayout({ whole, height }));
    view.set3dMargin(view3dMargin({ whole, topRow }));
  }, [view, covered, whole, topRow, height]);
  useEffect(() => {
    if (view && width > 0 && height > 0) view.setSize(width, height, PixelRatio.get());
  }, [view, width, height]);
}
