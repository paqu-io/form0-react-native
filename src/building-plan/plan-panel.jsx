/**
 * The panel under the plan (Layout A, 2026-12-26): what is open or selected with its measures, and
 * what can be done to it; with nothing selected, the drawing tools. What it says and offers is
 * core's `panel` report. It keeps its height, whatever it shows.
 */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { X } from 'lucide-react-native';
import { planText } from 'form0-core/building-plan/canvas';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { ACTION_ICONS } from './plan-icons.jsx';

const GRAB_HEIGHT = 18;
const LINE_HEIGHT = 46;
const CELLS_HEIGHT = 62;
const BOTTOM = 8;

/** The panel's height without the phone's own bar under it. */
export const PANEL_HEIGHT = GRAB_HEIGHT + LINE_HEIGHT + CELLS_HEIGHT + BOTTOM;

/** A surface that comes up over the plan from the bottom of the screen. */
export const planSurface = (theme) => ({
  backgroundColor: theme.color.background,
  borderTopLeftRadius: 18,
  borderTopRightRadius: 18,
  borderTopWidth: 1,
  borderColor: theme.color.border,
  shadowColor: '#14171c',
  shadowOpacity: 0.12,
  shadowRadius: 9,
  shadowOffset: { width: 0, height: -4 },
  elevation: 8,
});

/** The panel's, the fields' and the typing panel's, where they stand. */
export const sheetSurface = (theme) => ({
  position: 'absolute',
  left: 0,
  right: 0,
  ...planSurface(theme),
});

// The handle over the fields: as tall as a finger needs.
const HANDLE_HEIGHT = 32;

function Grip() {
  const { theme } = useTheme();
  const { borderStrong, border } = theme.color;
  return (
    <View
      style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: borderStrong || border }}
    />
  );
}

/** The bar at the panel's top: pressed, it raises the sheet, as a drag does. */
function GrabBar({ label, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={{ top: 14, bottom: 6 }}
      style={{ height: GRAB_HEIGHT, alignItems: 'center', justifyContent: 'center' }}
    >
      <Grip />
    </Pressable>
  );
}

/** A sheet's own handle: slid down, it lowers the sheet; a touch alone does nothing. */
export function SheetHandle({ pull, onLower }) {
  return (
    <View
      {...pull}
      accessible
      accessibilityRole="button"
      accessibilityLabel={planText('plan.sheet.lower')}
      // A screen reader has no finger to slide it with.
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={onLower}
      onAccessibilityTap={onLower}
      hitSlop={{ top: 14, bottom: 6 }}
      style={{ height: HANDLE_HEIGHT, alignItems: 'center', justifyContent: 'center' }}
    >
      <Grip />
    </View>
  );
}

function ActionCell({ action, onPress, onWaits }) {
  const { theme } = useTheme();
  const { id, label, on, disabled } = action;
  const Icon = ACTION_ICONS[id];
  const color = disabled
    ? theme.color.borderStrong || theme.color.border
    : on
      ? theme.color.primary
      : theme.color.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: on }}
      disabled={disabled && !onWaits}
      onPress={() => (disabled ? onWaits() : onPress(id))}
      style={({ pressed }) => ({
        flexGrow: 1,
        minWidth: 58,
        paddingHorizontal: 4,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        borderRadius: 10,
        backgroundColor: on
          ? theme.color.primarySoft || theme.color.section
          : pressed && !disabled
            ? theme.color.fillPress || theme.color.section
            : 'transparent',
      })}
    >
      {Icon ? <Icon size={22} color={color} strokeWidth={1.75} /> : null}
      <Text numberOfLines={1} style={{ color, fontSize: 12, fontWeight: on ? '600' : '500' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * @param {object} props
 * @param {{ title: string, facts: string[], hint: string | null, actions: object[],
 *   closes: boolean } | null} props.panel
 * @param {(id: string) => void} props.onAction
 * @param {(() => void) | null} [props.onWaits] says why the disabled ones wait
 * @param {() => void} props.onClose
 * @param {() => void} props.onRaise
 * @param {object} props.pull the pan handlers that pull the sheet up
 * @param {number} props.inset the phone's own bar under it
 */
export function PlanPanel({ panel, onAction, onWaits = null, onClose, onRaise, pull, inset }) {
  const { theme } = useTheme();
  const { title = '', facts = [], hint = null, actions = [], closes = false } = panel || {};
  const said = [...facts, hint].filter(Boolean).join(' · ');
  return (
    <View
      {...pull}
      style={[
        sheetSurface(theme),
        { bottom: 0, height: PANEL_HEIGHT + inset, paddingBottom: inset },
      ]}
    >
      <GrabBar label={planText('plan.sheet.raise')} onPress={onRaise} />
      <View
        style={{ height: LINE_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingLeft: 16 }}
      >
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Text
            numberOfLines={1}
            style={{
              color: theme.color.foreground,
              fontSize: 16,
              lineHeight: 20,
              fontWeight: '600',
            }}
          >
            {title}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: theme.color.description, fontSize: 13, lineHeight: 17 }}
          >
            {said}
          </Text>
        </View>
        {closes ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={planText('plan.sheet.close')}
            onPress={onClose}
            style={{ width: 52, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={20} color={theme.color.icon} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        // From the start again when it offers something else.
        key={actions.map(({ id }) => id).join(' ')}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ height: CELLS_HEIGHT, flexGrow: 0 }}
        contentContainerStyle={{ flexGrow: 1, gap: 2, paddingHorizontal: 8 }}
      >
        {actions.map((action) => (
          <ActionCell key={action.id} action={action} onPress={onAction} onWaits={onWaits} />
        ))}
      </ScrollView>
    </View>
  );
}
