import { useBuildingPlanPresentation } from '../building-plan/presentation.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme-context.jsx';
import { afterKeyboardCloses, endTyping } from '../keyboard-dismiss.js';
import { inputStyle } from '../control-styles.js';
import { Text, TextInput } from '../typography.jsx';
import { ChoicePickerSheet, ChoiceTrigger } from './choice-picker.jsx';

const OTHER_OPTION_VALUE = '__other__';

function mapChoice(field, value) {
  const choice = Array.isArray(field?.choices)
    ? field.choices.find((c) => c && c.value === value)
    : null;
  if (choice) {
    return {
      value: choice.value,
      ...(choice.label ? { label: choice.label } : {}),
    };
  }
  return value ? { value } : null;
}

function mapChoices(field, values) {
  return Array.from(values)
    .map((choiceValue) => mapChoice(field, choiceValue))
    .filter(Boolean);
}

// onOtherBlur: the Other box left (a plan entry saves its row then, as for a text field;
// 2026-12-12).
export function MultiChoiceFieldComponent({
  field,
  value,
  onChange,
  readOnly,
  inputProps = {},
  onOtherBlur,
}) {
  const presentation = useBuildingPlanPresentation();
  const { theme } = useTheme();
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const choices = Array.isArray(field?.choices) ? field.choices : [];
  const displayMode = field?.display || 'default';
  const isSearchable = field?.is_searchable === true && field?.is_searchable_mode === 'default';
  const selectedValues = new Set(
    Array.isArray(value?.choices) ? value.choices.map((c) => c.value).filter(Boolean) : []
  );
  const otherEntries = Array.isArray(value?.other) ? value.other : [];
  const hasOtherSelection = field?.allow_other && otherEntries.length > 0;
  const otherValue = hasOtherSelection ? (otherEntries[0]?.label ?? '') : '';
  const showOtherInput = field?.allow_other && hasOtherSelection;
  const [isPickerOpen, setPickerOpen] = useState(false);

  const emitChange = (nextChoices, nextOtherLabel, forceOther = false) => {
    if (typeof onChange !== 'function' || readOnly) return;
    const normalizedChoices = mapChoices(field, nextChoices);
    const shouldIncludeOther =
      field?.allow_other && (forceOther || (nextOtherLabel && nextOtherLabel.length > 0));
    const normalizedOther = shouldIncludeOther ? [{ label: nextOtherLabel ?? '' }] : [];
    onChange({
      choices: normalizedChoices,
      other: normalizedOther,
    });
  };

  // Toggles start from the selection just sent until the engine's value comes back, so quick
  // taps on a slow engine do not undo each other (as on web).
  const pending = useRef(null);
  useEffect(() => {
    pending.current = null;
  }, [value]);
  const toggle = (update) => {
    if (readOnly) return;
    // Choosing ends typing in another field, as on web (its keyboard would stay up).
    endTyping();
    const current = pending.current || {
      choices: new Set(selectedValues),
      other: hasOtherSelection,
    };
    const next = { choices: new Set(current.choices), other: current.other };
    update(next);
    pending.current = next;
    emitChange(next.choices, next.other ? otherValue : '', next.other);
  };
  const toggleChoice = (choiceValue) =>
    toggle((next) => {
      if (next.choices.has(choiceValue)) next.choices.delete(choiceValue);
      else next.choices.add(choiceValue);
    });
  const toggleOther = () =>
    toggle((next) => {
      next.other = !next.other;
    });

  const handleOtherChange = (text) => {
    emitChange(new Set(selectedValues), text, true);
  };

  const openPicker = () => {
    if (readOnly) return;
    afterKeyboardCloses(() => setPickerOpen(true));
  };

  const closePicker = () => setPickerOpen(false);

  // The × on the field.
  const clearSelection = () => {
    endTyping();
    pending.current = null;
    emitChange(new Set(), '', false);
  };

  if (displayMode !== 'checkbox') {
    const options = choices.map((choice) => ({
      value: choice.value,
      label: choice.label || choice.value,
    }));
    const otherOption = field?.allow_other
      ? { value: OTHER_OPTION_VALUE, label: presentation.t('Other') }
      : null;
    const chosen = new Set(selectedValues);
    if (hasOtherSelection) chosen.add(OTHER_OPTION_VALUE);
    // In option order, "Other" last, as on web.
    const chosenLabels = [
      ...options.filter((option) => chosen.has(option.value)).map((option) => option.label),
      ...(otherOption && hasOtherSelection ? [otherOption.label] : []),
    ];

    return (
      <View>
        <ChoiceTrigger
          labels={chosenLabels}
          placeholder="Select options..."
          multiple
          readOnly={readOnly}
          onOpen={openPicker}
          onClear={clearSelection}
        />
        {showOtherInput && !isPickerOpen && (
          <TextInput
            value={otherValue || ''}
            onChangeText={handleOtherChange}
            onBlur={onOtherBlur}
            editable={!readOnly}
            placeholder="Please specify..."
            placeholderTextColor={theme.color.placeholder}
            style={[inputStyle(theme, { disabled: readOnly }), { marginTop: 8 }]}
            {...restInputProps}
          />
        )}
        <ChoicePickerSheet
          visible={isPickerOpen}
          onClose={closePicker}
          title={field?.label || field?.data_name || ''}
          options={options}
          otherOption={otherOption}
          chosen={chosen}
          multiple
          searchable={isSearchable}
          onPick={(next) => (next === OTHER_OPTION_VALUE ? toggleOther() : toggleChoice(next))}
        />
      </View>
    );
  }

  return (
    <View>
      {choices.map((choice) => {
        const isSelected = selectedValues.has(choice.value);
        return (
          <Pressable
            key={choice.value}
            onPress={() => toggleChoice(choice.value)}
            disabled={readOnly}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 44,
                paddingHorizontal: 8,
                marginHorizontal: -8,
                borderRadius: theme.borderRadius.md,
                opacity: readOnly ? 0.6 : 1,
              },
              pressed ? { backgroundColor: theme.color.fillPress } : null,
            ]}
          >
            <View
              style={{
                width: 20,
                height: 20,
                borderWidth: 1.5,
                borderColor: theme.color.borderStrong,
                borderRadius: 5,
                marginRight: 12,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isSelected ? (
                <View
                  style={{
                    width: 10,
                    height: 10,
                    backgroundColor: theme.color.primary,
                  }}
                />
              ) : null}
            </View>
            <Text style={{ flex: 1, color: theme.color.foreground, fontSize: theme.fontSize.md }}>
              {choice.label || choice.value}
            </Text>
          </Pressable>
        );
      })}

      {field?.allow_other && (
        <View style={{ marginTop: 4 }}>
          <Pressable
            onPress={toggleOther}
            disabled={readOnly}
            style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}
          >
            <View
              style={{
                width: 20,
                height: 20,
                borderWidth: 1.5,
                borderColor: theme.color.borderStrong,
                borderRadius: 5,
                marginRight: 12,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {hasOtherSelection ? (
                <View
                  style={{
                    width: 10,
                    height: 10,
                    backgroundColor: theme.color.primary,
                  }}
                />
              ) : null}
            </View>
            <Text style={{ flex: 1, color: theme.color.foreground, fontSize: theme.fontSize.md }}>
              {presentation.t('Other')}
            </Text>
          </Pressable>
          {showOtherInput && (
            <TextInput
              value={otherValue || ''}
              onChangeText={handleOtherChange}
              onBlur={onOtherBlur}
              editable={!readOnly}
              placeholder="Please specify..."
              placeholderTextColor={theme.color.placeholder}
              style={[inputStyle(theme, { disabled: readOnly }), {}]}
              {...restInputProps}
            />
          )}
        </View>
      )}
    </View>
  );
}
