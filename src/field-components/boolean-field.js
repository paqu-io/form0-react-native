import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme-context.jsx';
import { endTyping } from '../keyboard-dismiss.js';
import { joinedSegmentStyle, joinedSegmentsStyle } from '../control-styles.js';
import { Text } from '../typography.jsx';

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

export function BooleanFieldComponent({ field, value, onChange, readOnly }) {
  const { theme } = useTheme();
  const choices = Array.isArray(field?.choices) ? field.choices : [];
  const selectedChoice = value?.choice?.[0]?.value ?? '';

  const handleSelect = (choiceValue) => {
    if (typeof onChange !== 'function' || readOnly) return;
    // Choosing ends typing in another field, as on web (its keyboard would stay up).
    endTyping();
    const mappedChoice = mapChoice(field, choiceValue);
    onChange({
      choice: mappedChoice ? [mappedChoice] : [],
      other: [],
    });
  };

  return (
    <View style={joinedSegmentsStyle(theme, { disabled: readOnly })}>
      {choices.map((choice, index) => {
        const isSelected = selectedChoice === choice.value;
        return (
          <Pressable
            key={choice.value}
            onPress={() => handleSelect(choice.value)}
            disabled={readOnly}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected, disabled: Boolean(readOnly) }}
            // Two or three options share the row; long labels wrap inside their option.
            style={({ pressed }) =>
              joinedSegmentStyle(theme, { selected: isSelected, pressed, first: index === 0 })
            }
          >
            <Text
              style={{
                color: isSelected ? theme.color.background : theme.color.foreground,
                fontSize: theme.fontSize.md,
                fontWeight: theme.fontWeight.medium,
                textAlign: 'center',
              }}
            >
              {choice.label || choice.value}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
