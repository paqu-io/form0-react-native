/**
 * What the form's lists of issues say of its plans, as the web's: the outside copy of a wall's
 * field says its side, and a plan's entry lists first the problems to fix in the plan, then the
 * typed values the plan refused. Core words them all; here they take the shape of the phone's list.
 */
import { createBuildingPlanEditor } from 'form0-core/runtime';
import {
  planFloorProblems,
  planProblemIssues,
  planRefusalIssues,
  planSideStates,
} from 'form0-core/building-plan/canvas/internals';

/**
 * The side of a finding's field, "Exterior side", for the outside copy of a wall's: it has the
 * same label as the face's own.
 * @param {{ metadata: object[], record: object, presentation: object }} input
 * @returns {(dataName: string, instancePath: object[]) => string | null}
 */
export function planFindingTags({ metadata, record, presentation }) {
  const { locale, measurementSystem } = presentation;
  const states = planSideStates({
    metadata,
    record,
    createEditor: (meta, repeatable) =>
      createBuildingPlanEditor({
        meta,
        locale,
        measurementSystem,
        record: { values: {}, repeatable },
      }),
  });
  return (dataName, instancePath) => {
    const state = states(dataName, instancePath);
    return state?.outside || state?.opposite ? presentation.fieldTag(state) : null;
  };
}

/** The problems in the plan that keep a floor's entry open; any other entry: none. */
export function floorEntryProblems(context, { locale, measurementSystem }) {
  if (!context) return [];
  const { editor, meta, path } = context;
  const row = editor.resolveRow(path);
  if (row?.node.nodeKey !== 'floors') return [];
  return planFloorProblems({ editor, meta, floorId: row.floorId, locale, measurementSystem });
}

/**
 * The issues a plan's entry lists before its form's own.
 * @param {object} input
 * @param {object[]} input.problems `floorEntryProblems`'s
 * @param {Record<string, string[]>} input.refusals core's `nextPlanRefusals`
 * @param {object[]} input.fields the entry's
 * @param {(field: object) => { label?: string }} input.presentField
 * @returns {object[]} `planPath`: the row whose element shows it, for a problem in the plan
 */
export function planEntryIssues({ problems, refusals, fields, presentField }) {
  const byDataName = new Map(fields.map((field) => [field.data_name, field]));
  return [
    ...planProblemIssues(problems),
    ...planRefusalIssues(refusals, { fieldLookup: { byDataName }, presentField }),
  ].map(({ id, fieldName, label, recordPathLabel, messages, planProblem }) => ({
    id,
    fieldName,
    label,
    message: messages.join(' '),
    instancePath: [],
    sectionLabel: recordPathLabel || null,
    planPath: planProblem?.paths?.[0] || null,
  }));
}
