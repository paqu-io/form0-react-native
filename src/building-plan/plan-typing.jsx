/**
 * The panel a length is typed in, over the phone's keyboard, in place of the plan's own panel:
 * what is typed and what it was, the field, Apply, and the two buttons that stand for the web's
 * keys. The value, its status and why it is refused are core's (`lengthField`, `messages`,
 * `status`).
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { AlertTriangle, X } from 'lucide-react-native';
import { planText } from 'form0-core/building-plan/canvas';
import { useTheme } from '../theme-context.jsx';
import { Text, TextInput } from '../typography.jsx';
import { sheetSurface } from './plan-panel.jsx';

const FIELD_HEIGHT = 52;
const LAST_HEIGHT = 48;
/** The panel's height: the same with its buttons and with a refusal. */
export const TYPING_HEIGHT = 8 + 46 + FIELD_HEIGHT + 10 + LAST_HEIGHT + 12;

function TypingButton({ label, onPress, disabled = false, primary = false, style }) {
  const { theme } = useTheme();
  const { color } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height: LAST_HEIGHT,
          paddingHorizontal: 12,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: theme.borderRadius.md,
          borderWidth: 1,
          borderColor: primary ? color.buttonBorder : color.borderStrong || color.border,
          backgroundColor: primary
            ? pressed
              ? color.buttonHoverBg
              : color.buttonBg
            : pressed
              ? color.fillPress || color.cancelHoverBg
              : color.background,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={{
          color: primary ? color.buttonFg : color.foreground,
          fontSize: 15,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Why what is typed can't be applied, or null: not a length, or refused by the plan. */
function reason({ field, messages, status }) {
  if (field.status === 'invalid')
    return status.hintKey ? planText(status.hintKey, status.hintParams || {}) : null;
  if (field.status !== 'refused' || !messages.messages.length) return null;
  const { messages: all, index } = messages;
  const position = { index: index + 1, total: all.length };
  return all.length > 1 ? `${all[index]} (${planText('plan.message.position', position)})` : all[0];
}

/**
 * @param {object} props
 * @param {object} props.view the plan's view
 * @param {object} props.field its `lengthField` report
 * @param {{ messages: string[], index: number }} props.messages its `messages`
 * @param {{ hintKey: string | null, hintParams: object | null }} props.status its `status`
 * @param {number} props.top where it stands in the plan's part of the screen
 * @param {number} props.from where it comes from: that part's bottom
 * @param {number} props.inset the phone's own bar over that part, which its surface goes under
 * @param {() => void} props.onTouched its field was touched: the keyboard is about to come
 * @param {() => boolean} props.lessMotion
 */
export function PlanTyping(props) {
  const { view, field, messages, status, top, from, inset, onTouched, lessMotion } = props;
  const { theme } = useTheme();
  const { color } = theme;
  const input = useRef(null);
  // Laid out at the top and moved down from there: a keyboard never covers its laid-out place.
  // Android pushes the whole window up for a field that one covers, by where it is laid out, on top
  // of the panel's own way up: the panel then came down from the top of the screen (2026-12-27).
  const place = useRef(new Animated.Value(from)).current;
  useEffect(() => {
    if (lessMotion()) {
      place.setValue(top);
      return;
    }
    Animated.timing(place, {
      toValue: top,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [place, top, lessMotion]);

  // Another length in the same field: its value selected, as the first one's when the field opens.
  const opened = useRef(field.key);
  useEffect(() => {
    if (opened.current === field.key) return;
    opened.current = field.key;
    input.current?.setSelection?.(0, field.text.length);
  }, [field.key]);

  const typed = view.typedLength();
  if (!typed) return null;
  const why = reason({ field, messages, status });
  const bad = field.status === 'invalid' || field.status === 'refused';
  const apply = () => view.applyTyped();
  return (
    <Animated.View
      accessibilityViewIsModal
      style={[
        sheetSurface(theme),
        {
          top: 0,
          height: TYPING_HEIGHT + inset,
          paddingTop: 8,
          paddingHorizontal: 16,
          transform: [{ translateY: place }],
        },
      ]}
    >
      <View style={{ height: 46, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={{ color: color.foreground, fontSize: 16, lineHeight: 20, fontWeight: '600' }}
          >
            {typed.title}
          </Text>
          {typed.was ? (
            <Text
              numberOfLines={1}
              style={{ color: color.description, fontSize: 13, lineHeight: 17 }}
            >
              {typed.was}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={planText('plan.sheet.close')}
          onPress={() => view.stepBack()}
          style={{
            width: 44,
            height: 44,
            marginRight: -12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <X size={20} color={color.icon} strokeWidth={2} />
        </Pressable>
      </View>
      <View style={{ height: FIELD_HEIGHT, marginBottom: 10, flexDirection: 'row', gap: 10 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 14,
            borderWidth: 2,
            borderRadius: 10,
            borderColor: bad ? color.error : color.primary,
            backgroundColor: color.background,
          }}
        >
          <TextInput
            ref={input}
            autoFocus
            selectTextOnFocus
            autoCorrect={false}
            blurOnSubmit={false}
            accessibilityLabel={typed.title}
            keyboardType={field.imperial ? 'default' : 'decimal-pad'}
            returnKeyType="done"
            value={field.text}
            onPressIn={onTouched}
            onChangeText={(text) => view.lengthFieldTyped(text)}
            onSubmitEditing={apply}
            style={{
              flex: 1,
              minWidth: 0,
              padding: 0,
              color: color.foreground,
              fontSize: 24,
              fontWeight: '600',
            }}
          />
          {typed.unit ? (
            <Text style={{ color: color.description, fontSize: 16 }}>{typed.unit}</Text>
          ) : null}
        </View>
        <TypingButton
          primary
          label={typed.apply}
          disabled={bad}
          onPress={apply}
          style={{ height: FIELD_HEIGHT, paddingHorizontal: 20, borderRadius: 10 }}
        />
      </View>
      {why ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={{ height: LAST_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 7 }}
        >
          <AlertTriangle size={18} color={color.error} strokeWidth={2} />
          <Text
            numberOfLines={2}
            style={{ flex: 1, color: color.error, fontSize: 14, lineHeight: 18, fontWeight: '500' }}
          >
            {why}
          </Text>
        </View>
      ) : (
        <View style={{ height: LAST_HEIGHT, flexDirection: 'row', gap: 10 }}>
          {typed.swap ? (
            <TypingButton
              label={typed.swap.label}
              disabled={typed.swap.disabled}
              onPress={() => view.swapTyped()}
              style={{ flex: 1 }}
            />
          ) : null}
          {typed.next ? (
            <TypingButton
              label={typed.next}
              onPress={() => view.lengthFieldKey('Tab')}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      )}
    </Animated.View>
  );
}
