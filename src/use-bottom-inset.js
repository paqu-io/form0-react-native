// Safe area context is optional, as in form-header.jsx.
let useSafeAreaInsets;
try {
  useSafeAreaInsets = require('react-native-safe-area-context').useSafeAreaInsets;
} catch {
  useSafeAreaInsets = null;
}

/** The height of the phone's own bar at the bottom of the screen; 0 where it isn't known. */
export function useBottomInset() {
  if (!useSafeAreaInsets) return 0;
  try {
    return useSafeAreaInsets().bottom ?? 0;
  } catch {
    // No SafeAreaProvider above the form.
    return 0;
  }
}
