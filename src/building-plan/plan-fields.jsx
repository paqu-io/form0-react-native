/**
 * An entry's fields over its plan, on the sheet of `use-raised-sheet.js`, and the strip of the plan
 * left in sight above them: a tap on it, or a pull, lowers them.
 */
import React from 'react';
import { Animated, Pressable, View } from 'react-native';
import { planText } from 'form0-core/building-plan/canvas';
import { useTheme } from '../theme-context.jsx';
import { FieldsKeyboardBar } from './fields-keyboard-bar.jsx';
import { SheetHandle, sheetSurface } from './plan-panel.jsx';
import { UnderScreen } from './sheet-list.jsx';

const ACROSS = { position: 'absolute', left: 0, right: 0 };

/**
 * @param {object} props
 * @param {object} props.sheet `useRaisedSheet`'s
 * @param {boolean} props.raised it is up, and no plan question has the plan
 * @param {number} props.strip the strip's height
 * @param {number} props.height the plan's part of the screen, and the sheet's height: up, it ends
 *   under the screen by the strip, which it takes too while a field is typed in
 * @param {object} props.keyboard the fields' `useKeyboardAwareScroll`
 * @param {() => boolean} props.lessMotion
 * @param {React.ReactNode} props.over what lies over the strip
 * @param {React.ReactNode} props.children the fields
 */
export function PlanFields(props) {
  const { sheet, raised, strip, height, keyboard, lessMotion, over = null, children } = props;
  const { theme } = useTheme();
  return (
    <>
      {raised ? (
        <View {...sheet.pull} style={[ACROSS, { top: 0, height: strip }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={planText('plan.sheet.lower')}
            onPress={sheet.lower}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
      {raised ? over : null}
      {sheet.there ? (
        <Animated.View
          // Down, an element's fields are still there, over the bar and out of sight.
          pointerEvents={raised ? 'box-none' : 'none'}
          accessibilityElementsHidden={!raised}
          importantForAccessibility={raised ? 'auto' : 'no-hide-descendants'}
          style={[ACROSS, { top: 0, height }, sheet.style]}
        >
          <Animated.View
            {...sheet.listPull}
            style={[sheetSurface(theme), { top: 0, bottom: 0 }, sheet.dragStyle]}
          >
            <SheetHandle pull={sheet.handlePull} onLower={sheet.lower} />
            <View style={{ flex: 1, overflow: 'hidden' }}>
              <UnderScreen.Provider value={strip}>{children}</UnderScreen.Provider>
            </View>
          </Animated.View>
        </Animated.View>
      ) : null}
      {sheet.there && height > 0 ? (
        <FieldsKeyboardBar {...{ keyboard, height, lessMotion }} />
      ) : null}
    </>
  );
}
