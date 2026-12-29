/**
 * An entry's fields as a list on the sheet over its plan (`use-raised-sheet.js`).
 *
 * The sheet always has the same height and glides between its places, so that nothing is laid out
 * again on its way: without a keyboard the list ends under the screen, by the plan's strip, and has
 * that much more room at its end. A keyboard takes its room there too. As it goes, the list glides
 * back over that room, which is taken away only then: taken away at once, the fields would jump,
 * and kept, the sheet would be empty where the keyboard was.
 */
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from 'react';
import { Platform, ScrollView } from 'react-native';
import { BASE_BOTTOM_PADDING, KEYBOARD_DISMISS_MODE } from '../keyboard-aware-scroll.jsx';
import { onEndTyping } from '../keyboard-dismiss.js';
import { listenToKeyboard } from '../keyboard-top.js';
import { pulledPastTop } from '../sheet-drag.js';
import { listEnd } from './sheet-pull.js';

/** How much of the sheet lies under the screen while it is up, without a keyboard. */
export const UnderScreen = createContext(0);

// A list's own animated scroll.
const GLIDE_MS = 280;

/**
 * @param {object} props
 * @param {object} props.keyboard `useKeyboardAwareScroll`'s
 * @param {object} props.sheet what it tells the sheet and asks of it, `useEditorLayout`'s `list`
 * @param {object} [props.contentContainerStyle]
 * @param {object} [props.style]
 * @param {boolean} [props.scrollEnabled]
 * @param {React.ReactNode} props.children the fields
 */
export function SheetList(props) {
  const { keyboard, sheet, contentContainerStyle, style, scrollEnabled = true, children } = props;
  const under = useContext(UnderScreen);
  const [, refresh] = useReducer((count) => count + 1, 0);
  const { state } = keyboard;
  const { keyboardVisible, overlap, toolbarHeight } = state;
  // The room for the keyboard and its bar, still there while the list glides back.
  const room = useRef(0);
  if (keyboardVisible) room.current = overlap + toolbarHeight;
  const padding = BASE_BOTTOM_PADDING + Math.max(under, room.current);
  const laidOut = useRef({ padding, fields: 0, height: 0 }).current;
  const finger = useRef({ on: false, fromTop: false, typed: false }).current;

  useEffect(() => keyboard.subscribe(refresh), [keyboard]);
  useEffect(() => {
    // Not by where the list is measured: it moves with its sheet.
    state.covers = (top) => sheet.overlapAt(top);
    const stops = [
      listenToKeyboard({
        show: (top) => keyboard.setKeyboard(true, sheet.overlapAt(top), top),
        hide: keyboard.gone,
      }),
      onEndTyping(keyboard.leave),
    ];
    return () => {
      stops.forEach((stop) => stop());
      // Gone with its sheet before the system said that the keyboard was: the next list starts
      // without one.
      keyboard.setKeyboard(false, 0);
    };
  }, [keyboard, state, sheet]);
  // A new list starts at its top.
  useLayoutEffect(() => {
    state.scrollY = 0;
    sheet.atTop.current = true;
  }, [state, sheet]);
  useLayoutEffect(() => {
    state.under = under;
    laidOut.padding = padding;
  }, [state, under, laidOut, padding]);

  useEffect(() => {
    if (keyboardVisible) {
      // The room for the keyboard is there: the field typed in comes into sight.
      const frame = requestAnimationFrame(keyboard.revealFocused);
      return () => cancelAnimationFrame(frame);
    }
    if (!room.current) return undefined;
    let timer = null;
    let quiet = null;
    state.quiet = new Promise((resolve) => (quiet = resolve));
    const end = () => {
      clearTimeout(timer);
      state.quiet = null;
      quiet();
    };
    const goBack = (tries) => {
      const { fields, height } = laidOut;
      // Under a finger the sheet is still over the strip, with its end in sight.
      const below = sheet.isHeldHigh() ? 0 : state.under;
      const last = listEnd({ fields, height, padding: BASE_BOTTOM_PADDING + below });
      const beyond = !finger.on && tries > 0 && state.scrollY > last + 1;
      if (beyond) keyboard.scrollRef.current?.scrollTo?.({ y: last, animated: true });
      timer = setTimeout(() => {
        if (finger.on) goBack(tries);
        else if (beyond) goBack(tries - 1);
        else {
          room.current = 0;
          end();
          refresh();
        }
      }, GLIDE_MS);
    };
    goBack(3);
    return end;
  }, [keyboardVisible, overlap, keyboard, sheet, state, laidOut, finger]);

  return (
    <ScrollView
      ref={keyboard.scrollRef}
      scrollEnabled={scrollEnabled}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={KEYBOARD_DISMISS_MODE}
      contentInsetAdjustmentBehavior="always"
      onLayout={({ nativeEvent }) => (laidOut.height = nativeEvent.layout.height)}
      onContentSizeChange={(_width, height) => (laidOut.fields = height - laidOut.padding)}
      onScroll={(event) => {
        keyboard.onScroll(event);
        sheet.atTop.current = state.scrollY <= 0;
      }}
      onScrollBeginDrag={() => {
        Object.assign(finger, { on: true, fromTop: state.scrollY <= 0, typed: keyboard.isUp() });
        // The system puts the keyboard away there.
        if (Platform.OS === 'android') keyboard.leave();
      }}
      onScrollEndDrag={({ nativeEvent }) => {
        finger.on = false;
        // With a keyboard, a drag of the fields only puts that away.
        if (finger.fromTop && !finger.typed && pulledPastTop(nativeEvent)) sheet.onPulledDown();
      }}
      style={style}
      contentContainerStyle={[
        { padding: 16, flexGrow: 1, alignItems: 'stretch' },
        contentContainerStyle,
        { paddingBottom: padding },
      ]}
    >
      {children}
    </ScrollView>
  );
}
