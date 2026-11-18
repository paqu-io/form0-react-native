// An image that zooms with two fingers, from 1x to 4x, and pans with one finger while zoomed.
//
// - Zooms around the fingers' midpoint; stops hard at 1x and 4x, with no bounce and no glide
//   after the fingers lift. The image always covers its box.
// - No double tap. A new mount starts at 1x: the sheet unmounts it when it closes.
// - PanResponder and Animated only (no gesture library), so it runs on the JavaScript thread
//   and may stutter in a development build.
import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { moveGesture, startGesture } from './pinch-zoom.js';

const touchesOf = (event) =>
  (event.nativeEvent.touches || []).map((touch) => ({ x: touch.pageX, y: touch.pageY }));

/**
 * @param {object} props
 * @param {import('react-native').ImageSourcePropType} props.source
 * @param {number} props.width the box, which is the image's shown size
 * @param {number} props.height
 * @param {string} [props.accessibilityLabel]
 * @param {object} [props.style] the box's own style (radius, margins)
 */
export function ZoomableImage({ source, width, height, accessibilityLabel, style }) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const view = useRef({ scale: 1, tx: 0, ty: 0 });
  const gesture = useRef(null);
  const boxRef = useRef(null);
  // The box's centre in page coordinates, as touches report them. Measured when a gesture
  // starts, since the sheet slides in after the box is laid out.
  const centre = useRef(null);
  const box = useRef({ width, height });
  box.current = { width, height };

  const responder = useMemo(() => {
    const measure = () =>
      boxRef.current?.measure?.((x, y, measuredWidth, measuredHeight, pageX, pageY) => {
        if (measuredWidth > 0) {
          centre.current = { x: pageX + measuredWidth / 2, y: pageY + measuredHeight / 2 };
        }
      });
    const apply = (next) => {
      view.current = next;
      scale.setValue(next.scale);
      translateX.setValue(next.tx);
      translateY.setValue(next.ty);
    };
    const restart = (touches) => {
      gesture.current = touches.length ? startGesture(view.current, touches) : null;
    };
    const end = () => {
      gesture.current = null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // The sheet has nothing else to give the gesture to.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        measure();
        restart(touchesOf(event));
      },
      onPanResponderMove: (event) => {
        const touches = touchesOf(event);
        // A finger added or lifted: continue from the current view.
        if (!gesture.current || Math.min(touches.length, 2) !== gesture.current.count) {
          restart(touches);
          return;
        }
        if (!centre.current) return;
        apply(moveGesture(gesture.current, touches, centre.current, box.current));
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, [scale, translateX, translateY]);

  return (
    <View
      ref={boxRef}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Pinch to zoom"
      style={[{ width, height, overflow: 'hidden' }, style]}
      {...responder.panHandlers}
    >
      <Animated.Image
        source={source}
        resizeMode="contain"
        style={{
          width,
          height,
          transform: [{ translateX }, { translateY }, { scale }],
        }}
      />
    </View>
  );
}
