import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme-context.jsx';
import { segmentStyle } from '../control-styles.js';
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
    const mappedChoice = mapChoice(field, choiceValue);
    onChange({
      choice: mappedChoice ? [mappedChoice] : [],
      other: [],
    });
  };

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {choices.map((choice) => {
        const isSelected = selectedChoice === choice.value;
        return (
          <Pressable
            key={choice.value}
            onPress={() => handleSelect(choice.value)}
            disabled={readOnly}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected, disabled: Boolean(readOnly) }}
            // Two or three options share the row and wrap if their labels are long.
            style={({ pressed }) => [
              segmentStyle(theme, { selected: isSelected, disabled: readOnly, pressed }),
              { flexGrow: 1, flexBasis: 0 },
            ]}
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
