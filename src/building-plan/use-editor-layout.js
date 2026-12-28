import { useEffect, useRef, useState } from 'react';
import { Dimensions } from 'react-native';
import { useBottomInset } from '../use-bottom-inset.js';
import { insetInside } from './inset-inside.js';
import { usePlanPlace } from './use-plan-place.js';
import { useRaisedSheet } from './use-raised-sheet.js';

// What stays in sight of the plan above the fields: a share of the screen, and at least this much.
const STRIP_SHARE = 0.28;
const STRIP_MIN = 140;

/**
 * Where everything stands in an entry of the plan (`plan-editor.jsx`): the plan's height, its strip
 * over the fields, and their sheet. `under`: the height of what stands under the plan, without the
 * phone's own bar.
 */
export function useEditorLayout({ under, typing, inFields, keyboardTop, ...options }) {
  const bottomInset = useBottomInset();
  // The sheet's travel follows from the place, and the place is held while the sheet is up.
  const [held, setHeld] = useState(options.startsRaised);
  const spot = usePlanPlace({ held: held || typing, keyboardTop });
  const { place, steady } = spot;
  const windowHeight = Dimensions.get('window').height;
  // Kept as the place is: some phones' bar has another height under a keyboard, and the plan drawn
  // in another size for that blinks.
  const kept = useRef({ inset: 0, width: 0 });
  if (place && (steady || place.width !== kept.current.width)) {
    const inset = insetInside({ place, inset: bottomInset, windowHeight });
    kept.current = { inset, width: place.width };
  }
  const { inset } = kept.current;
  const strip = Math.max(STRIP_MIN, Math.round((place?.height || 0) * STRIP_SHARE));
  const planHeight = place ? place.height - under - inset : 0;
  const travel = Math.max(0, planHeight - strip);
  const sheet = useRaisedSheet({ ...options, typing: inFields, travel });
  useEffect(() => setHeld(sheet.raised), [sheet.raised]);
  return { sheet, strip, planHeight, inset, spot };
}
