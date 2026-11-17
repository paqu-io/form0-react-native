import React from 'react';
import { ControlTextInput } from '../control-input.jsx';
import { formatMaskedEntry } from '../utils/masked-entry.js';

// Keep partial or invalid typed values visible so the user can finish or correct them.
const normalizeTimeValue = (raw) => (typeof raw === 'string' ? raw : '');

export function TimeFieldComponent({ value, onChange, onKeyDown, readOnly, inputProps = {} }) {
  const normalizedValue = normalizeTimeValue(value);
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const isDisabled = readOnly;

  const handleChange = (text) => {
    if (typeof onChange !== 'function' || readOnly) return;
    if (text === '') {
      onChange(null);
      return;
    }
    // Number keypad: separators are added while digits are typed (see masked-entry.js).
    onChange(formatMaskedEntry(normalizedValue, text, 'time'));
  };

  return (
    <ControlTextInput
      value={normalizedValue}
      onChangeText={handleChange}
      onKeyPress={onKeyDown}
      placeholder="HH:MM[:SS]"
      keyboardType="number-pad"
      disabled={Boolean(isDisabled)}
      {...restInputProps}
    />
  );
}
