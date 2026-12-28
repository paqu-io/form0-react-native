/**
 * A plan on a phone's screen: core's controller on the form's record and the view that draws it
 * (`phone-plan-view.js`), made for a floor's or a room's entry (`context`), or for the form's page
 * (`meta` and `record`, to look at).
 */
import { useEffect, useRef, useState } from 'react';
import { BuildingPlanCanvasController, settleBuildingPlanQuestions } from 'form0-core';
import { opensOnFront } from 'form0-core/building-plan/canvas/internals';
import { useTheme } from '../theme-context.jsx';
import { PhonePlanView } from './phone-plan-view.js';
import { usePlanLayers } from './plan-layers.jsx';
import { skiaContext } from './plan-skia.js';
import { planThemeOf } from './plan-theme.js';
import { useBuildingPlanPresentation } from './presentation.jsx';
import { useLessMotion } from './use-less-motion.js';

// Magnetic alignment and edge auto-pan are always on, as on the web.
const EDITING_POLICY = Object.freeze({
  snapping: true,
  edgeAutoPan: true,
  copyCustomAnswersAutomatically: true,
});
// The plan shows room names only, as on the web.
const NAMES = Object.freeze({
  rooms: true,
  walls: false,
  doors: false,
  windows: false,
  columns: false,
  beams: false,
});

// The lengths a little larger than on the web: read at arm's length, tapped by a finger.
const LENGTH_SCALE = 1.1;

const NOTHING = Object.freeze({
  panel: null,
  selection: null,
  floors: Object.freeze({ floors: Object.freeze([]), below: null }),
  messages: Object.freeze({ messages: Object.freeze([]), index: 0 }),
  status: Object.freeze({ hintKey: null, hintParams: null }),
  problems: Object.freeze([]),
  front: Object.freeze({ available: false, shown: false, wall: '', index: 0, total: 0 }),
  lengthField: null,
});

// The field stands in the typing panel, wherever its length is on the plan.
const fieldAnywhere = (field) => field && { ...field, x: 0, y: 0 };

/**
 * @param {object} options
 * @param {object | null} [options.context] the entry's `{ editor, meta, path, scopeId, focusPath }`
 * @param {object} [options.meta] the plan's metadata, without a context
 * @param {{ values: object, repeatable: object }} [options.record] the form's, without a context
 * @param {{ floorId?: string, roomId?: string } | null} [options.scope] what is open
 * @param {{ collection: string, id: string } | null} [options.element] the entry's own element
 * @param {boolean} [options.readOnly] nothing is edited
 * @param {boolean} [options.picks] a tap selects even then
 * @param {boolean} [options.active] its screen is the one on top
 * @param {boolean} [options.waits] it isn't seen yet, so it isn't made yet
 * @param {boolean} [options.startsOnFront] on Front first, where there is one; a wall beam's and a
 *   band's are anyway
 * @param {(indexPath: object[]) => void} [options.onFocusRow] opens a row
 * @param {Function} [options.onMessageBox] asks a question
 * @returns {{ view: PhonePlanView | null, controller: object | null, lessMotion: () => boolean } &
 *   typeof NOTHING} the last ones what the view tells (core's `PLAN_REPORTS`)
 */
export function usePlanView(options) {
  const { context = null, scope = null, element = null } = options;
  const { readOnly = false, picks = false, active = true, waits = false } = options;
  const meta = context?.meta || options.meta;
  const presentation = useBuildingPlanPresentation();
  const { theme } = useTheme();
  const { layers } = usePlanLayers();
  const lessMotion = useLessMotion();
  const host = useRef(null);
  host.current = { ...options, readOnly, active, presentation, theme };
  const [plan, setPlan] = useState(null);
  const [told, setTold] = useState(NOTHING);

  useEffect(() => {
    if (!meta || waits) return undefined;
    let view = null;
    let early = null;
    const controller = new BuildingPlanCanvasController({
      meta,
      managedTransactions: true,
      editingPolicy: EDITING_POLICY,
      scope: scope || {},
      gridSize: PhonePlanView.gridSize,
      locale: presentation.locale,
      measurementSystem: presentation.measurementSystem,
      // The door cut, core's question (G34): asked as the others, the edit shown done.
      confirmOpeningRemoval: async (question) => {
        const reply = await host.current.onMessageBox?.(question, { internal: true });
        return reply?.value === 'remove-openings';
      },
      readRecord: () => context?.editor.getRecord() || host.current.record,
      writeRecord: (_next, { operation }) =>
        context
          ? settleBuildingPlanQuestions(
              context.editor,
              context.editor.apply(operation, { scopeId: context.scopeId }),
              host.current.onMessageBox
            )
          : false,
      readOnly: () => host.current.readOnly || !context,
      focusRow: (path) => host.current.onFocusRow?.(path),
      reportIssues: (issues) => {
        if (view) view.showIssues(issues);
        else early = issues;
      },
    });
    view = new PhonePlanView({
      controller,
      presentation,
      labelSettings: NAMES,
      readOnly,
      lockedSelection: picks,
      onePanel: true,
      lengthScale: LENGTH_SCALE,
      lessMotion,
      context: skiaContext(() => view.render()),
    });
    if (early) view.showIssues(early);
    view.setTheme(planThemeOf(theme));
    view.setFocus(element);
    view.setHighlight(element);
    const hear = (name, read = (value) => value) =>
      view.on(name, (value) =>
        setTold((current) => {
          const next = read(value);
          const same = JSON.stringify(current[name]) === JSON.stringify(next);
          return same ? current : { ...current, [name]: next };
        })
      );
    const names = ['panel', 'selection', 'floors', 'messages', 'status', 'problems', 'front'];
    names.forEach((name) => hear(name));
    hear('lengthField', fieldAnywhere);
    view.start();
    if (host.current.startsOnFront || opensOnFront(element)) view.showFront();
    // What a screen under another one missed is taken over once it is shown again.
    const made = { controller, view, behind: false };
    made.sync = () => {
      made.behind = !host.current.active;
      if (made.behind) return;
      controller.followRecord();
      controller.emitUpdate();
    };
    setPlan(made);
    const unsubscribe = context?.editor.subscribe(made.sync);
    return () => {
      unsubscribe?.();
      view.destroy();
      controller.dispose();
      setPlan(null);
      setTold(NOTHING);
    };
  }, [meta, context?.editor, waits]);

  const rows = options.record?.repeatable;
  const shownRows = useRef(rows);
  useEffect(() => {
    if (shownRows.current === rows) return;
    shownRows.current = rows;
    plan?.sync();
  }, [plan, rows]);
  useEffect(() => {
    if (!plan) return;
    if (active && plan.behind) plan.sync();
    plan.view.setShown(active);
  }, [plan, active]);
  // What "Show" says; the strip over an element's fields is small: where it is, not its lengths.
  const whole = !element;
  useEffect(
    () => void plan?.view.setLayers({ ...layers, lengths: whole && layers.lengths }),
    [plan, layers, whole]
  );
  useEffect(() => void plan?.view.setPresentation(presentation), [plan, presentation]);
  useEffect(() => void plan?.view.setTheme(planThemeOf(theme)), [plan, theme]);
  useEffect(
    () => void plan?.view.setOptions({ readOnly, lockedSelection: picks }),
    [plan, readOnly, picks]
  );

  const { view = null, controller = null } = plan || {};
  return { view, controller, lessMotion, ...told };
}
