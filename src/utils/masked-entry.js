// Separators added while digits are typed, so date and time fields can use the number keypad
// (which has no "-" or ":"). Pure, so it runs under `node --test`.

const PATTERNS = {
  date: { groups: [4, 2, 2], separator: '-' }, // YYYY-MM-DD
  time: { groups: [2, 2, 2], separator: ':' }, // HH:MM[:SS]
};

/**
 * The text to show after an edit.
 * - Typing (the text got longer) with only digits and separators: digits are regrouped with
 *   separators, so "202611" becomes "2026-11" and "1430" becomes "14:30".
 * - Deleting, or any other text (a value loaded in another format, a paste with letters): the
 *   text is kept as is, so nothing the user or the record holds is hidden or rewritten.
 * @param {string} previous text before the edit
 * @param {string} next text after the edit
 * @param {'date' | 'time'} kind
 * @returns {string}
 */
export function formatMaskedEntry(previous, next, kind) {
  const pattern = PATTERNS[kind];
  if (!pattern || typeof next !== 'string') return next;
  const before = typeof previous === 'string' ? previous : '';
  if (next.length <= before.length) return next;
  const allowed = new RegExp(`^[0-9${pattern.separator}]*$`);
  if (!allowed.test(next)) return next;

  const total = pattern.groups.reduce((sum, size) => sum + size, 0);
  const digits = next.replace(/\D/g, '').slice(0, total);
  const parts = [];
  let offset = 0;
  for (const size of pattern.groups) {
    if (offset >= digits.length) break;
    parts.push(digits.slice(offset, offset + size));
    offset += size;
  }
  const formatted = parts.join(pattern.separator);
  // A separator typed right after a complete group (from a keyboard that has it) is kept.
  let boundary = 0;
  const atGroupEnd = pattern.groups
    .slice(0, -1)
    .some((size) => (boundary += size) === digits.length);
  return next.endsWith(pattern.separator) && atGroupEnd
    ? formatted + pattern.separator
    : formatted;
}
