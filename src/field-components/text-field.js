import React from 'react';
import { ControlTextInput } from '../control-input.jsx';

export function TextFieldComponent({ value, onChange, onKeyDown, inputProps = {} }) {
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const isDisabled = inputProps.readOnly;

  return (
    <ControlTextInput
      value={value ?? ''}
      onChangeText={onChange}
      onKeyPress={onKeyDown}
      disabled={Boolean(isDisabled)}
      {...restInputProps}
    />
  );
}
