import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMaskedEntry } from '../src/utils/masked-entry.js';

test('dates gain separators as digits are typed', () => {
  assert.equal(formatMaskedEntry('', '2', 'date'), '2');
  assert.equal(formatMaskedEntry('2026', '20261', 'date'), '2026-1');
  assert.equal(formatMaskedEntry('2026-1', '2026-11', 'date'), '2026-11');
  assert.equal(formatMaskedEntry('2026-11', '2026-111', 'date'), '2026-11-1');
  assert.equal(formatMaskedEntry('2026-11-1', '2026-11-12', 'date'), '2026-11-12');
  assert.equal(formatMaskedEntry('2026-11-12', '2026-11-123', 'date'), '2026-11-12');
});

test('times gain separators, with optional seconds', () => {
  assert.equal(formatMaskedEntry('14', '143', 'time'), '14:3');
  assert.equal(formatMaskedEntry('14:3', '14:30', 'time'), '14:30');
  assert.equal(formatMaskedEntry('14:30', '14:301', 'time'), '14:30:1');
  assert.equal(formatMaskedEntry('14:30:1', '14:30:15', 'time'), '14:30:15');
});

test('a pasted run of digits is grouped', () => {
  assert.equal(formatMaskedEntry('', '20261112', 'date'), '2026-11-12');
  assert.equal(formatMaskedEntry('', '1430', 'time'), '14:30');
});

test('deleting keeps the text as typed', () => {
  assert.equal(formatMaskedEntry('2026-1', '2026-', 'date'), '2026-');
  assert.equal(formatMaskedEntry('2026-', '2026', 'date'), '2026');
  assert.equal(formatMaskedEntry('14:3', '14:', 'time'), '14:');
});

test('other formats are never rewritten', () => {
  assert.equal(formatMaskedEntry('12/11', '12/11/', 'date'), '12/11/');
  assert.equal(formatMaskedEntry('', 'today', 'date'), 'today');
  assert.equal(formatMaskedEntry('', '2:30 pm', 'time'), '2:30 pm');
});

test('a separator typed after a complete group is kept', () => {
  assert.equal(formatMaskedEntry('11', '11:', 'time'), '11:');
  assert.equal(formatMaskedEntry('11:30', '11:30:', 'time'), '11:30:');
  assert.equal(formatMaskedEntry('2026', '2026-', 'date'), '2026-');
  assert.equal(formatMaskedEntry('1', '1:', 'time'), '1');
});
