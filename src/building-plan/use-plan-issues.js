/**
 * A plan's issues, as core lists them (`planIssues`): the problems to fix before its floor is
 * saved, then the form's findings on what it shows; each marked on its element.
 */
import { useEffect, useMemo } from 'react';
import { planIssues } from 'form0-core/building-plan/canvas';
import { usePlanFindings } from './plan-findings-context.jsx';

/**
 * @param {object} options
 * @param {{ view: object | null, problems: object[] }} options.plan `use-plan-view.js`'s
 * @param {Array<{ key: string, id: string }> | null} options.scopePath the id path of the floor or
 *   the room it shows
 * @param {() => object} options.readRepeatable the record's rows, from the floors down
 * @param {unknown} options.revision changes when they do
 * @param {boolean} [options.draft] an entry's, whose edits the form hasn't looked at yet
 * @returns {Array<{ key: string, title: string, detail: string, fieldName: string | null,
 *   indexPath: Array<{ key: string, index: number }> }>}
 */
export function usePlanIssues({ plan, scopePath, readRepeatable, revision, draft = false }) {
  const { view, problems } = plan;
  const findings = usePlanFindings();
  const { items, markers } = useMemo(
    () => planIssues({ problems, findings, scopePath, readRepeatable, draft }),
    // By value: a path is made anew at each render.
    [problems, findings, JSON.stringify(scopePath), revision, draft]
  );
  useEffect(() => void view?.setFindingMarkers(markers), [view, markers]);
  return items;
}
