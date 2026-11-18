// An image that zooms with two fingers, from 1x to 4x, and pans with one finger while zoomed.
//
// - The pinch area fills the parent (the image sheet's body); the image is fitted inside it,
//   centred, never enlarged. Pinching works anywhere in the area.
// - Zooms around the fingers' midpoint; stops hard at 1x and 4x, with no bounce and no glide
//   after the fingers lift. Zoomed, the image moves until its edges reach the area's edges.
// - No double tap. A new mount starts at 1x: the sheet unmounts it when it closes. When the area
//   changes size (the sheet dragged taller or back), the image is fitted again and the zoom kept
//   within the new edges.
// - PanResponder and Animated only (no gesture library), so it runs on the JavaScript thread
//   and may stutter in a development build.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { clampView, fitImage, moveGesture, startGesture } from './pinch-zoom.js';

const touchesOf = (event) =>
  (event.nativeEvent.touches || []).map((touch) => ({ x: touch.pageX, y: touch.pageY }));

/**
 * @param {object} props
 * @param {import('react-native').ImageSourcePropType} props.source
 * @param {{ width: number, height: number } | null | undefined} props.natural the image's own
 *   size; undefined while loading, null when unknown (the image then fills the area, fitted)
 * @param {string} [props.accessibilityLabel]
 * @param {object} [props.style] the area's own style (background, radius)
 */
export function ZoomableImage({ source, natural, accessibilityLabel, style }) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const view = useRef({ scale: 1, tx: 0, ty: 0 });
  const gesture = useRef(null);
  const areaRef = useRef(null);
  // The area's centre in page coordinates, as touches report them. Measured when a gesture
  // starts, since the sheet slides and resizes after layout.
  const centre = useRef(null);
  const [area, setArea] = useState(null);
  let image = null;
  if (area) image = fitImage(natural, area.width, area.height) ?? (natural === null ? area : null);
  const sizes = useRef({ image, area });
  sizes.current = { image, area };

  const { responder, apply } = useMemo(() => {
    const measure = () =>
      areaRef.current?.measure?.((x, y, width, height, pageX, pageY) => {
        if (width > 0) centre.current = { x: pageX + width / 2, y: pageY + height / 2 };
      });
    const applyView = (next) => {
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
    const panResponder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // The sheet's own drag lives on its header; nothing else should take the gesture.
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
        const { image: shown, area: bounds } = sizes.current;
        if (!centre.current || !shown || !bounds) return;
        applyView(moveGesture(gesture.current, touches, centre.current, shown, bounds));
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
    return { responder: panResponder, apply: applyView };
  }, [scale, translateX, translateY]);

  // A new size for the area or the image: keep the zoom within the new edges.
  const imageWidth = image?.width;
  const imageHeight = image?.height;
  useEffect(() => {
    const { image: shown, area: bounds } = sizes.current;
    if (shown && bounds) apply(clampView(view.current, shown, bounds));
  }, [imageWidth, imageHeight, area, apply]);

  return (
    <View
      ref={areaRef}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Pinch to zoom"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setArea((current) =>
          current && current.width === width && current.height === height
            ? current
            : { width, height }
        );
      }}
      style={{
        flex: 1,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
      {...responder.panHandlers}
    >
      {image ? (
        <Animated.Image
          source={source}
          resizeMode="contain"
          style={{
            width: image.width,
            height: image.height,
            transform: [{ translateX }, { translateY }, { scale }],
          }}
        />
      ) : null}
    </View>
  );
}
