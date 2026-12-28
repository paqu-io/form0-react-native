import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_PLAN_LAYERS } from 'form0-core/building-plan/canvas';

const PlanLayersContext = createContext({ layers: DEFAULT_PLAN_LAYERS, setLayer() {} });

/**
 * What the plans of a form show ("Show on the plan"): one setting for all of them, kept while the
 * form is open and not stored, as on the web.
 */
export function PlanLayersProvider({ children }) {
  const [layers, setLayers] = useState(DEFAULT_PLAN_LAYERS);
  const value = useMemo(
    () => ({
      layers,
      setLayer: (key, on) =>
        setLayers((current) => (current[key] === on ? current : { ...current, [key]: on })),
    }),
    [layers]
  );
  return <PlanLayersContext.Provider value={value}>{children}</PlanLayersContext.Provider>;
}

export const usePlanLayers = () => useContext(PlanLayersContext);

/**
 * What "Show" says, on a plan's view. `lengths` false: none of them, on a plan too small for them.
 */
export function useShownLayers(view, lengths = true) {
  const { layers } = usePlanLayers();
  useEffect(
    () => void view?.setLayers({ ...layers, lengths: lengths && layers.lengths }),
    [view, layers, lengths]
  );
}
