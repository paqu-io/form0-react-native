import { Dimensions, Keyboard, Platform } from 'react-native';
import { keyboardTopInWindow } from './keyboard-layout.js';

/**
 * Where the keyboard an event tells of has its top, in window coordinates; Infinity for none, also
 * when iOS reports a frame below the screen while the keyboard leaves.
 * @param {{ endCoordinates?: { height?: number, screenY?: number } }} [event]
 */
function keyboardTopOf(event) {
  const windowHeight = Dimensions.get('window').height;
  const top = keyboardTopInWindow({
    platform: Platform.OS,
    end: event?.endCoordinates || {},
    windowHeight,
    screenHeight: Dimensions.get('screen')?.height,
  });
  return top < windowHeight ? top : Infinity;
}

let last = null;

/**
 * Where a keyboard last had its top in this window, wherever it was typed: where the next one is
 * about to be. Infinity before the first, and once the phone is turned.
 */
export const lastKeyboardTop = () =>
  last?.windowHeight === Dimensions.get('window').height ? last.top : Infinity;

/**
 * Listens to the keyboard: `show(top)` as it comes or changes, `hide()` as it goes. iOS tells as it
 * sets out, Android once it is there or gone.
 * @param {{ show: (top: number) => void, hide: () => void }} listener
 * @returns {() => void} stops listening
 */
export function listenToKeyboard({ show, hide }) {
  const shown = (event) => {
    const top = keyboardTopOf(event);
    if (!Number.isFinite(top)) {
      hide();
      return;
    }
    last = { top, windowHeight: Dimensions.get('window').height };
    show(top);
  };
  const [shows, hides] =
    Platform.OS === 'ios'
      ? [['keyboardWillShow', 'keyboardWillChangeFrame'], 'keyboardWillHide']
      : [['keyboardDidShow'], 'keyboardDidHide'];
  const heard = [
    ...shows.map((name) => Keyboard.addListener(name, shown)),
    Keyboard.addListener(hides, hide),
  ];
  return () => heard.forEach((subscription) => subscription?.remove?.());
}
