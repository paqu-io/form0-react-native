/**
 * "Show" over the plan: what it draws, as switches on a sheet (the web's Show menu; the mockup of
 * Layout A, 2026-12-25). Its button has a dot while something shown at the start is hidden.
 */
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { Layers } from 'lucide-react-native';
import { planHidesSome, planShowItems, planText } from 'form0-core/building-plan/canvas';
import { BottomSheet, BottomSheetHeader, bottomSheetSurface } from '../bottom-sheet.jsx';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { useBottomInset } from '../use-bottom-inset.js';
import { usePlanLayers } from './plan-layers.jsx';
import { floating } from './plan-over.jsx';

function LayerSwitch({ item, onToggle }) {
  const { theme } = useTheme();
  const { color } = theme;
  const { key, label, hint, on, disabled = false } = item;
  const toggle = () => onToggle(key, !on);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={toggle}
      style={({ pressed }) => ({
        minHeight: 60,
        paddingHorizontal: 16,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        opacity: disabled ? 0.45 : 1,
        backgroundColor: pressed ? color.fillPress || color.section : 'transparent',
      })}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: color.foreground, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>
          {label}
        </Text>
        <Text style={{ color: color.description, fontSize: 14, lineHeight: 19 }}>{hint}</Text>
      </View>
      {/* The whole row is the button. */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no">
        <Switch
          value={on}
          onValueChange={toggle}
          disabled={disabled}
          trackColor={{ true: color.primary, false: color.borderStrong || color.border }}
          // Coloured, iOS's grip loses its shadow.
          thumbColor={Platform.OS === 'android' ? color.background : undefined}
          ios_backgroundColor={color.borderStrong || color.border}
        />
      </View>
    </Pressable>
  );
}

/**
 * @param {{ below: string | null, inEntry: boolean, onWaits?: (() => void) | null }} props
 *   `below`: the name of the floor under the one shown; `inEntry`: a room is open, not a floor;
 *   `onWaits`: it has nothing to choose now, and this says why
 */
export function PlanShow({ below, inEntry, onWaits = null }) {
  const { theme } = useTheme();
  const inset = useBottomInset();
  const { layers, setLayer } = usePlanLayers();
  const [open, setOpen] = useState(false);
  const items = planShowItems({ layers, below, inEntry });
  const someOff = !onWaits && planHidesSome(items);
  const ink = onWaits ? theme.color.borderStrong || theme.color.border : theme.color.foreground;
  const title = planText('plan.show.title');
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={someOff ? `${title} · ${planText('plan.show.someOff')}` : title}
        accessibilityState={{ expanded: open, disabled: Boolean(onWaits) }}
        onPress={onWaits || (() => setOpen(true))}
        hitSlop={4}
        style={({ pressed }) => [
          floating(theme),
          {
            height: 42,
            paddingHorizontal: 13,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 7,
          },
          pressed && !onWaits && { backgroundColor: theme.color.fillPress || theme.color.section },
        ]}
      >
        <Layers size={18} strokeWidth={2} color={ink} />
        <Text style={{ color: ink, fontSize: 15, fontWeight: '600' }}>
          {planText('plan.show.button')}
        </Text>
        {someOff ? (
          <View
            style={{
              position: 'absolute',
              top: -3,
              right: -3,
              width: 11,
              height: 11,
              borderRadius: 6,
              borderWidth: 2,
              borderColor: theme.color.background,
              backgroundColor: theme.color.primary,
            }}
          />
        ) : null}
      </Pressable>
      <BottomSheet visible={open} onRequestClose={close} style={bottomSheetSurface(theme, '72%')}>
        <BottomSheetHeader title={title} onDone={close} />
        <ScrollView contentContainerStyle={{ paddingBottom: 12 + inset }}>
          {items.map((item) => (
            <LayerSwitch key={item.key} item={item} onToggle={setLayer} />
          ))}
        </ScrollView>
      </BottomSheet>
    </>
  );
}
