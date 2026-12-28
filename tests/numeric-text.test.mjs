import assert from 'node:assert/strict';
import test from 'node:test';
import {
  keepsDraft,
  numberText,
  typedNumber,
  typeNumber,
} from '../src/field-components/numeric-text.js';

test('a comma and a dot both make a decimal; half-typed ones are the number so far', () => {
  assert.deepEqual(
    ['2,75', '2.75', '2,', '2.', ',5', '-1,2', ' 3 '].map(typedNumber),
    [2.75, 2.75, 2, 2, 0.5, -1.2, 3]
  );
  assert.deepEqual(['', '-', ',', '-.'].map(typedNumber), [null, null, null, null]);
  assert.deepEqual(['1.2.3', '1,2.3', 'abc', '--1'].map(typedNumber), Array(4).fill(undefined));
  assert.deepEqual(
    [numberText(2.75, 'it'), numberText(2.75, 'en'), numberText(null, 'en'), numberText(0, 'en')],
    ['2,75', '2.75', '', '0']
  );
});

/** Types a text a character at a time, as a field does, its value rounded to `decimals`. */
function typeAll(text, { value = null, decimals = 6, integer = false } = {}) {
  let [now, draft] = [value, null];
  const shown = [];
  for (let length = 1; length <= text.length; length += 1) {
    const press = typeNumber(text.slice(0, length), { value: now, integer, draft });
    if (!press.refused) {
      draft = press.draft;
      if (press.changed) now = press.number === null ? null : Number(press.number.toFixed(decimals));
      draft = keepsDraft(draft, now);
    }
    shown.push(draft ? draft.text : numberText(now, 'en'));
  }
  return { shown, value: now, draft };
}

test('typed a character at a time, the field shows each as it is typed', () => {
  assert.deepEqual(typeAll('2,05').shown, ['2', '2,', '2,0', '2,05']);
  assert.equal(typeAll('2,05').value, 2.05);
  assert.deepEqual(typeAll('-0.5').shown, ['-', '-0', '-0.', '-0.5']);
  assert.deepEqual(typeAll('20.5', { decimals: 0 }).shown, ['2', '20', '20.', '20.5'], 'rounded');
  assert.deepEqual(typeAll('2,5', { integer: true }).shown, ['2', '2', '2'], 'no decimals here');
});

test('a value from elsewhere takes the place of what was typed', () => {
  const { draft, value } = typeAll('250');
  assert.equal(keepsDraft(draft, value), draft);
  assert.equal(keepsDraft(draft, 200), null, 'the default put back');
  assert.equal(keepsDraft(null, 200), null);
  const half = typeNumber('2,', { value: 2, integer: false });
  assert.equal(half.changed, false, 'the same number: nothing to tell');
  assert.equal(keepsDraft(half.draft, 3), null);
});

/** Types each text before the form has answered any; `told` is what it was told. */
function typeAhead(texts, value = null) {
  const told = [];
  let draft = null;
  for (const text of texts) {
    const press = typeNumber(text, { value, integer: false, draft });
    draft = press.draft;
    if (press.changed) told.push(press.number);
  }
  return { draft, told };
}

test('keys faster than the form answers: the text stays as each answer comes', () => {
  const { draft, told } = typeAhead(['3', '3,', '3,1', '3,15']);
  assert.deepEqual(told, [3, 3.1, 3.15], 'the comma alone tells nothing new');
  for (const answers of [[3, 3.1, 3.15], [3.1, 3.15], [3.15]]) {
    const kept = answers.reduce(keepsDraft, draft);
    assert.equal(kept?.text, '3,15', `answered ${answers}`);
    assert.equal(keepsDraft(kept, 2.7), null, 'then one from elsewhere');
  }
  const comma = typeAhead(['3', '31', '31,']).draft;
  assert.equal([3, 31].reduce(keepsDraft, comma)?.text, '31,', 'its comma is not lost');
  const rounded = typeAhead(['2,55', '2,557']).draft;
  assert.equal([2.5, 2.6].reduce(keepsDraft, rounded)?.text, '2,557', 'rounded by the form');
});

test('a key taken back before the form answered is told too', () => {
  assert.deepEqual(typeAhead(['3,1', '3'], 3).told, [3.1, 3]);
});
