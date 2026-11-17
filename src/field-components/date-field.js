import React from 'react';
import { ControlTextInput } from '../control-input.jsx';

// Do not hide invalid loaded values or incomplete user input through display conversion.
const normalizeDateValue = (raw) => (typeof raw === 'string' ? raw : '');

export function DateFieldComponent({ value, onChange, onKeyDown, readOnly, inputProps = {} }) {
  const normalizedValue = normalizeDateValue(value);
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const isDisabled = readOnly;

  const handleChange = (text) => {
    if (typeof onChange !== 'function' || readOnly) return;
    onChange(text === '' ? null : text);
  };

  return (
    <ControlTextInput
      value={normalizedValue}
      onChangeText={handleChange}
      onKeyPress={onKeyDown}
      placeholder="YYYY-MM-DD"
      disabled={Boolean(isDisabled)}
      {...restInputProps}
    />
  );
}
