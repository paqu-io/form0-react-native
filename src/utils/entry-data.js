/**
 * Whether an entry's data is the same as when it opened: what a dialog's Cancel asks about
 * (2026-11-22). Data only:
 * - a row's display state isn't data (`visible`, `required`, `errors`, `read_only`: a plan
 *   editor's draft rows carry its evaluation, the snapshot an entry opened with doesn't);
 * - an empty value is empty however it is written (`null`, `''`, `[]`, an empty choice: a plan
 *   row saved by core has `null` where the dialog holds `{ choice: [], other: [] }`).
 * Rows of other RepeatableSections carry no display state, so only real edits count for them,
 * as before.
 */

const DISPLAY_STATE = new Set(['visible', 'required', 'errors', 'read_only']);
/** The fields whose values only the engine writes (core's `assertWritableField` refuses them). */
export const ENGINE_WRITTEN = new Set(['CalculatedField', 'LabelField', 'TitleField']);
const CHOICE_PARTS = new Set(['choice', 'choices', 'other']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** `null`, `undefined`, `''`, `[]`, or a choice with nothing chosen. */
export function isEmptyValue(value) {
  if (value == null || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (!isObject(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.length > 0 &&
    keys.every((key) => CHOICE_PARTS.has(key) && Array.isArray(value[key]) && !value[key].length)
  );
}

function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((entry, index) => same(entry, b[index]));
  if (isObject(a) && isObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) if (!same(a[key], b[key])) return false;
    return true;
  }
  return false;
}

function sameValues(a = {}, b = {}, ignore) {
  for (const key of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (ignore?.has(key)) continue;
    const left = a?.[key];
    const right = b?.[key];
    if (!(isEmptyValue(left) && isEmptyValue(right)) && !same(left, right)) return false;
  }
  return true;
}

function sameRow(a, b, ignore) {
  if (!isObject(a) || !isObject(b)) return same(a, b);
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (DISPLAY_STATE.has(key)) continue;
    const equal =
      key === 'values'
        ? sameValues(a.values, b.values, ignore)
        : key === 'repeatable'
          ? sameRepeatable(a.repeatable, b.repeatable, ignore)
          : same(a[key], b[key]);
    if (!equal) return false;
  }
  return true;
}

function sameRepeatable(a = {}, b = {}, ignore) {
  for (const key of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const left = a?.[key] || [];
    const right = b?.[key] || [];
    if (left.length !== right.length) return false;
    if (!left.every((row, index) => sameRow(row, right[index], ignore))) return false;
  }
  return true;
}

/**
 * The data names of the fields under a schema element whose values only the engine writes (a
 * calculated field), in its sections and lists at any depth: not edits (2026-12-14, a floor's
 * rooms' calculated "Finish to order", missing from the record it opened with, made Cancel ask).
 * @param {object} element a RepeatableSection (or any element with `elements`)
 * @returns {Set<string>}
 */
export function engineWrittenNames(element) {
  const names = new Set();
  const walk = (elements = []) => {
    for (const field of elements) {
      if (ENGINE_WRITTEN.has(field?.type) && field.data_name) names.add(field.data_name);
      if (Array.isArray(field?.elements)) walk(field.elements);
    }
  };
  walk(element?.elements);
  return names;
}

/**
 * @param {{ values?: object, repeatable?: object }} current
 * @param {{ values?: object, repeatable?: object }} initial
 * @param {{ ignore?: Set<string> }} [options] data names left out: what only the engine writes
 *   (`engineWrittenNames`)
 * @returns {boolean} true when nothing but display state, the spelling of empty values or what
 *   only the engine writes differs
 */
export function sameEntryData(current, initial, { ignore } = {}) {
  return (
    sameValues(current?.values, initial?.values, ignore) &&
    sameRepeatable(current?.repeatable, initial?.repeatable, ignore)
  );
}
