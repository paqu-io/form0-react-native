import { useBuildingPlanPresentation } from '../building-plan/presentation.jsx';
import React, { useState } from 'react';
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

// onOtherBlur: the Other box left (a plan entry saves its row then, as for a text field;
// 2026-12-12).
export function SingleChoiceFieldComponent({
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
  const selectedChoice = value?.choice?.[0]?.value ?? '';
  const otherEntries = Array.isArray(value?.other) ? value.other : [];
  const hasOtherSelection = field?.allow_other && otherEntries.length > 0;
  const otherValue = hasOtherSelection ? (otherEntries[0]?.label ?? '') : '';
  const isOtherSelected = field?.allow_other && hasOtherSelection;
  const showOtherInput = field?.allow_other && isOtherSelected;
  const [isPickerOpen, setPickerOpen] = useState(false);

  const emitChange = (choiceValue, nextOtherLabel = '') => {
    if (typeof onChange !== 'function' || readOnly) return;

    if (field?.allow_other && choiceValue === OTHER_OPTION_VALUE) {
      onChange({
        choice: [],
        other: [{ label: nextOtherLabel ?? '' }],
      });
      return;
    }

    const mappedChoice = mapChoice(field, choiceValue);
    onChange({
      choice: mappedChoice ? [mappedChoice] : [],
      other: [],
    });
  };

  const handleSelect = (choiceValue) => {
    if (readOnly) return;
    // Choosing ends typing in another field, as on web (its keyboard would stay up).
    endTyping();
    emitChange(choiceValue, otherValue);
  };

  const handleOtherChange = (text) => {
    if (readOnly || typeof onChange !== 'function') return;
    onChange({
      choice: [],
      other: [{ label: text }],
    });
  };

  const openPicker = () => {
    if (readOnly) return;
    afterKeyboardCloses(() => setPickerOpen(true));
  };

  const closePicker = () => setPickerOpen(false);

  // The × on the field.
  const clearSelection = () => {
    endTyping();
    emitChange('', '');
  };

  if (displayMode !== 'radio') {
    const options = choices.map((choice) => ({
      value: choice.value,
      label: choice.label || choice.value,
    }));
    const otherOption = field?.allow_other
      ? { value: OTHER_OPTION_VALUE, label: presentation.t('Other') }
      : null;
    const chosenValue = isOtherSelected ? OTHER_OPTION_VALUE : selectedChoice;
    const chosenLabel = isOtherSelected
      ? otherOption.label
      : (options.find((option) => option.value === selectedChoice)?.label ?? selectedChoice);

    return (
      <View>
        <ChoiceTrigger
          labels={chosenLabel ? [chosenLabel] : []}
          placeholder="Select an option..."
          readOnly={readOnly}
          onOpen={openPicker}
          onClear={clearSelection}
        />
        {showOtherInput && (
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
          chosen={new Set(chosenValue ? [chosenValue] : [])}
          searchable={isSearchable}
          onPick={handleSelect}
        />
      </View>
    );
  }

  return (
    <View>
      {choices.map((choice) => {
        const isSelected = !isOtherSelected && selectedChoice === choice.value;
        return (
          <Pressable
            key={choice.value}
            onPress={() => handleSelect(choice.value)}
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
                borderRadius: 10,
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
                    borderRadius: 5,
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
            onPress={() => handleSelect(OTHER_OPTION_VALUE)}
            disabled={readOnly}
            style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}
          >
            <View
              style={{
                width: 20,
                height: 20,
                borderWidth: 1.5,
                borderColor: theme.color.borderStrong,
                borderRadius: 10,
                marginRight: 12,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isOtherSelected ? (
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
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
