// The picker of single and multiple choice dropdowns, as on web (review of 2026-11-18): the
// shared bottom sheet, titled with the field's label, Done in its header, dragged taller by the
// header. A search box when the field is searchable (anywhere in the label, ignoring case and
// accents), the options with radio circles or checkboxes, then "Other", never filtered. Single
// choice closes on pick; multiple choice stays open. The field itself is ChoiceTrigger.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useTheme } from '../theme-context.jsx';
import { inputStyle } from '../control-styles.js';
import { Text, TextInput } from '../typography.jsx';
import {
  BottomSheet,
  BottomSheetHeader,
  SheetScrollView,
  bottomSheetSurface,
} from '../bottom-sheet.jsx';
import { filterOptions } from '../utils/choice-search.js';

export { ChoiceTrigger } from './choice-trigger.jsx';

function Mark({ multiple, on }) {
  const { theme } = useTheme();
  if (multiple) {
    return (
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 5,
          borderWidth: 1.5,
          borderColor: on ? theme.color.primary : theme.color.borderStrong,
          backgroundColor: on ? theme.color.primary : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? <Check size={14} color={theme.color.background} strokeWidth={3} /> : null}
      </View>
    );
  }
  return (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 1.5,
        borderColor: theme.color.borderStrong,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {on ? (
        <View
          style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.color.primary }}
        />
      ) : null}
    </View>
  );
}

/**
 * @param {object} props
 * @param {boolean} props.visible
 * @param {() => void} props.onClose
 * @param {string} props.title the field's label
 * @param {{ value: string, label: string }[]} props.options
 * @param {{ value: string, label: string } | null} [props.otherOption]
 * @param {Set<string>} props.chosen
 * @param {boolean} [props.multiple]
 * @param {boolean} [props.searchable]
 * @param {(value: string) => void} props.onPick single: choose; multiple: toggle
 */
export function ChoicePickerSheet({
  visible,
  onClose,
  title,
  options,
  otherOption = null,
  chosen,
  multiple = false,
  searchable = false,
  onPick,
}) {
  const { theme } = useTheme();
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);
  const matches = searchable ? filterOptions(options, query) : options;

  const row = (option, isOther) => {
    const on = chosen.has(option.value);
    return (
      <Pressable
        key={option.value}
        onPress={() => {
          onPick(option.value);
          if (!multiple) onClose();
        }}
        accessibilityRole={multiple ? 'checkbox' : 'radio'}
        accessibilityState={{ checked: on }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 48,
          paddingHorizontal: 8,
          borderRadius: theme.borderRadius.md,
          backgroundColor: pressed ? theme.color.fillPress : 'transparent',
        })}
      >
        <Mark multiple={multiple} on={on} />
        <Text
          style={{
            flex: 1,
            fontSize: theme.fontSize.md,
            color: isOther ? theme.color.description : theme.color.foreground,
            fontWeight: on ? '600' : '400',
          }}
        >
          {option.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <BottomSheet
      visible={visible}
      onRequestClose={onClose}
      style={bottomSheetSurface(theme, '80%')}
    >
      <BottomSheetHeader title={title} onDone={onClose} titleLines={2} />
      {searchable ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            autoCorrect={false}
            placeholder="Search..."
            placeholderTextColor={theme.color.placeholder}
            accessibilityLabel="Search the options"
            style={inputStyle(theme)}
          />
        </View>
      ) : null}
      <SheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 28 }}
      >
        {matches.length === 0 ? (
          <Text
            style={{ color: theme.color.placeholder, paddingVertical: 12, paddingHorizontal: 8 }}
          >
            No results
          </Text>
        ) : null}
        {matches.map((option) => row(option, false))}
        {otherOption ? (
          <>
            <View
              style={{
                height: 1,
                backgroundColor: theme.color.border,
                marginVertical: 4,
                marginHorizontal: 8,
              }}
            />
            {row(otherOption, true)}
          </>
        ) : null}
      </SheetScrollView>
    </BottomSheet>
  );
}
