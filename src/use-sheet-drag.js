// Dragging a BottomSheet by its handle and header. The rules (stops, closing, flicks) are in
// sheet-drag.js; this wires them to the sheet's animated values and to the header's gesture.
//
// Until the first drag of an opening the sheet keeps its natural height; from then on it has an
// explicit, animated height (JavaScript driver, since height is a layout property), while the
// slide down uses the sheet's native-driven offset.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder } from 'react-native';
import { dragEnd, dragFrame } from './sheet-drag.js';

// Safe area context is optional, as in form-header.jsx.
let useSafeAreaInsets;
try {
  useSafeAreaInsets = require('react-native-safe-area-context').useSafeAreaInsets;
} catch {
  useSafeAreaInsets = null;
}

const SNAP_MS = 220;
// Space kept between the expanded sheet and the status bar.
const EXPANDED_GAP = 8;
const FALLBACK_TOP_INSET = 32;

const SheetDragContext = createContext(null);
export const SheetDragProvider = SheetDragContext.Provider;

function useTopInset() {
  if (!useSafeAreaInsets) return FALLBACK_TOP_INSET;
  try {
    return useSafeAreaInsets().top ?? FALLBACK_TOP_INSET;
  } catch {
    // No SafeAreaProvider above the form.
    return FALLBACK_TOP_INSET;
  }
}

/**
 * @param {{ visible: boolean, offset: Animated.Value, onRequestClose?: () => void }} options
 *   offset: the sheet's slide, moved down while a drag goes below where the sheet opened
 */
export function useSheetDrag({ visible, offset, onRequestClose }) {
  const [sized, setSized] = useState(false);
  const [lastVisible, setLastVisible] = useState(visible);
  const sizedRef = useRef(false);
  if (lastVisible !== visible) {
    setLastVisible(visible);
    if (visible) setSized(false);
  }
  const height = useRef(new Animated.Value(0)).current;
  const heightNow = useRef(0);
  const laidOut = useRef(0);
  const rootHeight = useRef(0);
  const opened = useRef(null);
  const topInset = useTopInset();
  const expanded = useRef(() => 0);
  expanded.current = () => rootHeight.current - topInset - EXPANDED_GAP;
  const closeRef = useRef(onRequestClose);
  closeRef.current = onRequestClose;

  useEffect(() => {
    if (!visible) return;
    opened.current = null;
    sizedRef.current = false;
  }, [visible]);

  useEffect(() => {
    const id = height.addListener?.(({ value }) => {
      heightNow.current = value;
    });
    return () => {
      if (id != null) height.removeListener?.(id);
    };
  }, [height]);

  const controller = useMemo(() => {
    let start = 0;
    let snaps = [];
    const frame = (dy) => ({
      startHeight: start,
      dy,
      initial: opened.current,
      expanded: expanded.current(),
    });
    return {
      grant() {
        snaps.forEach((animation) => animation.stop?.());
        start = sizedRef.current ? heightNow.current : laidOut.current;
        if (opened.current == null) opened.current = laidOut.current;
        height.setValue(start);
        heightNow.current = start;
        if (!sizedRef.current) {
          sizedRef.current = true;
          setSized(true);
        }
      },
      move(dy) {
        const next = dragFrame(frame(dy));
        height.setValue(next.height);
        heightNow.current = next.height;
        offset.setValue(next.offset);
      },
      release(dy, vy) {
        const end = dragEnd({ ...frame(dy), vy, canClose: Boolean(closeRef.current) });
        if (end.close) {
          // The closing slide starts from where the finger left the sheet.
          closeRef.current();
          return;
        }
        const easing = Easing.out(Easing.cubic);
        snaps = [
          Animated.timing(height, {
            toValue: end.height,
            duration: SNAP_MS,
            easing,
            useNativeDriver: false,
          }),
          Animated.timing(offset, { toValue: 0, duration: SNAP_MS, easing, useNativeDriver: true }),
        ];
        snaps.forEach((animation) => animation.start());
      },
    };
  }, [height, offset]);

  return {
    controller,
    sized,
    height,
    /** The tallest the sheet may be: up to just below the status bar. */
    maxHeight: () => Math.max(expanded.current(), laidOut.current),
    /** The sheet's laid-out height, for a closing slide that clears an expanded sheet. */
    laidOutHeight: () => laidOut.current,
    onRootLayout: (event) => {
      rootHeight.current = event.nativeEvent.layout.height;
    },
    onSheetLayout: (event) => {
      laidOut.current = event.nativeEvent.layout.height;
    },
  };
}

/**
 * The pan handlers that let a view inside a BottomSheet drag it (the handle and header).
 * Vertical moves only, taken even from a button inside the view.
 * @returns {object | null}
 */
export function useSheetDragHandlers() {
  const controller = useContext(SheetDragContext);
  return useMemo(() => {
    if (!controller) return null;
    const vertical = (event, gesture) =>
      Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx);
    const release = (event, gesture) => controller.release(gesture.dy, gesture.vy);
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: vertical,
      onMoveShouldSetPanResponder: vertical,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => controller.grant(),
      onPanResponderMove: (event, gesture) => controller.move(gesture.dy),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    }).panHandlers;
  }, [controller]);
}
