/**
 * The fingers on the plan's area, as form0-core's view takes them: one pointer each. What a tap, a
 * drag and two fingers do is core's (`form0-core/building-plan/canvas`, "Fingers").
 */

/**
 * The touch handlers of the `View` that shows the plan.
 * @param {object} view the plan's view (`phone-plan-view.js`)
 * @param {() => { x: number, y: number }} cornerOf where the area's top left is on the page
 */
export function planFingers(view, cornerOf) {
  const each = (take) => ({ nativeEvent }) => {
    const corner = cornerOf();
    for (const { identifier, pageX, pageY } of nativeEvent.changedTouches)
      take({
        pointerId: identifier,
        pointerType: 'touch',
        button: 0,
        x: pageX - corner.x,
        y: pageY - corner.y,
        shiftKey: false,
        altKey: false,
      });
  };
  // While a finger is on the plan, React Native tells it of one put down anywhere on the screen.
  const onPlan = ({ x, y }) => {
    const { width, height } = view.getViewSize();
    return x >= 0 && y >= 0 && x <= width && y <= height;
  };
  return {
    onStartShouldSetResponder: () => true,
    // A page that scrolls under the plan doesn't take its drags.
    onResponderTerminationRequest: () => false,
    onResponderStart: each((pointer) => onPlan(pointer) && view.pointerDown(pointer)),
    onResponderMove: each((pointer) => view.pointerMove(pointer)),
    onResponderEnd: each((pointer) => view.pointerUp(pointer)),
    // The system took the touch (Android's back swipe, a call): every finger is lost.
    onResponderTerminate: () => view.pointerCancel(),
  };
}
