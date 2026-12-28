import { useEffect } from 'react';
import { PixelRatio } from 'react-native';
import { frontLayout } from './front-layout.js';

/**
 * Tells the plan's view its size, how much of its bottom is covered, and where Front stands on what
 * is left.
 * @param {{ view: object | null, width: number, height: number, covered: number, whole: boolean }}
 *   options `whole`: the plan is what is looked at, not the strip of it over an entry's fields
 */
export function usePlanFrame({ view, width, height, covered, whole }) {
  useEffect(() => {
    if (!view) return;
    view.cover(Math.max(0, Math.round(covered)));
    if (height > 0) view.setFrontLayout(frontLayout({ whole, height }));
  }, [view, covered, whole, height]);
  useEffect(() => {
    if (view && width > 0 && height > 0) view.setSize(width, height, PixelRatio.get());
  }, [view, width, height]);
}
