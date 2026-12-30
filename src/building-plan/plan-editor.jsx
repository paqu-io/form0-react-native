/**
 * An entry of the plan on the whole screen (Layout A, 2026-12-26): its plan, and its fields on a
 * sheet over it. A floor's or a room's starts as its plan, with one panel under it. Every other
 * row's (a wall's, a door's) starts as its fields, under a strip of the plan with the element
 * marked; pulled down, they leave the whole plan with its lengths, to look at, over a low bar. A
 * length typed on the plan and a plan question take the panel's place.
 */
import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { buildingPlanEntryElement } from 'form0-core/runtime';
import { planText } from 'form0-core/building-plan/canvas';
import { endTyping } from '../keyboard-dismiss.js';
import { keyboardOverlap } from '../keyboard-layout.js';
import { useTheme } from '../theme-context.jsx';
import { PlanDrawing } from './plan-drawing.jsx';
import { PlanFields } from './plan-fields.jsx';
import { planFingers } from './plan-fingers.js';
import { historyOf } from './plan-history.js';
import { PlanIssueCount } from './plan-issue-list.jsx';
import { PlanOver, RefusalOverFields } from './plan-over.jsx';
import { useShownLayers } from './plan-layers.jsx';
import { BAR_HEIGHT, PANEL_HEIGHT, PlanBar, PlanPanel } from './plan-panel.jsx';
import { PlanSceneView } from './plan-scene-view.jsx';
import { PlanSheets, usePlanSheets } from './plan-sheets.jsx';
import { PlanTop, usePlanNote } from './plan-top.jsx';
import { PlanTyping, TYPING_HEIGHT } from './plan-typing.jsx';
import { coveredBy } from './sheet-pull.js';
import { useEditorIssues } from './use-editor-issues.js';
import { useEditorLayout } from './use-editor-layout.js';
import { useKeyboardLift } from './use-keyboard-lift.js';
import { useKeyboardTop, useTypingInFields } from './use-keyboard-top.js';
import { usePlanFrame } from './use-plan-frame.js';
import { usePlanQuestion } from './use-plan-question.js';
import { usePlanView } from './use-plan-view.js';
import { useLanding, useWayToRow } from './use-way-to-row.js';
import { whenStill } from './when-still.js';

/**
 * @param {object} props
 * @param {{ current: object | null }} props.api what the entry's screen asks of it: `raise(then)`,
 *   the fields in sight, then `then()`; `back()`, one step back, false when there was none;
 *   `showIssues()`, the list of the plan's issues; `showRow(path)`, a row's element on the plan;
 *   `still()`, resolved once nothing on it is on its way
 * @param {object} props.context the entry's `{ editor, meta, path, scopeId, focusPath, onFront }`
 * @param {object} props.row the entry's row (`editor.resolveRow`)
 * @param {boolean} props.readOnly
 * @param {boolean} props.active its screen is the one on top
 * @param {boolean} props.startsRaised its fields first, not its plan
 * @param {object | null} props.question the plan question open over it
 * @param {number | null} props.questionTop where the question's card starts, in the window
 * @param {object[]} props.issues why the entry's own edit was refused
 * @param {boolean} props.refusedInField a field says it too
 * @param {Function} props.onMessageBox asks a question
 * @param {(path: object[], options?: { raised?: boolean, fieldName?: string | null,
 *   onFront?: boolean }) => object[] | null} props.onOpenRow as `useWayToRow`'s; `fieldName`: the
 *   field to go to in it
 * @param {(fieldName: string) => void} props.onFocusField goes to a field of the entry's own
 * @param {(path: object[]) => void} props.onRemoveRow
 * @param {(sheet: object | null) => React.ReactNode} props.renderFields `sheet`: what the list of
 *   the fields tells the sheet it is on, and asks of it (`sheet-list.jsx`)
 * @param {object} props.keyboard the fields' `useKeyboardAwareScroll`
 * @param {() => void} props.onLowered the fields are out of sight again
 */
export function PlanEditor(props) {
  const { api, context, row, readOnly, active, startsRaised } = props;
  const { question, questionTop, issues, refusedInField } = props;
  const { onMessageBox, onOpenRow, onFocusField, onRemoveRow, onLowered } = props;
  const { renderFields, keyboard } = props;
  const { theme } = useTheme();
  const { nodeKey } = row.node;
  // The rows whose plan is edited; the others' is only looked at.
  const edits = nodeKey === 'floors' || nodeKey === 'rooms';
  const { floorId, roomId } = row;
  const { seen, openRow, landing } = useWayToRow({ context, active, onOpenRow });
  const plan = usePlanView({
    context,
    scope: roomId ? { floorId, roomId } : { floorId },
    element: edits ? null : buildingPlanEntryElement(nodeKey, row),
    readOnly: readOnly || !edits,
    picks: edits,
    active,
    waits: !seen,
    startsOnFront: context.onFront,
    onFocusRow: (path) => openFrom(path),
    onMessageBox,
  });
  const { view, panel, selection, floors, messages, status, lengthField, lessMotion } = plan;
  const { front, view3d } = plan;
  // Neither edits anything: what would says to switch to the plan.
  const looks = front.shown || view3d.shown;
  // From Front, an entry opens on Front.
  const openFrom = (path, options) => openRow(path, { ...options, onFront: front.shown });
  const typing = Boolean(lengthField) && !question;

  const ofElement = Boolean(panel) && !panel.actions.some(({ id }) => id === 'select');
  const openDetails =
    ofElement && panel.actions.some(({ id }) => id === 'details')
      ? () => selection?.path && openFrom(selection.path, { raised: true })
      : null;

  const keyboardTop = useKeyboardTop();
  const keyboardShown = Number.isFinite(keyboardTop);
  // In a field, not in a length's: the fields then need the strip's room.
  const inFields = useTypingInFields(keyboard) && !typing;
  const under = edits ? PANEL_HEIGHT : BAR_HEIGHT;
  const { sheet, list, strip, planHeight, inset, spot } = useEditorLayout({
    under,
    typing,
    inFields,
    keyboardTop,
    startsRaised: !edits || startsRaised,
    keeps: !edits,
    setAside: Boolean(question),
    lessMotion,
    // In an element's own entry nothing else is selected: its own fields come up.
    onPull: edits ? openDetails : null,
  });
  const { place, cornerOf } = spot;
  const overlap = keyboardOverlap(place && { y: place.top, height: place.height }, keyboardTop);
  const { lift, expectKeyboard } = useKeyboardLift({ typing, keyboardShown, overlap });
  const typingTop = !place ? 0 : place.height - Math.max(lift, inset) - TYPING_HEIGHT;

  const raised = sheet.raised && !question;
  const sheets = usePlanSheets({ place, strip, overFields: raised });
  const covered = coveredBy({
    ...{ place, planHeight, strip, fieldsUp: raised, sheetHeight: sheets.height },
    typingTop: typing ? typingTop : null,
  });
  useEffect(() => {
    if (question) endTyping();
  }, [question]);
  const cardTop = questionTop == null || !place ? null : questionTop - place.top;
  usePlanQuestion(plan, question, cardTop == null ? null : Math.max(0, planHeight - cardTop));

  const width = place?.width;
  const alone = !raised && !sheets.height;
  usePlanFrame({ view, width, height: planHeight, covered, whole: alone, topRow: !edits });
  // The strip over an element's fields is small: where it is, not its lengths.
  useShownLayers(view, edits || !raised);
  const note = usePlanNote();
  const offers = { below: floors.below, inEntry: Boolean(roomId), in3d: view3d.shown };
  // The entry's own refusals show on its plan, with the plan's, and go with the next edit.
  const showsIssues = useRef(false);
  useEffect(() => {
    if (!view || !(issues.length || showsIssues.current)) return;
    showsIssues.current = issues.length > 0;
    view.showIssues(issues);
  }, [view, issues]);
  useEffect(() => {
    if (!sheet.there) onLowered();
  }, [sheet.there]);
  useLanding({ landing, view, edits, sheet });

  const found = useEditorIssues({ plan, context, roomId, sheet, openRow, onFocusField });

  useImperativeHandle(
    api,
    () => ({
      raise(then) {
        if (typing) view?.stepBack();
        sheet.raise(then);
      },
      back() {
        if (typing) return Boolean(view?.stepBack());
        // Back to what the entry starts as, its plan or its fields, and then out of it.
        if (sheet.raised === edits) {
          if (edits) sheet.lower();
          else sheet.raise();
          return true;
        }
        return edits && Boolean(view?.stepBack());
      },
      showIssues: found.show,
      showRow: found.showRow,
      still: () => whenStill(() => sheet.isStill() && !view?.isMoving()),
    }),
    [edits, sheet.raise, sheet.lower, sheet.isStill, sheet.raised, typing, view]
  );

  const act = (id) => {
    if (view.runAction(id)) return;
    if (id === 'details' && !ofElement) sheet.raise();
    else if (id === 'details') openDetails?.();
    else if (id === 'open' && selection?.path) openFrom(selection.path);
    else if (id === 'remove' && selection?.path) onRemoveRow(selection.path);
  };

  const fingers = useMemo(() => (view ? planFingers(view, cornerOf) : null), [view, cornerOf]);
  const filled = seen && sheet.filled;
  const fields = useMemo(
    () => (filled ? renderFields(list) : null),
    [filled, renderFields, list]
  );
  // Said over the fields, unless one of them says it itself.
  const refusal = !typing && !question && !refusedInField && messages.messages.length > 0;
  return (
    <View
      ref={spot.ref}
      collapsable={false}
      onLayout={spot.onLayout}
      style={{ flex: 1, overflow: 'hidden', backgroundColor: theme.color.section }}
    >
      <View
        {...fingers}
        accessibilityLabel="Building plan canvas"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: planHeight,
          overflow: 'hidden',
        }}
      >
        {view && width > 0 ? (
          <>
            <PlanSceneView
              {...{ view, active, width }}
              height={planHeight}
              shown={view3d.shown}
              onFailed={() => note[1](planText('plan.view3d.failedHere'))}
            />
            <PlanDrawing view={view} width={width} height={planHeight} />
          </>
        ) : null}
      </View>
      {question ? null : (
        <View
          pointerEvents="box-none"
          // Under the fields: not there for a screen reader either.
          accessibilityElementsHidden={raised}
          importantForAccessibility={raised ? 'no-hide-descendants' : 'auto'}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        >
          {sheets.height ? null : (
            <PlanOver
              view={view}
              // Over the fields while they are up, and beside what is typed.
              messages={raised || typing ? null : messages}
              history={edits ? historyOf(context, view, readOnly) : null}
              issues={
                edits ? <PlanIssueCount count={found.count} onPress={found.show} /> : null
              }
              onFront={looks}
              bottom={under + inset}
            />
          )}
          {alone ? (
            <PlanTop
              {...{ view, front, view3d }}
              show={{ offers, open: sheets.showing, onPress: () => sheets.setShowing(true) }}
              note={note}
            />
          ) : null}
          {edits ? (
            <PlanPanel
              panel={panel}
              onAction={act}
              onWaits={looks ? () => note[1](planText('plan.view.toolsInFront')) : null}
              onClose={() => view.stepBack()}
              onRaise={openDetails || (() => sheet.raise())}
              pull={sheet.pull}
              inset={inset}
            />
          ) : (
            <PlanBar panel={panel} onRaise={() => sheet.raise()} pull={sheet.pull} inset={inset} />
          )}
        </View>
      )}
      <PlanFields
        sheet={sheet}
        raised={raised}
        strip={strip}
        height={place?.height || 0}
        {...{ keyboard, lessMotion }}
        over={
          edits ? null : (
            <PlanTop {...{ view, front, view3d, note }} show={null} saysViewOnly={!refusal} />
          )
        }
      >
        {fields}
      </PlanFields>
      {refusal && raised ? (
        <RefusalOverFields view={view} messages={messages} strip={strip} typing={inFields} />
      ) : null}
      {typing && view ? (
        <PlanTyping
          view={view}
          field={lengthField}
          messages={messages}
          status={status}
          top={typingTop}
          from={place.height}
          inset={inset}
          onTouched={expectKeyboard}
          lessMotion={lessMotion}
        />
      ) : null}
      <PlanSheets sheets={sheets} offers={offers} issues={found.list} />
    </View>
  );
}
