// The bar over the keyboard while a field is typed in: to the previous or the next text field, and
// Done, which closes the keyboard. Where it stands is its user's: the form's scroll view, or the
// sheet with the fields over a building plan.
import React from 'react';
import { Animated, Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { endTyping } from './keyboard-dismiss.js';
import { useTheme } from './theme-context.jsx';
import { Text } from './typography.jsx';

export const KEYBOARD_TOOLBAR_HEIGHT = 44;

/**
 * @param {object} props
 * @param {object} props.keyboard `useKeyboardAwareScroll`'s
 * @param {object} props.style where it stands
 */
export function KeyboardToolbar({ keyboard, style, ...rest }) {
  const { theme } = useTheme();
  const { hasPrevious, hasNext } = keyboard.state;
  const button = (label, onPress, disabled, rotate) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 8,
        opacity: disabled ? 0.35 : 1,
        backgroundColor: pressed ? theme.color.fillPress : 'transparent',
      })}
    >
      <View style={{ transform: [{ rotate }] }}>
        <ChevronRight size={22} color={theme.color.foreground} strokeWidth={2} />
      </View>
    </Pressable>
  );
  return (
    <Animated.View
      {...rest}
      style={[
        {
          position: 'absolute',
          left: 0,
          right: 0,
          height: KEYBOARD_TOOLBAR_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 8,
          gap: 4,
          backgroundColor: theme.color.section,
          borderTopWidth: 1,
          // The strong border, so the bar reads apart from the keyboard without being loud.
          borderTopColor: theme.color.borderStrong || theme.color.border,
        },
        style,
      ]}
    >
      {button('Previous field', () => keyboard.focusAdjacent(-1), !hasPrevious, '-90deg')}
      {button('Next field', () => keyboard.focusAdjacent(1), !hasNext, '90deg')}
      <View style={{ flex: 1 }} />
      <Pressable
        accessibilityRole="button"
        onPress={endTyping}
        hitSlop={6}
        style={({ pressed }) => ({
          minHeight: 36,
          paddingHorizontal: 12,
          justifyContent: 'center',
          borderRadius: 8,
          backgroundColor: pressed ? theme.color.fillPress : 'transparent',
        })}
      >
        <Text style={{ color: theme.color.primary, fontWeight: '600', fontSize: theme.fontSize.md }}>
          Done
        </Text>
      </Pressable>
    </Animated.View>
  );
}
