// The buttons of a dialog (ALERT, MESSAGEBOX) and of a plan question's sheet (G34): stacked at
// full width, the first the default action in the primary style, the others secondary, in the
// schema's order.
import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from './theme-context.jsx';
import { Text } from './typography.jsx';

/**
 * @param {{ buttons?: Array<{ id: string, label: string }>, onPress: (button: object) => void }}
 *   props
 */
export function AlertButtons({ buttons, onPress }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {(buttons || [{ id: 'OK', label: 'OK' }]).map((button, index) => {
        const primary = index === 0;
        return (
          <Pressable
            key={button.id}
            accessibilityRole="button"
            onPress={() => onPress(button)}
            style={({ pressed }) => ({
              minHeight: theme.control?.height ?? 48,
              paddingHorizontal: 16,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.borderRadius.md,
              borderWidth: 1,
              borderColor: primary
                ? theme.color.buttonBorder
                : theme.color.borderStrong || theme.color.border,
              backgroundColor: primary
                ? pressed
                  ? theme.color.buttonHoverBg
                  : theme.color.buttonBg
                : pressed
                  ? theme.color.fillPress || theme.color.cancelHoverBg
                  : theme.color.background,
            })}
          >
            <Text
              style={{
                color: primary ? theme.color.buttonFg : theme.color.foreground,
                fontWeight: '600',
                fontSize: theme.fontSize.md,
              }}
            >
              {button.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
