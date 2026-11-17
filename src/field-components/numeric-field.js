import { useBuildingPlanPresentation } from '../building-plan/presentation.jsx';
import React from 'react';
import { ControlTextInput } from '../control-input.jsx';

export function NumericFieldComponent({ field, value, onChange, onKeyDown, inputProps = {} }) {
  const { locale } = useBuildingPlanPresentation();
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const isDisabled = inputProps.readOnly;

  const handleChange = (text) => {
    if (typeof onChange !== 'function') return;
    if (field?.format === 'integer' && (text.includes('.') || text.includes(','))) {
      return;
    }
    const nextValue = text === '' ? null : Number(text.replace(',', '.'));
    onChange(nextValue);
  };

  return (
    <ControlTextInput
      value={
        value === null || value === undefined
          ? ''
          : String(value).replace('.', locale === 'en' ? '.' : ',')
      }
      onChangeText={handleChange}
      onKeyPress={onKeyDown}
      keyboardType="numeric"
      disabled={Boolean(isDisabled)}
      {...restInputProps}
    />
  );
}
