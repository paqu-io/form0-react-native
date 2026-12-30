/**
 * What stands at the plan's top, in one row: the switch Plan | Front | 3D, and beside it "Show", that
 * the plan is only looked at, or on Front, which has nothing to show or hide, the wall's name
 * between the arrows to the room's others. What can't be pressed says why, as there is no pointer
 * to rest on it.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { planText } from 'form0-core/building-plan/canvas';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { usePlanGLView } from './plan-gl-context.jsx';
import { EDGE_OVER_PLAN, floating, ViewOnly } from './plan-over.jsx';
import { PlanShowButton } from './plan-show.jsx';

const HEIGHT = 42;
const GAP = 8;
const NOTE_MS = 4500;

/** A sentence said for a moment: `[said, say, unsay]`. */
export function usePlanNote() {
  const [note, setNote] = useState(null);
  const timer = useRef(null);
  const unsay = () => {
    clearTimeout(timer.current);
    setNote(null);
  };
  const say = (text) => {
    clearTimeout(timer.current);
    setNote(text);
    timer.current = setTimeout(() => setNote(null), NOTE_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return [note, say, unsay];
}

function ViewButton({ label, hint, on, disabled = false, onPress }) {
  const { theme } = useTheme();
  const { color } = theme;
  const ink = disabled ? color.icon || color.description : on ? color.primary : color.foreground;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: on, disabled }}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({
        height: HEIGHT - 6,
        minWidth: 52,
        paddingHorizontal: 9,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on
          ? color.primarySoft || color.section
          : pressed && !disabled
            ? color.fillPress || color.section
            : 'transparent',
      })}
    >
      <Text style={{ color: ink, fontSize: 15, fontWeight: '600', opacity: disabled ? 0.6 : 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** 3D is there where the app gives it a canvas (`plan-gl-context.jsx`). */
function ViewSwitch({ view, front, view3d, say, unsay }) {
  const { theme } = useTheme();
  const has3d = Boolean(usePlanGLView());
  const { available, shown } = front;
  const why = planText('plan.view.frontUnavailable');
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={planText('plan.view.label')}
      style={[floating(theme), { height: HEIGHT, flexDirection: 'row', padding: 3, gap: 2 }]}
    >
      <ViewButton
        label={planText('plan.view.plan')}
        on={!shown && !view3d.shown}
        onPress={() => {
          unsay();
          view?.showPlan();
        }}
      />
      <ViewButton
        label={planText('plan.view.front')}
        hint={available ? planText('plan.view.frontHint') : why}
        on={shown}
        disabled={!available}
        onPress={() => {
          if (!available) return say(why);
          unsay();
          view?.showFront();
        }}
      />
      {has3d ? (
        <ViewButton
          label={planText('plan.view.threeD')}
          hint={planText(view3d.available ? 'plan.view.threeDHint' : 'plan.view.threeDNoRooms')}
          on={view3d.shown}
          disabled={!view3d.available}
          onPress={() => {
            if (!view3d.available) return say(planText('plan.view.threeDNoRooms'));
            unsay();
            view?.show3d();
          }}
        />
      ) : null}
    </View>
  );
}

function StepButton({ icon: Icon, label, disabled, onPress }) {
  const { theme } = useTheme();
  const { foreground, borderStrong, border, fillPress, section } = theme.color;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 44,
        height: HEIGHT,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? fillPress || section : 'transparent',
      })}
    >
      <Icon size={22} strokeWidth={2} color={disabled ? borderStrong || border : foreground} />
    </Pressable>
  );
}

// The wall line's words, and about how wide a letter of them is.
const LINE_WIDTH = 104;
const LETTER = 6.6;

/**
 * "‹ W1 · 1 of 5 ›": the wall shown, and the arrows around the room. On a narrow phone it takes what
 * the switch leaves, and says the wall alone where its place doesn't fit.
 */
function WallLine({ view, front }) {
  const { theme } = useTheme();
  const { wall, index, total } = front;
  const [room, setRoom] = useState(LINE_WIDTH);
  const place = ` · ${planText('plan.front.position', { index, total })}`;
  const fits = (wall.length + place.length) * LETTER <= room;
  const alone = total < 2;
  return (
    <View
      style={[
        floating(theme),
        { height: HEIGHT, flexShrink: 1, flexDirection: 'row', alignItems: 'center' },
      ]}
    >
      <StepButton
        icon={ChevronLeft}
        label={planText('plan.front.previous')}
        disabled={alone}
        onPress={() => view.stepFront(-1)}
      />
      <View
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${planText('plan.front.label', { wall })}, ${planText(
          'plan.front.position',
          { index, total }
        )}`}
        // As wide for each wall of the room, so that the arrows stay under the finger.
        style={{ width: LINE_WIDTH, flexShrink: 1, alignItems: 'center' }}
        onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
      >
        <Text numberOfLines={1} style={{ color: theme.color.description, fontSize: 15 }}>
          <Text style={{ color: theme.color.foreground, fontSize: 15, fontWeight: '600' }}>
            {wall}
          </Text>
          {fits ? place : null}
        </Text>
      </View>
      <StepButton
        icon={ChevronRight}
        label={planText('plan.front.next')}
        disabled={alone}
        onPress={() => view.stepFront(1)}
      />
    </View>
  );
}

function Note({ text, top, onPress }) {
  const { theme } = useTheme();
  const { foreground, background } = theme.color;
  return (
    <Pressable
      onPress={onPress}
      style={[
        floating(theme),
        {
          position: 'absolute',
          left: 0,
          top,
          maxWidth: '100%',
          paddingHorizontal: 13,
          paddingVertical: 10,
          backgroundColor: foreground,
        },
      ]}
    >
      <Text
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{ color: background, fontSize: 14, lineHeight: 19, fontWeight: '500' }}
      >
        {text}
      </Text>
    </Pressable>
  );
}

/**
 * @param {object} props
 * @param {object | null} props.view the plan's
 * @param {{ available: boolean, shown: boolean, wall: string, index: number, total: number }}
 *   props.front the view's `front`
 * @param {{ available: boolean, shown: boolean }} props.view3d the view's `view3d`
 * @param {{ offers: object, open: boolean, onPress: () => void } | null} props.show its button's
 *   (`PlanShowButton`), null over an entry's fields, where the plan is only looked at
 * @param {boolean} props.saysViewOnly it says so there
 * @param {[string | null, (text: string) => void, () => void]} props.note `usePlanNote`'s
 */
export function PlanTop({ view, front, view3d, show, saysViewOnly, note }) {
  const [said, say, unsay] = note;
  // Another view or another wall: what was said is about the one before. Not an effect, which would
  // run after it is shown, and take back what a tap has just said; nor for 3D only coming to be
  // available, as it does just after a floor opens.
  useLayoutEffect(unsay, [front, view3d.shown]);
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: EDGE_OVER_PLAN,
        left: EDGE_OVER_PLAN,
        right: EDGE_OVER_PLAN,
      }}
    >
      <View
        pointerEvents="box-none"
        style={{
          height: HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: GAP,
        }}
      >
        <ViewSwitch {...{ view, front, view3d, say, unsay }} />
        {show && front.shown ? <WallLine view={view} front={front} /> : null}
        {show && !front.shown ? <PlanShowButton {...show} /> : null}
        {!show && saysViewOnly ? <ViewOnly /> : null}
      </View>
      {said ? <Note text={said} top={HEIGHT + GAP} onPress={unsay} /> : null}
    </View>
  );
}
