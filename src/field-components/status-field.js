import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme-context.jsx';
import { segmentStyle } from '../control-styles.js';
import { Text } from '../typography.jsx';

export function StatusFieldComponent({ field, value, onChange, readOnly }) {
  const { theme } = useTheme();
  const choices = Array.isArray(field?.choices) ? field.choices : [];
  const isDisabled = readOnly || field?.enabled === false;

  const handleSelect = (choiceValue) => {
    if (typeof onChange !== 'function' || isDisabled) return;
    onChange(choiceValue || null);
  };

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {choices.map((choice, index) => {
        const isSelected = value === choice.value;
        return (
          <Pressable
            key={choice.value}
            onPress={() => handleSelect(choice.value)}
            disabled={isDisabled}
            style={({ pressed }) => [
              segmentStyle(theme, { selected: isSelected, disabled: isDisabled, pressed }),
              { marginRight: index < choices.length - 1 ? 8 : 0, marginBottom: 8 },
            ]}
          >
            <Text
              style={{
                color: isSelected ? theme.color.background : theme.color.foreground,
                fontSize: theme.fontSize.md,
                fontWeight: theme.fontWeight.medium,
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
