// A sheet that slides up from the bottom of the screen over a dim backdrop.
//
// - The backdrop fades and only the sheet slides (a sliding Modal moved the dim layer too).
// - The sheet is put out of view as it opens, before its first frame, so it never shows where
//   the last opening left it.
// - Closing slides it back down. The Modal stays mounted until that ends, and `onClosed` runs
//   after the Modal is gone (Android's Modal has no onDismiss). An action picked in the sheet,
//   such as focusing a field, should run from `onClosed`: before that, the sheet's window still
//   has the focus, and a field focused then may not get the keyboard.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Modal, Pressable, View } from 'react-native';
import { useTheme } from './theme-context.jsx';
import { Text } from './typography.jsx';

const OPEN_MS = 260;
const CLOSE_MS = 200;
// How far below its resting place the sheet starts, as a share of the window height.
const SLIDE_SHARE = 0.72;

const AnimatedView = Animated.createAnimatedComponent(View);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };

function slideDistance() {
  return Dimensions.get('window').height * SLIDE_SHARE;
}

/**
 * @param {object} props
 * @param {boolean} props.visible
 * @param {() => void} [props.onRequestClose] backdrop tap and the Android back button
 * @param {() => void} [props.onClosed] after the closing slide, once the Modal is gone
 * @param {object} [props.style] the sheet's own style (background, radius, max height)
 * @param {React.ReactNode} props.children
 */
export function BottomSheet({ visible, onRequestClose, onClosed, style, children }) {
  const [closing, setClosing] = useState(false);
  const [previousVisible, setPreviousVisible] = useState(visible);
  if (previousVisible !== visible) {
    // Set during render, so the Modal is never committed hidden before the closing slide.
    setPreviousVisible(visible);
    setClosing(!visible);
  }
  const rendered = visible || closing;

  const offset = useRef(new Animated.Value(slideDistance())).current;
  const backdrop = useRef(new Animated.Value(0)).current;

  useLayoutEffect(() => {
    if (!visible) return undefined;
    offset.setValue(slideDistance());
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
  }, [visible, offset, backdrop]);

  useEffect(() => {
    if (!closing) return undefined;
    const easing = Easing.in ? Easing.in(Easing.cubic) : undefined;
    const fade = Animated.timing(backdrop, {
      toValue: 0,
      duration: CLOSE_MS,
      easing,
      useNativeDriver: true,
    });
    const slide = Animated.timing(offset, {
      toValue: slideDistance(),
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
  }, [closing, offset, backdrop]);

  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const wasRendered = useRef(rendered);
  useEffect(() => {
    if (wasRendered.current && !rendered) onClosedRef.current?.();
    wasRendered.current = rendered;
  }, [rendered]);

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
      >
        <AnimatedPressable
          accessibilityLabel="Close"
          onPress={onRequestClose}
          style={{
            ...FILL,
            backgroundColor: 'rgba(0, 0, 0, 0.35)',
            opacity: backdrop,
          }}
        />
        <AnimatedView style={{ ...style, transform: [{ translateY: offset }] }}>
          {children}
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

/**
 * The grab handle (a visual cue only: the sheet does not follow a drag), the title and Done.
 * @param {object} props
 * @param {string} props.title
 * @param {() => void} props.onDone
 * @param {number} [props.titleLines] lines the title may wrap to before it is cut
 */
export function BottomSheetHeader({ title, onDone, titleLines = 1 }) {
  const { theme } = useTheme();
  return (
    <>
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
    </>
  );
}
