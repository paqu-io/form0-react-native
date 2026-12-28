/**
 * The plan on the form's page (2026-12-26): a picture of a floor that the page scrolls over like
 * any field, and the building's floors to choose from. A tap on it opens the floor shown on the
 * whole screen, where it is edited.
 */
import React, { useEffect, useState } from 'react';
import { PixelRatio, Pressable, View } from 'react-native';
import { Maximize2, Pencil, Plus } from 'lucide-react-native';
import { planText } from 'form0-core/building-plan/canvas';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { PlanDrawing } from './plan-drawing.jsx';
import { issueCount } from './plan-issue-list.jsx';
import { useShownLayers } from './plan-layers.jsx';
import { usePlanIssues } from './use-plan-issues.js';
import { usePlanView } from './use-plan-view.js';

const STILL_HEIGHT = 262;
const NO_SCOPE = {};

function FloorChip({ label, on = false, disabled = false, icon: Icon = null, onPress }) {
  const { theme } = useTheme();
  const { color } = theme;
  const ink = on ? color.buttonFg : color.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderRadius: theme.borderRadius.md,
        borderWidth: 1,
        borderColor: on ? color.buttonBg : color.border,
        backgroundColor: on
          ? color.buttonBg
          : pressed
            ? color.fillPress || color.section
            : color.background,
        opacity: disabled ? 0.45 : 1,
      })}
    >
      {Icon ? <Icon size={16} color={ink} strokeWidth={2} /> : null}
      <Text style={{ color: ink, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

/**
 * @param {object} props
 * @param {object} props.meta the plan's metadata
 * @param {{ values: object, repeatable: object }} props.record the form's
 * @param {boolean} props.readOnly
 * @param {() => void} props.onAddFloor
 * @param {(rowId: string) => void} props.onOpenFloor opens the entry of the floor with this row id
 * @param {{ current: string | null }} props.lastFloor the row of the floor shown or opened last, to
 *   come back to
 */
export function PlanStill({ meta, record, readOnly, onAddFloor, onOpenFloor, lastFloor }) {
  const { theme } = useTheme();
  const { color } = theme;
  const plan = usePlanView({ meta, record, scope: NO_SCOPE, readOnly: true });
  const { view, panel, floors } = plan;
  useShownLayers(view);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const last = floors.floors.find((floor) => floor.rowId === lastFloor.current);
    if (last) view?.showFloor(last.id);
  }, [view]);
  useEffect(() => {
    if (view && width > 0) view.setSize(width, STILL_HEIGHT, PixelRatio.get());
  }, [view, width]);
  const shown = floors.floors.find((floor) => floor.active) || null;
  const items = usePlanIssues({
    plan,
    scopePath: shown && [
      { key: meta.repeatablesByNodeKey.floors.preferredKey, id: shown.rowId },
    ],
    readRepeatable: () => record.repeatable,
    revision: record.repeatable,
  });
  const OpenIcon = readOnly ? Maximize2 : Pencil;
  const open = () => shown && onOpenFloor(shown.rowId);
  // Another floor is shown whole.
  const show = (floor) => {
    lastFloor.current = floor.rowId;
    view.showFloor(floor.id);
    view.fit();
  };
  return (
    <View style={{ marginBottom: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {floors.floors.map((floor) => (
          <FloorChip
            key={floor.id}
            label={floor.label}
            on={floor.active}
            onPress={() => show(floor)}
          />
        ))}
        <FloorChip
          icon={Plus}
          label={planText('plan.floor.add')}
          disabled={readOnly}
          onPress={onAddFloor}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          shown
            ? planText('plan.still.open', { floor: shown.label })
            : planText('plan.floor.none')
        }
        disabled={!shown}
        onPress={open}
        onLayout={({ nativeEvent }) => setWidth(Math.max(0, nativeEvent.layout.width - 2))}
        style={{
          height: STILL_HEIGHT + 2,
          borderWidth: 1,
          borderColor: color.border,
          borderRadius: theme.borderRadius.md,
          backgroundColor: color.section,
          overflow: 'hidden',
          justifyContent: 'center',
        }}
      >
        {shown && view && width > 0 ? (
          <PlanDrawing view={view} width={width} height={STILL_HEIGHT} />
        ) : (
          <Text style={{ textAlign: 'center', color: color.description }}>
            {shown ? '' : planText('plan.floor.none')}
          </Text>
        )}
        {shown ? (
          // Says that a tap opens it; the picture is the button.
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: 10,
              bottom: 10,
              width: 40,
              height: 40,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 20,
              backgroundColor: color.buttonBg,
            }}
          >
            <OpenIcon size={18} color={color.buttonFg} strokeWidth={2} />
          </View>
        ) : null}
      </Pressable>
      {shown ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Text style={{ color: color.foreground, fontSize: 15, fontWeight: '600' }}>
            {shown.label}
            {items.length ? (
              <Text style={{ color: color.error }}>{`  ·  ${issueCount(items.length)}`}</Text>
            ) : null}
          </Text>
          <Text style={{ flexShrink: 1, color: color.description, fontSize: 15 }}>
            {(panel?.facts || []).join(' · ')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
