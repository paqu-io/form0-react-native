import React from 'react';
import { ControlTextInput } from '../control-input.jsx';
import { formatMaskedEntry } from '../utils/masked-entry.js';

// Do not hide invalid loaded values or incomplete user input through display conversion.
const normalizeDateValue = (raw) => (typeof raw === 'string' ? raw : '');

export function DateFieldComponent({ value, onChange, onKeyDown, readOnly, inputProps = {} }) {
  const normalizedValue = normalizeDateValue(value);
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const isDisabled = readOnly;

  const handleChange = (text) => {
    if (typeof onChange !== 'function' || readOnly) return;
    // Number keypad: separators are added while digits are typed (see masked-entry.js).
    const next = formatMaskedEntry(normalizedValue, text, 'date');
    onChange(next === '' ? null : next);
  };

  return (
    <ControlTextInput
      value={normalizedValue}
      onChangeText={handleChange}
      onKeyPress={onKeyDown}
      placeholder="YYYY-MM-DD"
      keyboardType="number-pad"
      disabled={Boolean(isDisabled)}
      {...restInputProps}
    />
  );
}
