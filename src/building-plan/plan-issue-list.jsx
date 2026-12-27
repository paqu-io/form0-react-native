/**
 * A plan's issues on a phone (the web's "n issues" and its list): a red button over the plan while
 * there are any, and a sheet that lists them. A tap on one shows its element on the plan; the arrow
 * beside it opens its entry, at its field.
 */
import React, { useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { AlertCircle, ChevronRight } from 'lucide-react-native';
import { planText } from 'form0-core/building-plan/canvas';
import { BottomSheet, BottomSheetHeader, bottomSheetSurface } from '../bottom-sheet.jsx';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';
import { useBottomInset } from '../use-bottom-inset.js';
import { floating } from './plan-over.jsx';

export const issueCount = (count) =>
  planText(count === 1 ? 'plan.issues.one' : 'plan.issues.other', { count });

/** The count in red; pressed, the list. */
export function PlanIssueCount({ count, onPress }) {
  const { theme } = useTheme();
  const { error } = theme.color;
  if (!count) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={issueCount(count)}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        floating(theme),
        {
          height: 42,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 7,
          borderWidth: 1,
          borderColor: error,
        },
        pressed && { backgroundColor: theme.color.fillPress || theme.color.section },
      ]}
    >
      <AlertCircle size={18} strokeWidth={2.25} color={error} />
      <Text style={{ color: error, fontSize: 15, fontWeight: '600' }}>{issueCount(count)}</Text>
    </Pressable>
  );
}

function IssueRow({ item, onShow, onOpen }) {
  const { theme } = useTheme();
  const { color } = theme;
  const press = (pressed) => ({
    backgroundColor: pressed ? color.fillPress || color.section : 'transparent',
  });
  return (
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: color.border }}>
      <Pressable
        accessibilityRole="button"
        onPress={onShow}
        style={({ pressed }) => ({
          flex: 1,
          paddingLeft: 16,
          paddingRight: 8,
          paddingVertical: 12,
          gap: 2,
          ...press(pressed),
        })}
      >
        <Text style={{ color: color.foreground, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>
          {item.title}
        </Text>
        <Text style={{ color: color.error, fontSize: 14, lineHeight: 19 }}>{item.detail}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={planText('plan.issues.openRow', { name: item.title })}
        onPress={onOpen}
        style={({ pressed }) => ({
          width: 56,
          alignItems: 'center',
          justifyContent: 'center',
          ...press(pressed),
        })}
      >
        <ChevronRight size={20} strokeWidth={2} color={color.icon} />
      </Pressable>
    </View>
  );
}

/**
 * @param {object} props
 * @param {object[]} props.items `use-plan-issues.js`'s
 * @param {boolean} props.visible
 * @param {() => void} props.onClose
 * @param {(item: object) => void} props.onShow its element on the plan, once the sheet is gone
 * @param {(item: object) => void} props.onOpen its entry, once the sheet is gone
 */
export function PlanIssueSheet({ items, visible, onClose, onShow, onOpen }) {
  const { theme } = useTheme();
  const inset = useBottomInset();
  const chosen = useRef(null);
  const choose = (then) => {
    chosen.current = then;
    onClose();
  };
  return (
    <BottomSheet
      visible={visible}
      onRequestClose={onClose}
      onClosed={() => {
        const then = chosen.current;
        chosen.current = null;
        then?.();
      }}
      style={bottomSheetSurface(theme, '72%')}
    >
      <BottomSheetHeader title={issueCount(items.length)} onDone={onClose} />
      <ScrollView contentContainerStyle={{ paddingBottom: 12 + inset }}>
        {items.map((item) => (
          <IssueRow
            key={item.key}
            item={item}
            onShow={() => choose(() => onShow(item))}
            onOpen={() => choose(() => onOpen(item))}
          />
        ))}
      </ScrollView>
    </BottomSheet>
  );
}
