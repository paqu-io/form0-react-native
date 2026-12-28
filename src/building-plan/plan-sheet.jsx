/**
 * A sheet over the plan beside the one with the fields: what "Show" offers, the plan's issues. It
 * works as the fields' does (`use-raised-sheet.js`): no taller than that one, slid down by its
 * handle, by its list at its top or by the plan above it, which stays in sight and closes it when
 * tapped.
 */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BottomSheet, SheetScrollView } from '../bottom-sheet.jsx';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { useBottomInset } from '../use-bottom-inset.js';
import { useSheetDragHandlers } from '../use-sheet-drag.js';
import { planSurface, SheetHandle } from './plan-panel.jsx';

function Header({ title, onClose }) {
  const { theme } = useTheme();
  return (
    <View {...useSheetDragHandlers()}>
      <SheetHandle onLower={onClose} />
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={{
          paddingHorizontal: 16,
          paddingBottom: 10,
          color: theme.color.foreground,
          fontSize: 18,
          lineHeight: 24,
          fontWeight: '700',
        }}
      >
        {title}
      </Text>
    </View>
  );
}

/**
 * @param {object} props
 * @param {boolean} props.visible
 * @param {string} props.title
 * @param {{ most: number, overFields: boolean, onHeight: (height: number) => void }} props.place
 *   `most`: the height of the fields' sheet; `overFields`: it lies over an entry's fields, which
 *   are then dimmed; `onHeight`: how high it stands, 0 once it goes
 * @param {() => void} props.onClose
 * @param {() => void} [props.onClosed] once it is gone
 * @param {React.ReactNode} props.children
 */
export function PlanSheet({ visible, title, place, onClose, onClosed, children }) {
  const { theme } = useTheme();
  const inset = useBottomInset();
  const { most, overFields, onHeight } = place;
  const [height, setHeight] = useState(0);
  const stands = visible ? height : 0;
  useEffect(() => onHeight(stands), [stands, onHeight]);
  return (
    <BottomSheet
      visible={visible}
      onRequestClose={onClose}
      onClosed={onClosed}
      onHeight={setHeight}
      grows={false}
      dims={overFields}
      style={{ ...planSurface(theme), maxHeight: most }}
    >
      <Header title={title} onClose={onClose} />
      <SheetScrollView contentContainerStyle={{ paddingBottom: 12 + inset }}>
        {children}
      </SheetScrollView>
    </BottomSheet>
  );
}
