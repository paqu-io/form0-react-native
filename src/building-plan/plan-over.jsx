/**
 * What lies over the plan, above its panel: undo, redo, its issues, fit, and why an edit was
 * refused.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { AlertCircle, Lock, Maximize2, Redo2, Undo2, X } from 'lucide-react-native';
import { planText } from 'form0-core/building-plan/canvas';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { mixColors } from './plan-theme.js';

const EDGE = 12;

export const EDGE_OVER_PLAN = EDGE;

/** A button's surface over the plan. */
export const floating = (theme) => ({
  borderRadius: 10,
  backgroundColor: theme.color.background,
  shadowColor: '#14171c',
  shadowOpacity: 0.18,
  shadowRadius: 3,
  shadowOffset: { width: 0, height: 1 },
  elevation: 3,
});

function OverButton({ icon: Icon, label, onPress, disabled = false }) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        floating(theme),
        { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
        pressed && { backgroundColor: theme.color.fillPress || theme.color.section },
      ]}
    >
      <Icon
        size={20}
        strokeWidth={2}
        color={disabled ? theme.color.borderStrong || theme.color.border : theme.color.foreground}
      />
    </Pressable>
  );
}

/**
 * The sentences of an edit core refused, one at a time, in the web's red; pressed, the next one.
 * @param {{ messages: string[], index: number, view: object }} props the view's `messages`
 */
export function Refusal({ messages, index, view }) {
  const { theme } = useTheme();
  const { error, background } = theme.color;
  const several = messages.length > 1;
  if (!messages.length) return null;
  return (
    <View
      style={[
        floating(theme),
        {
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: 12,
          borderWidth: 1,
          borderColor: error,
          backgroundColor: mixColors(error, 9, background),
        },
      ]}
    >
      <AlertCircle size={18} color={error} strokeWidth={2.25} />
      <Pressable
        accessibilityRole={several ? 'button' : 'alert'}
        accessibilityHint={several ? planText('plan.message.next') : undefined}
        accessibilityLiveRegion="assertive"
        disabled={!several}
        onPress={() => view.showMessage((index + 1) % messages.length)}
        style={{ flex: 1, paddingVertical: 10, paddingLeft: 9 }}
      >
        <Text style={{ color: error, fontSize: 14, lineHeight: 19, fontWeight: '600' }}>
          {messages[index]}
        </Text>
        {several ? (
          <Text style={{ color: error, fontSize: 13, lineHeight: 18 }}>
            {planText('plan.message.position', { index: index + 1, total: messages.length })}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={planText('plan.message.dismiss')}
        onPress={() => view.dismissMessages()}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <X size={18} color={error} strokeWidth={2.25} />
      </Pressable>
    </View>
  );
}

/**
 * @param {object} props
 * @param {object} props.view
 * @param {{ messages: string[], index: number } | null} props.messages
 * @param {{ canUndo: boolean, canRedo: boolean, undo: () => void, redo: () => void } | null}
 *   props.history null where nothing is edited
 * @param {React.ReactNode} props.issues the plan's issues, between Redo and Fit
 * @param {boolean} props.onFront a wall's front or 3D is shown, not the plan
 * @param {number} props.bottom how far from the bottom they stand
 */
export function PlanOver({ view, messages, history, issues, onFront, bottom }) {
  const fit = planText(onFront ? 'plan.zoom.fitFront' : 'plan.zoom.fit');
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: EDGE, right: EDGE, bottom: bottom + EDGE, gap: 10 }}
    >
      {messages ? <Refusal {...messages} view={view} /> : null}
      <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 8 }}>
        {history ? (
          <>
            <OverButton
              icon={Undo2}
              label={planText('plan.history.undo')}
              disabled={!history.canUndo}
              onPress={history.undo}
            />
            <OverButton
              icon={Redo2}
              label={planText('plan.history.redo')}
              disabled={!history.canRedo}
              onPress={history.redo}
            />
          </>
        ) : null}
        <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center' }}>
          {issues}
        </View>
        <OverButton icon={Maximize2} label={fit} onPress={() => view.fit()} />
      </View>
    </View>
  );
}

/**
 * Why an edit was refused, while an entry's fields are up: at the foot of the plan's strip above
 * them, or over their top while the keyboard has them take the strip's place.
 */
export function RefusalOverFields({ view, messages, strip, typing }) {
  return (
    <View
      pointerEvents="box-none"
      style={[
        { position: 'absolute', left: EDGE, right: EDGE },
        typing ? { top: 8 } : { top: 0, height: strip - 8, justifyContent: 'flex-end' },
      ]}
    >
      <Refusal {...messages} view={view} />
    </View>
  );
}

/**
 * Says that the plan above an entry's fields is to look at.
 * @param {{ inLine?: boolean }} props `inLine`: beside a text on a panel, not over the plan
 */
export function ViewOnly({ inLine = false }) {
  const { theme } = useTheme();
  const box = {
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 7,
    backgroundColor: theme.color.background,
  };
  return (
    <View
      pointerEvents="none"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        ...(inLine ? { paddingLeft: 9 } : box),
      }}
    >
      <Lock size={13} color={theme.color.icon} strokeWidth={2} />
      <Text style={{ color: theme.color.description, fontSize: 13, fontWeight: '600' }}>
        {planText('plan.viewOnly')}
      </Text>
    </View>
  );
}
