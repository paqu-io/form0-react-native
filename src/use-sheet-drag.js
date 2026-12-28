// Dragging a BottomSheet by its handle and header, by its list once that is at its top, and by what
// is above it. The rules (stops, closing, flicks) are in sheet-drag.js; this wires them to the
// sheet's animated values and to the gestures.
//
// Until the first drag of an opening the sheet keeps its natural height; from then on it has an
// explicit, animated height. That and how far a finger has pulled the sheet down are set from here
// (JavaScript driver); its own slide in and out runs on the screen's thread.
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Easing, Keyboard, PanResponder, Platform } from 'react-native';
import { dragEnd, dragFrame, isPull, pulledPastTop, pullOf } from './sheet-drag.js';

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

const handlersOf = (pull) => PanResponder.create(pull).panHandlers;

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
 * @param {{ visible: boolean, grows: boolean, onRequestClose?: () => void }} options
 *   `grows`: dragged up, it gets taller, as far as the screen allows
 */
export function useSheetDrag({ visible, grows, onRequestClose }) {
  const [sized, setSized] = useState(false);
  const [lastVisible, setLastVisible] = useState(visible);
  const sizedRef = useRef(false);
  if (lastVisible !== visible) {
    setLastVisible(visible);
    if (visible) setSized(false);
  }
  const height = useRef(new Animated.Value(0)).current;
  const heightNow = useRef(0);
  // How far under its place a finger has pulled it.
  const pulled = useRef(new Animated.Value(0)).current;
  const letGoLow = useRef(false);
  const laidOut = useRef(0);
  const rootHeight = useRef(0);
  const opened = useRef(null);
  const topInset = useTopInset();
  const expanded = useRef(() => 0);
  expanded.current = () => rootHeight.current - topInset - EXPANDED_GAP;
  const closeRef = useRef(onRequestClose);
  closeRef.current = onRequestClose;

  useLayoutEffect(() => {
    if (!visible) return;
    opened.current = null;
    sizedRef.current = false;
    letGoLow.current = false;
    pulled.setValue(0);
  }, [visible, pulled]);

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
      expanded: grows ? expanded.current() : opened.current,
    });
    return {
      // Whether the list on it is at its top; null without one (`SheetScrollView`).
      listAtTop: null,
      grant() {
        snaps.forEach((animation) => animation.stop?.());
        start = sizedRef.current ? heightNow.current : laidOut.current;
        if (opened.current == null) opened.current = laidOut.current;
        if (!grows) return;
        height.setValue(start);
        heightNow.current = start;
        if (!sizedRef.current) {
          sizedRef.current = true;
          setSized(true);
        }
      },
      move(dy) {
        const next = dragFrame(frame(dy));
        if (grows) {
          height.setValue(next.height);
          heightNow.current = next.height;
        }
        pulled.setValue(next.offset);
      },
      release(dy, vy) {
        const end = dragEnd({ ...frame(dy), vy, canClose: Boolean(closeRef.current) });
        if (end.close) {
          // The closing slide starts from where the finger left the sheet.
          letGoLow.current = true;
          closeRef.current();
          return;
        }
        const way = { duration: SNAP_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false };
        snaps = [Animated.timing(pulled, { ...way, toValue: 0 })];
        if (grows) snaps.push(Animated.timing(height, { ...way, toValue: end.height }));
        snaps.forEach((animation) => animation.start());
      },
      close: () => closeRef.current?.(),
    };
  }, [height, pulled, grows]);

  const [anyPull, listPull] = useMemo(() => {
    // On iOS the system scrolls whatever is asked here, and the list tells when it was let go.
    const pullsList = (event, move) =>
      Platform.OS !== 'ios' &&
      controller.listAtTop === true &&
      move.dy > 0 &&
      !Keyboard.isVisible?.() &&
      isPull(event, move);
    return [isPull, pullsList].map((asks) => handlersOf(pullOf(controller, { asks })));
  }, [controller]);

  return {
    controller,
    sized,
    height,
    pulled,
    /** The pan handlers of what is above the sheet, and of the sheet for its list. */
    anyPull,
    listPull,
    /** Whether a finger let it go on its way down: it is moving already. */
    letGoLow: () => letGoLow.current,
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
 * It follows from the first point of the finger's way; from a button inside the view, once the
 * finger moves up or down.
 * @returns {object | null}
 */
export function useSheetDragHandlers() {
  const controller = useContext(SheetDragContext);
  return useMemo(
    () => controller && handlersOf(pullOf(controller, { asks: isPull, atOnce: true })),
    [controller]
  );
}

/** What a list on a BottomSheet tells it, so that a drag down from its top pulls the sheet. */
export function useSheetList() {
  const controller = useContext(SheetDragContext);
  const fromTop = useRef(false);
  useEffect(() => {
    if (!controller) return undefined;
    controller.listAtTop = true;
    return () => {
      controller.listAtTop = null;
    };
  }, [controller]);
  return useMemo(
    () =>
      controller && {
        scrollEventThrottle: 16,
        onScroll: ({ nativeEvent }) => {
          controller.listAtTop = nativeEvent.contentOffset.y <= 0;
        },
        onScrollBeginDrag: () => {
          fromTop.current = controller.listAtTop;
        },
        onScrollEndDrag: ({ nativeEvent }) => {
          if (fromTop.current && pulledPastTop(nativeEvent)) controller.close();
        },
      },
    [controller]
  );
}
