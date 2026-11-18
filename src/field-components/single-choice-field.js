import { useBuildingPlanPresentation } from '../building-plan/presentation.jsx';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useTheme } from '../theme-context.jsx';
import { afterKeyboardCloses, endTyping } from '../keyboard-dismiss.js';
import { inputStyle } from '../control-styles.js';
import { Text, TextInput } from '../typography.jsx';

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

export function SingleChoiceFieldComponent({ field, value, onChange, readOnly, inputProps = {} }) {
  const presentation = useBuildingPlanPresentation();
  const { theme } = useTheme();
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const choices = Array.isArray(field?.choices) ? field.choices : [];
  const displayMode = field?.display || 'default';
  const isSearchable =
    field?.is_searchable === true && field?.is_searchable_mode === 'default';
  const selectedChoice = value?.choice?.[0]?.value ?? '';
  const otherEntries = Array.isArray(value?.other) ? value.other : [];
  const hasOtherSelection = field?.allow_other && otherEntries.length > 0;
  const otherValue = hasOtherSelection ? otherEntries[0]?.label ?? '' : '';
  const isOtherSelected = field?.allow_other && hasOtherSelection;
  const showOtherInput = field?.allow_other && isOtherSelected;
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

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

  const closePicker = () => {
    setPickerOpen(false);
    setSearchQuery('');
  };

  const clearSelection = () => {
    emitChange('', '');
    closePicker();
  };

  if (displayMode !== 'radio') {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filteredChoices =
      !isSearchable || !normalizedQuery
        ? choices
        : choices.filter((choice) => {
            const label = choice?.label ?? '';
            return String(label).toLowerCase().includes(normalizedQuery);
          });
    const selectedChoiceLabel = choices.find((choice) => choice.value === selectedChoice)?.label;
    const displayLabel = isOtherSelected
      ? presentation.t('Other')
      : selectedChoiceLabel ?? (selectedChoice !== '' ? selectedChoice : '');
    const hasSelection = isOtherSelected || selectedChoice !== '';
    const selectionText = displayLabel || 'Select an option...';

    return (
      <View>
        <Pressable
          onPress={openPicker}
          disabled={readOnly}
          style={({ pressed }) => [
            inputStyle(theme, { disabled: readOnly }),
            { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
            pressed && !readOnly ? { backgroundColor: theme.color.fillPress } : null,
          ]}
        >
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              fontSize: theme.fontSize.md,
              color: hasSelection ? theme.color.foreground : theme.color.placeholder,
            }}
          >
            {selectionText}
          </Text>
          <View style={{ transform: [{ rotate: '90deg' }] }}>
            <ChevronRight size={18} color={theme.color.icon} strokeWidth={2} />
          </View>
        </Pressable>

        {showOtherInput && (
          <TextInput
            value={otherValue || ''}
            onChangeText={handleOtherChange}
            editable={!readOnly}
            placeholder="Please specify..."
            placeholderTextColor={theme.color.placeholder}
            style={[
              inputStyle(theme, { disabled: readOnly }),
              { marginTop: 8 },
            ]}
            {...restInputProps}
          />
        )}

        <Modal
          visible={isPickerOpen}
          transparent
          animationType="fade"
          onRequestClose={closePicker}
          statusBarTranslucent
        >
          <Pressable
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.35)',
              justifyContent: 'flex-end',
            }}
            onPress={closePicker}
          >
            <Pressable
              style={{
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                paddingHorizontal: 16,
                paddingTop: 8,
                paddingBottom: 24,
                maxHeight: '80%',
                backgroundColor: theme.color.background,
              }}
              onPress={(event) => event.stopPropagation()}
            >
              <View
                style={{
                  alignSelf: 'center',
                  width: 40,
                  height: 5,
                  borderRadius: 3,
                  marginBottom: 12,
                  backgroundColor: theme.color.borderStrong,
                }}
              />
              <Text
                style={{
                  color: theme.color.foreground,
                  fontSize: theme.fontSize.md,
                  fontWeight: '700',
                  marginBottom: 12,
                }}
              >
                Select an option
              </Text>
              {isSearchable && (
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoFocus
                  placeholder="Search..."
                  placeholderTextColor={theme.color.placeholder}
                  style={[
                    inputStyle(theme, { disabled: readOnly }),
                    { marginBottom: 12 },
                  ]}
                />
              )}
              <ScrollView>
                {filteredChoices.map((choice) => {
                  const isSelected = !isOtherSelected && selectedChoice === choice.value;
                  return (
                    <Pressable
                      key={choice.value}
                      onPress={() => {
                        handleSelect(choice.value);
                        closePicker();
                      }}
                      style={({ pressed }) => [
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          minHeight: 48,
                          paddingHorizontal: 8,
                          borderRadius: theme.borderRadius.md,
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

                {filteredChoices.length === 0 && (
                  <Text style={{ color: theme.color.placeholder, paddingVertical: 8 }}>
                    No results
                  </Text>
                )}

                {field?.allow_other && (
                  <Pressable
                    onPress={() => {
                      handleSelect(OTHER_OPTION_VALUE);
                      closePicker();
                    }}
                    style={({ pressed }) => [
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          minHeight: 48,
                          paddingHorizontal: 8,
                          borderRadius: theme.borderRadius.md,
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
                    <Text style={{ flex: 1, color: theme.color.foreground, fontSize: theme.fontSize.md }}>{presentation.t('Other')}</Text>
                  </Pressable>
                )}
              </ScrollView>

              <View
                style={{
                  marginTop: 12,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                }}
              >
                <Pressable
                  onPress={clearSelection}
                  style={{
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                  }}
                >
                  <Text style={{ color: theme.color.primary, fontWeight: '600' }}>Clear</Text>
                </Pressable>
                <Pressable
                  onPress={closePicker}
                  style={{
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                  }}
                >
                  <Text style={{ color: theme.color.primary, fontWeight: '600' }}>Done</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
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
            <Text style={{ flex: 1, color: theme.color.foreground, fontSize: theme.fontSize.md }}>{choice.label || choice.value}</Text>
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
            <Text style={{ flex: 1, color: theme.color.foreground, fontSize: theme.fontSize.md }}>{presentation.t('Other')}</Text>
          </Pressable>
          {showOtherInput && (
            <TextInput
              value={otherValue || ''}
              onChangeText={handleOtherChange}
              editable={!readOnly}
              placeholder="Please specify..."
              placeholderTextColor={theme.color.placeholder}
              style={[
                inputStyle(theme, { disabled: readOnly }),
                {  },
              ]}
              {...restInputProps}
            />
          )}
        </View>
      )}
    </View>
  );
}
