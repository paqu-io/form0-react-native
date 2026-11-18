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

function mapChoices(field, values) {
  return Array.from(values)
    .map((choiceValue) => mapChoice(field, choiceValue))
    .filter(Boolean);
}

export function MultiChoiceFieldComponent({ field, value, onChange, readOnly, inputProps = {} }) {
  const presentation = useBuildingPlanPresentation();
  const { theme } = useTheme();
  const { readOnly: _ignoredReadOnly, required: _ignoredRequired, ...restInputProps } = inputProps;
  const choices = Array.isArray(field?.choices) ? field.choices : [];
  const displayMode = field?.display || 'default';
  const isSearchable =
    field?.is_searchable === true && field?.is_searchable_mode === 'default';
  const selectedValues = new Set(
    Array.isArray(value?.choices) ? value.choices.map((c) => c.value).filter(Boolean) : []
  );
  const otherEntries = Array.isArray(value?.other) ? value.other : [];
  const hasOtherSelection = field?.allow_other && otherEntries.length > 0;
  const otherValue = hasOtherSelection ? otherEntries[0]?.label ?? '' : '';
  const showOtherInput = field?.allow_other && hasOtherSelection;
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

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

  const toggleChoice = (choiceValue) => {
    if (readOnly) return;
    // Choosing ends typing in another field, as on web (its keyboard would stay up).
    endTyping();
    const next = new Set(selectedValues);
    if (next.has(choiceValue)) {
      next.delete(choiceValue);
    } else {
      next.add(choiceValue);
    }
    emitChange(next, otherValue, hasOtherSelection);
  };

  const toggleOther = () => {
    if (readOnly) return;
    endTyping();
    emitChange(new Set(selectedValues), otherValue, !hasOtherSelection);
  };

  const handleOtherChange = (text) => {
    emitChange(new Set(selectedValues), text, true);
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
    emitChange(new Set(), '', false);
    closePicker();
  };

  if (displayMode !== 'checkbox') {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filteredChoices =
      !isSearchable || !normalizedQuery
        ? choices
        : choices.filter((choice) => {
            const label = choice?.label ?? '';
            return String(label).toLowerCase().includes(normalizedQuery);
          });
    const selectedLabels = Array.from(selectedValues)
      .map((value) => {
        const choice = choices.find((option) => option.value === value);
        return choice?.label ?? choice?.value ?? value;
      })
      .filter((label) => label !== null && label !== undefined && label !== '');
    if (hasOtherSelection) {
      selectedLabels.push(presentation.t('Other'));
    }
    const summaryText =
      selectedLabels.length > 0 ? selectedLabels.join(', ') : 'Select options...';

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
              color: selectedLabels.length > 0 ? theme.color.foreground : theme.color.placeholder,
            }}
          >
            {summaryText}
          </Text>
          <View style={{ transform: [{ rotate: '90deg' }] }}>
            <ChevronRight size={18} color={theme.color.icon} strokeWidth={2} />
          </View>
        </Pressable>

        {showOtherInput && !isPickerOpen && (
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
                Select options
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
                  const isSelected = selectedValues.has(choice.value);
                  return (
                    <Pressable
                      key={choice.value}
                      onPress={() => toggleChoice(choice.value)}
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

                {filteredChoices.length === 0 && (
                  <Text style={{ color: theme.color.placeholder, paddingVertical: 8 }}>
                    No results
                  </Text>
                )}

                {field?.allow_other && (
                  <Pressable
                    onPress={toggleOther}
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
                    <Text style={{ flex: 1, color: theme.color.foreground, fontSize: theme.fontSize.md }}>{presentation.t('Other')}</Text>
                  </Pressable>
                )}
              </ScrollView>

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
            <Text style={{ flex: 1, color: theme.color.foreground, fontSize: theme.fontSize.md }}>{choice.label || choice.value}</Text>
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
