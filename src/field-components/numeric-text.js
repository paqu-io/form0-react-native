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
 * @param {{ value: number | null | undefined, integer: boolean, draft?: object | null }} field its
 *   value before, and the text it kept showing
 * @returns {{ refused: true } | { draft: { text: string, value: unknown, sent: (number | null)[] },
 *   number: number | null, changed: boolean }} `draft`: the text to keep showing (`keepsDraft`),
 *   `sent`: the numbers the form was told and hasn't answered yet
 */
export function typeNumber(text, { value, integer, draft = null }) {
  const number = typedNumber(text);
  if (number === undefined || (integer && /[.,]/.test(text))) return { refused: true };
  const sent = draft?.sent ?? [];
  const changed = number !== (sent.length ? sent[sent.length - 1] : (value ?? null));
  return { draft: { text, value, sent: changed ? [...sent, number] : sent }, number, changed };
}

/**
 * The typed text once the field's value may have changed: kept for the values it gave (rounded or
 * not; keys can be faster than the form, which then answers one after the other), given up for one
 * that came from elsewhere, a reset or an event's.
 */
export function keepsDraft(draft, value) {
  if (!draft || Object.is(draft.value ?? null, value ?? null)) return draft;
  const { sent } = draft;
  if (!sent.length) return null;
  const answered = sent.indexOf(value ?? null);
  return { ...draft, value, sent: sent.slice(answered < 0 ? 1 : answered + 1) };
}
