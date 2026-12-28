import { useBuildingPlanPresentation } from '../building-plan/presentation.jsx';
import React, { useState } from 'react';
import { ControlTextInput } from '../control-input.jsx';
import { keepsDraft, numberText, typeNumber } from './numeric-text.js';

export function NumericFieldComponent({ field, value, onChange, onKeyDown, inputProps = {} }) {
  const { locale } = useBuildingPlanPresentation();
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const isDisabled = inputProps.readOnly;
  // The text as typed, until the field is left: a number has no "2," to show.
  const [typed, setTyped] = useState(null);
  const draft = keepsDraft(typed, value);
  if (draft !== typed) setTyped(draft);

  const handleChange = (text) => {
    if (typeof onChange !== 'function') return;
    const press = typeNumber(text, { value, integer: field?.format === 'integer', draft });
    if (press.refused) return;
    setTyped(press.draft);
    if (press.changed) onChange(press.number);
  };

  return (
    <ControlTextInput
      value={draft ? draft.text : numberText(value, locale)}
      onChangeText={handleChange}
      onKeyPress={onKeyDown}
      keyboardType="numeric"
      disabled={Boolean(isDisabled)}
      {...restInputProps}
      onBlur={(event) => {
        setTyped(null);
        restInputProps.onBlur?.(event);
      }}
    />
  );
}
