import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * The way to a row further down (a wall's door from its room). As on the web, every entry between
 * opens too, one after the other, and closing them steps back through each. An entry passed on the
 * way isn't seen until then: its plan and its fields wait.
 * @param {object} options
 * @param {{ path: object[], focusPath?: object[], onFront?: boolean }} options.context the entry's;
 *   `focusPath`: the row it is passed for; `onFront`: opened from Front, as each on the way is
 * @param {boolean} options.active its screen is the one on top
 * @param {(path: object[], options?: object) => object[] | null} options.onOpenRow opens the next
 *   entry towards a row and answers that one's path
 * @returns {{ seen: boolean, openRow: Function, landing: object[] | null }} `landing`: the row
 *   below that was opened last, for `useLanding`
 */
export function useWayToRow({ context, active, onOpenRow }) {
  const { path, focusPath, onFront } = context;
  const passes = focusPath?.length > path.length;
  const [seen, setSeen] = useState(!passes);
  const [landing, setLanding] = useState(null);
  const openRow = (indexPath, options) => {
    const next = onOpenRow(indexPath, options);
    if (next) setLanding(next);
    return Boolean(next);
  };
  const went = useRef(false);
  // Before it is painted, so that the last one is the first in sight.
  useLayoutEffect(() => {
    if (!passes || went.current) return;
    went.current = true;
    if (!openRow(focusPath, { onFront })) setSeen(true);
  }, []);
  const covered = useRef(false);
  useEffect(() => {
    if (!active) covered.current = true;
    else if (covered.current) setSeen(true);
  }, [active]);
  return { seen, openRow, landing };
}

/**
 * Closing an entry lands on the plan with its element selected, as it does on the list it belongs
 * to; a wall's rows have a list of their own.
 * @param {object} options
 * @param {object[] | null} options.landing
 * @param {object | null} options.view the plan's, null until it is seen
 * @param {boolean} options.edits a floor's or a room's entry
 * @param {{ raised: boolean, lower: Function }} options.sheet the fields'
 */
export function useLanding({ landing, view, edits, sheet }) {
  useEffect(() => {
    if (!view || !landing || !edits) return;
    if (sheet.raised) sheet.lower();
    view.runAction('select');
    view.selectRow(landing);
  }, [view, landing]);
}
