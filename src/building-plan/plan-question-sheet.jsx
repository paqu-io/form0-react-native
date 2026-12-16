/**
 * A plan question as a sheet over the bottom of the entry's screen (G34, 2026-12-15), in place of
 * the centred dialog when the screen's canvas shows the floor it is about: the canvas above stays
 * as it is and shows what the question names; the rest of the screen waits. Not a Modal, so the
 * canvas still pans and zooms; Android's back button keeps the previous layout, as the dialog's.
 */
import React, { useEffect, useRef } from "react";
import { BackHandler, View } from "react-native";
import { useTheme } from "../theme-context.jsx";
import { Text } from "../typography.jsx";
import { AlertButtons } from "../alert-buttons.jsx";

/**
 * @param {{ alert: object, onClose: (response?: object) => void, onTop?: (y: number) => void }}
 *   props `onTop`: the sheet's top in window coordinates, once laid out
 */
export function PlanQuestionSheet({ alert, onClose, onTop }) {
  const { theme } = useTheme();
  const ref = useRef(null);
  useEffect(() => {
    const subscription = BackHandler.addEventListener?.(
      "hardwareBackPress",
      () => {
        onClose();
        return true;
      },
    );
    return () => subscription?.remove?.();
  }, [onClose]);
  return (
    <View
      ref={ref}
      accessibilityViewIsModal
      accessibilityLabel={alert.title}
      onLayout={() =>
        ref.current?.measureInWindow?.((_x, y) => onTop?.(y))
      }
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: theme.color.background,
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        borderTopWidth: 1,
        borderColor: theme.color.border,
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: 28,
        gap: 12,
        shadowColor: "#14171c",
        shadowOpacity: 0.16,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: -4 },
        elevation: 12,
      }}
    >
      <View style={{ gap: 6 }}>
        <Text
          accessibilityRole="header"
          style={{
            color: theme.color.foreground,
            fontWeight: theme.fontWeight.bold,
            fontSize: theme.fontSize.lg,
          }}
        >
          {alert.title}
        </Text>
        {alert.message ? (
          <Text style={{ color: theme.color.description }}>{alert.message}</Text>
        ) : null}
      </View>
      <AlertButtons
        buttons={alert.buttons}
        onPress={(button) => onClose({ value: button.id })}
      />
    </View>
  );
}
