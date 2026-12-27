import { createContext, useContext } from 'react';

/**
 * The form's validation findings on the rows of its plans (core's `planFindings`), for
 * every plan below it. Empty until a Save is tried, as on the web.
 */
const PlanFindingsContext = createContext(Object.freeze([]));

export const PlanFindingsProvider = PlanFindingsContext.Provider;

export const usePlanFindings = () => useContext(PlanFindingsContext);
