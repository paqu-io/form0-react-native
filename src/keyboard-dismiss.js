// Ending typing before another control takes over: a Modal (a picker, a sheet, an alert) opened
// while the keyboard is up makes Android report the keyboard hidden, and opening one while the
// keyboard closes makes the window resize under it as it enters, which flashes.
import { Keyboard } from 'react-native';

// When the keyboard's hide event does not come, carry on anyway after this long.
const KEYBOARD_CLOSE_FALLBACK_MS = 400;

const keyboardShown = () => typeof Keyboard.isVisible === 'function' && Keyboard.isVisible();

/** Ends typing: the focused text field, if any, loses its focus and the keyboard closes. */
export function endTyping() {
  Keyboard.dismiss();
}

/**
 * Runs `open` once the keyboard has closed: at once when it is not shown, otherwise after
 * dismissing it. Opening a sheet while the keyboard closes makes the window resize under the
 * sheet as it enters, which flashes.
 * @param {() => void} open
 */
export function afterKeyboardCloses(open) {
  if (!keyboardShown()) {
    open();
    return;
  }
  let done = false;
  let subscription = null;
  let timer = null;
  const finish = () => {
    if (done) return;
    done = true;
    subscription?.remove?.();
    clearTimeout(timer);
    open();
  };
  subscription = Keyboard.addListener('keyboardDidHide', finish);
  timer = setTimeout(finish, KEYBOARD_CLOSE_FALLBACK_MS);
  Keyboard.dismiss();
}
