import React, { memo, useEffect, useId, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path, Text as SvgText } from 'react-native-svg';
import { FORM0_FONT_FAMILY_BY_WEIGHT } from '../fonts.js';
import { planSkia } from './plan-skia.js';
import { pictureGiver } from './skia-pictures.js';

// The lengths' face: digits of one width.
const MONO = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

const sameShape = (before, after) =>
  before.shape === after.shape ||
  (before.shape.kind === after.shape.kind &&
    before.shape.paint === after.shape.paint &&
    before.shape.d === after.shape.d);

/** One shape of the plan's drawing (`svg-context.js`), left alone while it stays the same. */
const Shape = memo(function Shape({ shape }) {
  if (shape.kind === 'text') return <PlanText shape={shape} />;
  const { d, opacity } = shape;
  if (shape.kind === 'fill')
    return <Path d={d} fill={shape.fill} fillRule={shape.rule} opacity={opacity} />;
  return (
    <Path
      d={d}
      fill="none"
      stroke={shape.stroke}
      strokeWidth={shape.width}
      strokeLinecap={shape.cap}
      strokeLinejoin={shape.join}
      strokeDasharray={shape.dash || undefined}
      opacity={opacity}
    />
  );
}, sameShape);

function PlanText({ shape }) {
  const { x, y, turn, drop, size, mono, weight, anchor, color, outline, opacity } = shape;
  const place = turn
    ? { x: 0, y: drop, transform: [turn[0], turn[1], -turn[1], turn[0], x, y] }
    : { x, y: y + drop };
  const paint = outline
    ? { fill: 'none', stroke: color, strokeWidth: outline, strokeLinejoin: 'round' }
    : { fill: color };
  const font = mono
    ? { fontFamily: MONO, fontWeight: String(weight) }
    : { fontFamily: FORM0_FONT_FAMILY_BY_WEIGHT[weight] || FORM0_FONT_FAMILY_BY_WEIGHT[400] };
  return (
    <SvgText {...place} {...paint} {...font} fontSize={size} textAnchor={anchor} opacity={opacity}>
      {shape.text}
    </SvgText>
  );
}

/**
 * A name for each shape, so that one keeps its place in the picture when others come or go: a text
 * goes by its words, and its outline is never taken for the text itself. (Told by their order, a
 * zoom turned one into the other, and texts went blank on Android, 2026-12-26.)
 */
export function shapeKeys(shapes) {
  const seen = new Map();
  return shapes.map(({ kind, text, outline }) => {
    const name = kind === 'text' ? `${outline ? 'outline' : 'text'} ${text}` : 'path';
    const count = seen.get(name) || 0;
    seen.set(name, count + 1);
    return `${name} ${count}`;
  });
}

// How far the picture goes past the screen, in points: what a moved picture brings in is there.
const MARGIN = 120;

/** A drawing of the plan: its shapes in their order, clipped where the plan clips them. */
export const PlanShapes = memo(function PlanShapes({ shapes, clips, width, height }) {
  // Ids are the whole screen's: two plans can be mounted at once.
  const name = `plan${useId().replace(/\W/g, '')}`;
  const keys = shapeKeys(shapes);
  const inClips = (clip, child, key) => {
    let shown = child;
    for (let id = clip; id != null; id = clips[id].inside)
      shown = <G clipPath={`url(#${name}-${id})`}>{shown}</G>;
    return <G key={key}>{shown}</G>;
  };
  const [wide, high] = [width + MARGIN * 2, height + MARGIN * 2];
  return (
    <Svg width={wide} height={high} viewBox={`${-MARGIN} ${-MARGIN} ${wide} ${high}`}>
      {clips.length > 0 && (
        <Defs>
          {clips.map((clip, index) => (
            <ClipPath key={index} id={`${name}-${index}`}>
              <Path d={clip.d} clipRule={clip.rule} />
            </ClipPath>
          ))}
        </Defs>
      )}
      {shapes.map((shape, index) =>
        shape.clip == null ? (
          <Shape key={keys[index]} shape={shape} />
        ) : (
          inClips(shape.clip, <Shape shape={shape} />, keys[index])
        )
      )}
    </Svg>
  );
});

const PICTURE = { position: 'absolute', left: 0, top: 0, transformOrigin: [0, 0, 0] };

/** The picture where its view has moved it to (`phone-plan-view.js`). */
export function PlanPicture({ drawing, width, height }) {
  const { shapes, clips, shift } = drawing;
  const { x, y, scale } = shift || { x: 0, y: 0, scale: 1 };
  // The picture starts MARGIN before the screen does, at any scale.
  const moved = [
    { translateX: x - MARGIN * scale },
    { translateY: y - MARGIN * scale },
    { scale },
  ];
  return (
    <View pointerEvents="none" collapsable={false} style={[PICTURE, { transform: moved }]}>
      <PlanShapes shapes={shapes} clips={clips} width={width} height={height} />
    </View>
  );
}

const NOTHING = { shapes: [], clips: [], shift: null };

function AsSvg({ view, width, height }) {
  const [drawing, setDrawing] = useState(NOTHING);
  useEffect(() => view.listenToDrawing(setDrawing), [view]);
  return <PlanPicture drawing={drawing} width={width} height={height} />;
}

/** Skia's own view: each picture goes to it past React, which would cost as much as drawing it. */
function WithSkia({ view, width, height }) {
  const { SkiaPictureView } = planSkia();
  const shown = useRef(null);
  // Only ever taller: Android empties the view when its size changes, and the plan would blink.
  const size = useRef({ width, height });
  const tallest = size.current.width === width ? Math.max(size.current.height, height) : height;
  size.current = { width, height: tallest };
  useEffect(() => {
    const pictures = pictureGiver((picture) => {
      const place = shown.current;
      if (!place) return;
      // A browser's takes it itself; a phone's goes by its number.
      if (place.setPicture) return void place.setPicture(picture);
      globalThis.SkiaViewApi.setJsiProperty(place.nativeId, 'picture', picture);
      globalThis.SkiaViewApi.requestRedraw(place.nativeId);
    });
    const leave = view.listenToDrawing(({ picture }) => picture && pictures.give(picture));
    return () => {
      leave();
      pictures.stop();
    };
  }, [view]);
  return (
    <SkiaPictureView
      ref={shown}
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, width, height: tallest }}
    />
  );
}

/** The plan as `view` (`phone-plan-view.js`) draws it; its place cuts what goes past it. */
export function PlanDrawing(props) {
  return props.view.movesPicture ? <AsSvg {...props} /> : <WithSkia {...props} />;
}
