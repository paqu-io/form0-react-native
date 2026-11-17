import React, { useState } from 'react';
import { useTheme } from './theme-context.jsx';
import { TextInput } from './typography.jsx';
import { inputStyle } from './control-styles.js';

/**
 * The text input every text-like field uses: shared size, focus border, invalid and disabled
 * looks. `onFocus` and `onBlur` from the caller still run.
 */
export const ControlTextInput = React.forwardRef(function ControlTextInput(
  { disabled = false, invalid = false, style, onFocus, onBlur, ...props },
  ref
) {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
      editable={!disabled}
      placeholderTextColor={theme.color.placeholder}
      {...props}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[inputStyle(theme, { disabled, focused, invalid }), style]}
    />
  );
});
