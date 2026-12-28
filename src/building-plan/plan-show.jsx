/**
 * "Show" over the plan: what it draws, as switches on a sheet (the web's Show menu; the mockup of
 * Layout A, 2026-12-25). Its button has a dot while something shown at the start is hidden.
 */
import React from 'react';
import { Platform, Pressable, Switch, View } from 'react-native';
import { Layers } from 'lucide-react-native';
import { planHidesSome, planShowItems, planText } from 'form0-core/building-plan/canvas';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { usePlanLayers } from './plan-layers.jsx';
import { floating } from './plan-over.jsx';
import { PlanSheet } from './plan-sheet.jsx';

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
 * Its button. `offers`: what the sheet is told of the plan; `open`: the sheet is up. In 3D the floors
 * below are the one choice: without any it waits.
 */
export function PlanShowButton({ offers, open, onPress }) {
  const { theme } = useTheme();
  const { layers } = usePlanLayers();
  const someOff = planHidesSome(planShowItems({ layers, ...offers }));
  const waits = offers.in3d && (offers.inEntry || !offers.below);
  const title = planText(offers.in3d ? 'plan.show.title3d' : 'plan.show.title');
  const ink = theme.color.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={someOff ? `${title} · ${planText('plan.show.someOff')}` : title}
      accessibilityHint={waits ? planText('plan.show.threeD') : undefined}
      accessibilityState={{ expanded: open, disabled: waits }}
      disabled={waits}
      onPress={onPress}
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
        pressed && { backgroundColor: theme.color.fillPress || theme.color.section },
      ]}
    >
      <Layers size={18} strokeWidth={2} color={ink} opacity={waits ? 0.4 : 1} />
      <Text style={{ color: ink, fontSize: 15, fontWeight: '600', opacity: waits ? 0.4 : 1 }}>
        {planText('plan.show.button')}
      </Text>
      {someOff && !waits ? (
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
  );
}

/**
 * @param {object} props
 * @param {{ below: string | null, inEntry: boolean, in3d: boolean }} props.offers `below`: the name
 *   of the floor under the one shown; `inEntry`: a room is open, not a floor; `in3d`: 3D is shown
 * @param {boolean} props.visible
 * @param {object} props.place `PlanSheet`'s
 * @param {() => void} props.onClose
 */
export function PlanShowSheet({ offers, visible, place, onClose }) {
  const { layers, setLayer } = usePlanLayers();
  return (
    <PlanSheet
      visible={visible}
      title={planText(offers.in3d ? 'plan.show.title3d' : 'plan.show.title')}
      place={place}
      onClose={onClose}
    >
      {planShowItems({ layers, ...offers }).map((item) => (
        <LayerSwitch key={item.key} item={item} onToggle={setLayer} />
      ))}
    </PlanSheet>
  );
}
