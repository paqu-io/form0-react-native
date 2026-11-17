import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme-context.jsx';
import { controlMetrics } from '../control-styles.js';
import { Text } from '../typography.jsx';
import { formatCalendarDate } from '../helpers/format-calendar-date.js';

function formatDisplayValue(value, style) {
  if (value == null) return '';
  switch (style) {
    case 'currency':
      return `$${parseFloat(value).toFixed(2)}`;
    case 'date':
      return formatCalendarDate(value);
    case 'numeric':
      return Number(value);
    default:
      return String(value);
  }
}

export function CalculatedFieldComponent({ field, value }) {
  const { theme } = useTheme();
  const { height, paddingX, radius } = controlMetrics(theme);

  return (
    <View
      // A result, not an input: filled, no outline, bold value, marked "Calculated".
      style={{
        minHeight: height,
        paddingHorizontal: paddingX,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        backgroundColor: theme.color.fillPress,
        borderRadius: radius,
      }}
    >
      <Text
        style={{
          color: theme.color.description,
          fontSize: theme.fontSize.md,
          fontStyle: 'italic',
          fontWeight: theme.fontWeight.semibold,
        }}
      >
        ƒ
      </Text>
      <Text
        style={{
          flex: 1,
          color: theme.color.foreground,
          fontSize: theme.fontSize.md,
          fontWeight: theme.fontWeight.semibold,
        }}
      >
        {formatDisplayValue(value, field?.display?.style)}
      </Text>
      <Text
        style={{
          color: theme.color.description,
          fontSize: 11,
          fontWeight: theme.fontWeight.semibold,
          letterSpacing: 0.5,
          textTransform: 'uppercase',
        }}
      >
        Calculated
      </Text>
    </View>
  );
}
