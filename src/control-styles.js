// Shared look of form controls, so every input, picker and yes/no has one height and one set
// of states. Sizes come from `theme.control`; colours from the theme's input tokens.

export function controlMetrics(theme) {
  return {
    height: theme.control?.height ?? 48,
    paddingX: theme.control?.paddingX ?? 14,
    radius: theme.borderRadius?.md ?? 8,
  };
}

/**
 * Style of a text input or a pressable that looks like one.
 * @param {object} theme
 * @param {{disabled?: boolean, focused?: boolean, invalid?: boolean, multiline?: boolean}} [state]
 */
export function inputStyle(theme, { disabled = false, focused = false, invalid = false } = {}) {
  const { height, paddingX, radius } = controlMetrics(theme);
  const color = theme.color;
  // A focused control gets a 2px border; the padding gives back that pixel so nothing shifts.
  const borderWidth = focused ? 2 : 1;
  return {
    minHeight: height,
    paddingHorizontal: paddingX - (borderWidth - 1),
    paddingVertical: 0,
    borderWidth,
    borderRadius: radius,
    borderColor: focused
      ? invalid
        ? color.error
        : color.inputFocusBorder
      : invalid
        ? color.error
        : disabled
          ? color.border
          : color.inputBorder,
    backgroundColor: disabled ? color.inputDisabledBg : color.inputBg,
    color: disabled ? color.inputDisabledFg : color.foreground,
    fontSize: theme.fontSize?.md ?? 16,
  };
}

/** Style of one option in a yes/no or status row. */
export function segmentStyle(theme, { selected = false, disabled = false, pressed = false } = {}) {
  const { height, paddingX, radius } = controlMetrics(theme);
  const color = theme.color;
  return {
    minHeight: height,
    minWidth: 64,
    paddingHorizontal: paddingX,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius,
    borderWidth: 1,
    borderColor: selected ? color.foreground : color.inputBorder,
    backgroundColor: selected ? color.foreground : pressed ? color.fillPress : color.inputBg,
    opacity: disabled ? 0.6 : 1,
  };
}
