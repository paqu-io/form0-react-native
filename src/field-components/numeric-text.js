// What is typed in a number field, before it is a whole number: "2," on the way to "2,5".

/**
 * The number a text stands for, with a comma or a dot: null while there is none yet ("", "-"),
 * undefined when it is no number at all.
 */
export function typedNumber(text) {
  const plain = String(text).trim().replace(',', '.');
  if (/^-?\.?$/.test(plain)) return null;
  return /^-?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : undefined;
}

/** A number as its field shows it at rest. */
export function numberText(value, locale) {
  if (value === null || value === undefined) return '';
  return String(value).replace('.', locale === 'en' ? '.' : ',');
}

/**
 * What a key press in the field does.
 * @param {string} text the field's whole text now
 * @param {{ value: number | null | undefined, integer: boolean }} field its value before
 * @returns {{ refused: true } | { draft: { text: string, value: unknown, waits: boolean },
 *   number: number | null, changed: boolean }} `draft`: the text to keep showing (`keepsDraft`)
 */
export function typeNumber(text, { value, integer }) {
  const number = typedNumber(text);
  if (number === undefined || (integer && /[.,]/.test(text))) return { refused: true };
  const changed = number !== (value ?? null);
  return { draft: { text, value, waits: changed }, number, changed };
}

/**
 * The typed text once the field's value may have changed: kept for the value it gave (rounded or
 * not), given up for one that came from elsewhere, a reset or an event's.
 */
export function keepsDraft(draft, value) {
  if (!draft || Object.is(draft.value, value)) return draft;
  return draft.waits ? { ...draft, value, waits: false } : null;
}
