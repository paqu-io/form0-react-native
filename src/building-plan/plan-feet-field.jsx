import React, { useState } from 'react';
import { keepsBuildingPlanFieldDraft, typeInBuildingPlanField } from 'form0-core/runtime';
import { ControlTextInput } from '../control-input.jsx';

/**
 * The text of one of the plan's own lengths or thicknesses in a form in feet and inches
 * (2026-12-30): `8' 10"`, as on the drawing. It stays as typed until the field is left, and only
 * then reads as the plan writes it. The field's value stays a number of metres. Every other number
 * field, and an application's own component for number fields, goes on as before (`FieldRenderer`);
 * the web's is the same (form0-react's `plan-number-field.jsx`).
 * @param {{ presentation: object, field: object, value: unknown, enabled: boolean,
 *   onChange?: (metres: number | null) => void }} options `enabled`: false for any other field
 * @returns {{ text: string, message: string | null, type: (text: string) => void,
 *   leave: () => void } | null} `message`: the field was left on a text that is no length
 */
export function usePlanFeetField({ presentation, field, value, enabled, onChange }) {
  const [typed, setTyped] = useState(null);
  const draft = enabled ? keepsBuildingPlanFieldDraft(typed, value) : null;
  if (draft !== typed) setTyped(draft);
  if (!enabled) return null;

  return {
    text: draft ? draft.text : presentation.fieldText(field, value),
    message: draft?.left ? presentation.unreadField(field) : null,
    type(text) {
      if (!onChange) return;
      const read = (typing) => presentation.readField(field, typing);
      const press = typeInBuildingPlanField(text, { value, draft, read });
      // Once said, the message stays until the text can be read.
      setTyped({ ...press.draft, left: Boolean(draft?.left && press.draft.unread) });
      if (press.changed) onChange(press.value);
    },
    // Left on a text that is no length, the field keeps it and says so; its value is the last one
    // that could be read.
    leave() {
      setTyped(draft?.unread ? { ...draft, left: true } : null);
    },
  };
}

/** Its text box, on the whole keyboard: the numbers' one has no ' or ". */
export function PlanFeetInput({ feet, onKeyDown, inputProps }) {
  const { readOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  return (
    <ControlTextInput
      value={feet.text}
      onChangeText={feet.type}
      onKeyPress={onKeyDown}
      autoCorrect={false}
      autoCapitalize="none"
      keyboardType="default"
      disabled={Boolean(readOnly)}
      {...restInputProps}
      onBlur={(event) => {
        feet.leave();
        restInputProps.onBlur?.(event);
      }}
    />
  );
}
