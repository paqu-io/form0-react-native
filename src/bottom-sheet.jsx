// A sheet that slides up from the bottom of the screen over a dim backdrop.
//
// - The backdrop fades and only the sheet slides (a sliding Modal moved the dim layer too).
// - The sheet is put out of view as it opens, before its first frame, so it never shows where
//   the last opening left it.
// - Closing slides it back down. The Modal stays mounted until that ends, and `onClosed` runs
//   after the Modal is gone (Android's Modal has no onDismiss). An action picked in the sheet,
//   such as focusing a field, should run from `onClosed`: before that, the sheet's window still
//   has the focus, and a field focused then may not get the keyboard.
// - The handle and header drag the sheet (use-sheet-drag.js): up to just below the status bar,
//   back to where it opened, or down to close it. So do the backdrop, and a list on it that is at
//   its top (`SheetScrollView`), downwards.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Modal, Pressable, ScrollView, View } from 'react-native';
import { useTheme } from './theme-context.jsx';
import { TAKES_FINGER } from './sheet-drag.js';
import { Text } from './typography.jsx';
import {
  SheetDragProvider,
  useSheetDrag,
  useSheetDragHandlers,
  useSheetList,
} from './use-sheet-drag.js';

const OPEN_MS = 260;
const CLOSE_MS = 200;
// How far below its resting place the sheet starts, as a share of the window height.
const SLIDE_SHARE = 0.72;

const AnimatedView = Animated.createAnimatedComponent(View);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };

function slideDistance(openShare) {
  return Dimensions.get('window').height * Math.max(SLIDE_SHARE, openShare || 0);
}

/**
 * @param {object} props
 * @param {boolean} props.visible
 * @param {() => void} [props.onRequestClose] backdrop tap and the Android back button
 * @param {() => void} [props.onClosed] after the closing slide, once the Modal is gone
 * @param {object} [props.style] the sheet's own style (background, radius, max height)
 * @param {number} [props.openShare] opens at this share of the screen's height (the image
 *   sheet); without it the sheet fits its content, up to its max height
 * @param {boolean} [props.grows] dragged up, it gets taller
 * @param {boolean} [props.dims] what is behind it is dimmed
 * @param {(height: number) => void} [props.onHeight] how high it stands, once laid out
 * @param {React.ReactNode} props.children
 */
export function BottomSheet({
  visible,
  onRequestClose,
  onClosed,
  style,
  openShare,
  grows = true,
  dims = true,
  onHeight,
  children,
}) {
  const [closing, setClosing] = useState(false);
  const [previousVisible, setPreviousVisible] = useState(visible);
  if (previousVisible !== visible) {
    // Set during render, so the Modal is never committed hidden before the closing slide.
    setPreviousVisible(visible);
    setClosing(!visible);
  }
  const rendered = visible || closing;

  const offset = useRef(new Animated.Value(slideDistance(openShare))).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const drag = useSheetDrag({ visible, grows, onRequestClose });

  useLayoutEffect(() => {
    if (!visible) return undefined;
    offset.setValue(slideDistance(openShare));
    backdrop.setValue(0);
    const easing = Easing.out(Easing.cubic);
    const animations = [
      Animated.timing(offset, {
        toValue: 0,
        duration: OPEN_MS,
        easing,
        useNativeDriver: true,
      }),
      Animated.timing(backdrop, {
        toValue: 1,
        duration: OPEN_MS,
        easing,
        useNativeDriver: true,
      }),
    ];
    animations.forEach((animation) => animation.start());
    return () => animations.forEach((animation) => animation.stop?.());
    // openShare is fixed for a sheet.
  }, [visible, offset, backdrop]);

  useEffect(() => {
    if (!closing) return undefined;
    // Let go by a finger, it goes on at once.
    const curve = drag.letGoLow() ? Easing.out : Easing.in;
    const easing = curve ? curve(Easing.cubic) : undefined;
    const fade = Animated.timing(backdrop, {
      toValue: 0,
      duration: CLOSE_MS,
      easing,
      useNativeDriver: true,
    });
    const slide = Animated.timing(offset, {
      // An expanded sheet is taller than the opening slide.
      toValue: Math.max(slideDistance(openShare), drag.laidOutHeight() + 24),
      duration: CLOSE_MS,
      easing,
      useNativeDriver: true,
    });
    fade.start();
    // Interrupted by a new opening, `closing` is already false; anything else still closes.
    slide.start(() => setClosing(false));
    return () => {
      fade.stop?.();
      slide.stop?.();
    };
    // openShare is fixed for a sheet.
  }, [closing, offset, backdrop]);

  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const wasRendered = useRef(rendered);
  useEffect(() => {
    if (wasRendered.current && !rendered) onClosedRef.current?.();
    wasRendered.current = rendered;
  }, [rendered]);

  const { maxHeight, ...surface } = style || {};
  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      onRequestClose={onRequestClose}
      statusBarTranslucent
    >
      <View
        style={{ flex: 1, justifyContent: 'flex-end' }}
        pointerEvents={closing ? 'none' : 'auto'}
        onLayout={drag.onRootLayout}
      >
        <View {...drag.anyPull} style={FILL}>
          <AnimatedPressable
            accessibilityLabel="Close"
            onPress={onRequestClose}
            style={{
              flex: 1,
              backgroundColor: dims ? 'rgba(0, 0, 0, 0.35)' : 'transparent',
              opacity: backdrop,
            }}
          />
        </View>
        {/* The outer view slides (native driver) and holds the sheet's limits; the inner one is the
            sheet, with the dragged height and way down (JavaScript driver). */}
        <AnimatedView
          {...drag.listPull}
          onLayout={(event) => {
            drag.onSheetLayout(event);
            onHeight?.(event.nativeEvent.layout.height);
          }}
          style={{
            maxHeight: drag.sized ? drag.maxHeight() : maxHeight,
            ...(openShare && !drag.sized ? { height: `${openShare * 100}%` } : null),
            transform: [{ translateY: offset }],
          }}
        >
          <AnimatedView
            {...TAKES_FINGER}
            style={{
              ...surface,
              ...(drag.sized
                ? { height: drag.height }
                : openShare
                  ? { flex: 1 }
                  : { flexShrink: 1 }),
              transform: [{ translateY: drag.pulled }],
            }}
          >
            <SheetDragProvider value={drag.controller}>{children}</SheetDragProvider>
          </AnimatedView>
        </AnimatedView>
      </View>
    </Modal>
  );
}

/**
 * The sheet's surface: theme background, rounded top corners, a hairline border.
 * @param {object} theme
 * @param {string|number} maxHeight
 */
export function bottomSheetSurface(theme, maxHeight) {
  return {
    backgroundColor: theme.color.background,
    borderTopLeftRadius: theme.borderRadius.lg ?? 16,
    borderTopRightRadius: theme.borderRadius.lg ?? 16,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderBottomWidth: 0,
    maxHeight,
    overflow: 'hidden',
  };
}

/** The list on a sheet: dragged down from its top, it pulls the sheet. */
export function SheetScrollView({ children, ...props }) {
  return (
    <ScrollView {...props} {...useSheetList()}>
      {children}
    </ScrollView>
  );
}

/**
 * The grab handle, the title and Done. Dragging anywhere on it moves the sheet.
 * @param {object} props
 * @param {string} props.title
 * @param {() => void} props.onDone
 * @param {number} [props.titleLines] lines the title may wrap to before it is cut
 */
export function BottomSheetHeader({ title, onDone, titleLines = 1 }) {
  const { theme } = useTheme();
  const dragHandlers = useSheetDragHandlers();
  return (
    <View {...dragHandlers}>
      <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 6 }}>
        <View
          style={{ width: 44, height: 4, borderRadius: 999, backgroundColor: theme.color.border }}
        />
      </View>
      <View
        style={{
          paddingHorizontal: 16,
          paddingBottom: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottomWidth: 1,
          borderBottomColor: theme.color.border,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{
            color: theme.color.foreground,
            fontWeight: theme.fontWeight.bold,
            fontSize: theme.fontSize.lg,
            flex: 1,
            marginRight: 12,
          }}
          numberOfLines={titleLines}
        >
          {title}
        </Text>
        <Pressable
          onPress={onDone}
          accessibilityRole="button"
          style={({ pressed }) => ({
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: 999,
            backgroundColor: pressed ? theme.color.cancelHoverBg : theme.color.cancelBg,
          })}
        >
          <Text style={{ color: theme.color.cancelFg, fontWeight: '600' }}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}
