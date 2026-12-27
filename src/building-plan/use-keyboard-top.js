import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';
import { keyboardTopInWindow } from '../keyboard-layout.js';

/** The keyboard's top edge in window coordinates; Infinity while none is shown. */
export function useKeyboardTop() {
  const [top, setTop] = useState(Infinity);
  useEffect(() => {
    const show = (event) => {
      const windowHeight = Dimensions.get('window').height;
      const end = event?.endCoordinates || {};
      const at = keyboardTopInWindow({ platform: Platform.OS, end, windowHeight });
      // iOS reports a frame below the screen while the keyboard leaves.
      setTop(at < windowHeight ? at : Infinity);
    };
    const hide = () => setTop(Infinity);
    const [shows, hides] =
      Platform.OS === 'ios'
        ? [['keyboardWillShow', 'keyboardWillChangeFrame'], 'keyboardWillHide']
        : [['keyboardDidShow'], 'keyboardDidHide'];
    const heard = [
      ...shows.map((name) => Keyboard.addListener(name, show)),
      Keyboard.addListener(hides, hide),
    ];
    return () => heard.forEach((subscription) => subscription?.remove?.());
  }, []);
  return top;
}
