// A confirmation before a destructive action (removing an entry, discarding changes), styled as
// on web: an outlined cancel button and a solid confirm button in the error colour, 44pt high,
// theme colours only.
import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useTheme } from './theme-context.jsx';
import { Text } from './typography.jsx';

const BUTTON_HEIGHT = 44;

/**
 * @param {object} props
 * @param {boolean} props.visible
 * @param {string} props.title
 * @param {string} [props.detail] what the action applies to (an entry's title)
 * @param {string} props.message
 * @param {string} [props.cancelLabel]
 * @param {string} props.confirmLabel
 * @param {React.ComponentType<object>} [props.confirmIcon] an icon (icons.js) before the label
 * @param {() => void} props.onCancel also the backdrop and the Android back button
 * @param {() => void} props.onConfirm
 */
export function ConfirmDialog({
  visible,
  title,
  detail = null,
  message,
  cancelLabel = 'Cancel',
  confirmLabel,
  confirmIcon: ConfirmIcon = null,
  onCancel,
  onConfirm,
}) {
  const { theme } = useTheme();
  const button = {
    minHeight: BUTTON_HEIGHT,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
  };
  const label = { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.semibold };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <Pressable
        style={{
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.35)',
          justifyContent: 'center',
          padding: 24,
        }}
        onPress={onCancel}
      >
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{
            backgroundColor: theme.color.background,
            borderRadius: theme.borderRadius.lg ?? 12,
            padding: 20,
            gap: 16,
          }}
        >
          <View style={{ gap: 8 }}>
            <Text
              accessibilityRole="header"
              style={{
                color: theme.color.foreground,
                fontWeight: theme.fontWeight.bold,
                fontSize: theme.fontSize.lg,
              }}
            >
              {title}
            </Text>
            {detail ? (
              <Text
                style={{ color: theme.color.foreground, fontWeight: theme.fontWeight.semibold }}
              >
                {detail}
              </Text>
            ) : null}
            <Text style={{ color: theme.color.description }}>{message}</Text>
          </View>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}
          >
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={({ pressed }) => ({
                ...button,
                borderColor: theme.color.borderStrong || theme.color.inputBorder,
                backgroundColor: pressed ? theme.color.fillPress : theme.color.background,
              })}
            >
              <Text style={{ ...label, color: theme.color.foreground }}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              style={({ pressed }) => ({
                ...button,
                borderColor: theme.color.error,
                backgroundColor: theme.color.error,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              {ConfirmIcon ? (
                <ConfirmIcon size={18} color={theme.color.background} strokeWidth={2} />
              ) : null}
              <Text style={{ ...label, color: theme.color.background }}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
