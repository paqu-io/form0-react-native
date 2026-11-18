// The field of single and multiple choice dropdowns, like the form's inputs (review of
// 2026-11-18). It shows the chosen label; multiple choice shows as many labels as fit, then
// "+n". An × clears the choice; the field and its chevron open the picker (ChoicePickerSheet).
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, X } from 'lucide-react-native';
import { useTheme } from '../theme-context.jsx';
import { inputStyle } from '../control-styles.js';
import { Text } from '../typography.jsx';

// The "+n" pill and the gap before it.
const MORE_WIDTH = 44;
const HIT_SLOP = { top: 10, bottom: 10, left: 8, right: 8 };

/**
 * How many chosen labels fit before "+n". Hidden copies of the label prefixes report their
 * widths; until the field has been laid out (and in tests, which have no layout) all are shown.
 */
function useFittingCount(labels, multiple, fontSize) {
  const [area, setArea] = useState(0);
  const [widths, setWidths] = useState([]);
  const key = labels.join('\n');
  useEffect(() => setWidths([]), [key]);
  const measuring = multiple && area > 0 && labels.length > 1;
  let count = labels.length;
  if (measuring && widths.filter((width) => width > 0).length === labels.length) {
    count = 1;
    for (let i = 2; i <= labels.length; i += 1) {
      const room = area - (i < labels.length ? MORE_WIDTH : 0);
      if (widths[i - 1] > room) break;
      count = i;
    }
  }
  const measurers = measuring ? (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      // Wide enough that no copy wraps; each one is as wide as its text. The field clips it.
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 4000,
        opacity: 0,
        alignItems: 'flex-start',
      }}
    >
      {labels.map((_, index) => (
        <Text
          key={`${key}:${index}`}
          style={{ fontSize }}
          onLayout={(event) => {
            const { width } = event.nativeEvent.layout;
            setWidths((current) => {
              const next = current.slice();
              next[index] = width;
              return next;
            });
          }}
        >
          {labels.slice(0, index + 1).join(', ')}
        </Text>
      ))}
    </View>
  ) : null;
  return { count, measurers, onAreaLayout: (event) => setArea(event.nativeEvent.layout.width) };
}

/**
 * @param {object} props
 * @param {string[]} props.labels the chosen labels, in option order ("Other" last)
 * @param {string} props.placeholder
 * @param {boolean} [props.multiple]
 * @param {boolean} [props.readOnly]
 * @param {() => void} props.onOpen
 * @param {() => void} props.onClear
 */
export function ChoiceTrigger({
  labels,
  placeholder,
  multiple = false,
  readOnly = false,
  onOpen,
  onClear,
}) {
  const { theme } = useTheme();
  const { count, measurers, onAreaLayout } = useFittingCount(labels, multiple, theme.fontSize.md);
  const shown = labels.slice(0, Math.max(count, 1));
  const more = labels.length - shown.length;
  const hasValue = labels.length > 0;
  return (
    <View
      style={[
        inputStyle(theme, { disabled: readOnly }),
        { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 0, overflow: 'hidden' },
      ]}
    >
      <Pressable
        onPress={onOpen}
        disabled={readOnly}
        accessibilityRole="button"
        accessibilityState={{ disabled: readOnly }}
        style={({ pressed }) => ({
          flex: 1,
          alignSelf: 'stretch',
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: 14,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View
          onLayout={onAreaLayout}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Text
            numberOfLines={1}
            style={{
              flexShrink: 1,
              fontSize: theme.fontSize.md,
              color: hasValue
                ? readOnly
                  ? theme.color.inputDisabledFg
                  : theme.color.foreground
                : theme.color.placeholder,
            }}
          >
            {hasValue ? shown.join(', ') : placeholder}
          </Text>
          {more > 0 ? (
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: 999,
                backgroundColor: theme.color.fillPress,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: theme.color.foreground }}>
                +{more}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      {measurers}
      {hasValue && !readOnly ? (
        <Pressable
          onPress={onClear}
          hitSlop={HIT_SLOP}
          accessibilityRole="button"
          accessibilityLabel="Clear"
          style={({ pressed }) => ({
            width: 32,
            height: 32,
            borderRadius: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? theme.color.fillPress : 'transparent',
          })}
        >
          <X size={18} color={theme.color.icon} strokeWidth={2} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onOpen}
        disabled={readOnly}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={{ alignSelf: 'stretch', justifyContent: 'center', paddingLeft: 4, paddingRight: 12 }}
      >
        <ChevronDown size={18} color={theme.color.icon} strokeWidth={2} />
      </Pressable>
    </View>
  );
}
