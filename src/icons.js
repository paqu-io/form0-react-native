/**
 * The icons of the form and of the plan, drawn with react-native-svg.
 *
 * They are Lucide's (https://lucide.dev, version 0.511), kept here one by one: Metro leaves
 * nothing out of a package, so an app that asks lucide-react-native for one icon ships all of
 * them. To add one, copy its shapes from its page there: a path is its `d`, any other shape its
 * tag and attributes.
 *
 * Lucide's license:
 *
 * ISC License
 *
 * Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
 * All other copyright (c) for Lucide are held by Lucide Contributors 2022.
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose with or without
 * fee is hereby granted, provided that the above copyright notice and this permission notice
 * appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS
 * SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE
 * AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT,
 * NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE
 * OF THIS SOFTWARE.
 */
import { createElement } from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

const SHAPES = { circle: Circle, line: Line, rect: Rect };
const DRAWN = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };

/**
 * An icon on Lucide's grid of 24 units. What else it is given (`opacity`) goes to the drawing and
 * to each shape, as Lucide does.
 *
 * @param {string} name
 * @param {(string | [string, object])[]} shapes a path's `d`, or another shape's tag and attributes
 */
export function icon(name, shapes) {
  function Icon({ size = 24, color = 'currentColor', strokeWidth = 2, ...rest }) {
    const drawn = { ...DRAWN, stroke: color, strokeWidth, ...rest };
    return createElement(
      Svg,
      { viewBox: '0 0 24 24', ...drawn, width: size, height: size },
      shapes.map((shape, key) =>
        typeof shape === 'string'
          ? createElement(Path, { key, ...drawn, d: shape })
          : createElement(SHAPES[shape[0]], { key, ...drawn, ...shape[1] })
      )
    );
  }
  Icon.displayName = name;
  return Icon;
}

export const AlertCircle = icon('circle-alert', [
  ['circle', { cx: 12, cy: 12, r: 10 }],
  ['line', { x1: 12, x2: 12, y1: 8, y2: 12 }],
  ['line', { x1: 12, x2: 12.01, y1: 16, y2: 16 }],
]);
export const AlertTriangle = icon('triangle-alert', [
  'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3',
  'M12 9v4',
  'M12 17h.01',
]);
export const ArrowLeftRight = icon('arrow-left-right', [
  'M8 3 4 7l4 4',
  'M4 7h16',
  'm16 21 4-4-4-4',
  'M20 17H4',
]);
export const ArrowUpDown = icon('arrow-up-down', [
  'm21 16-4 4-4-4',
  'M17 20V4',
  'm3 8 4-4 4 4',
  'M7 4v16',
]);
export const Camera = icon('camera', [
  'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z',
  ['circle', { cx: 12, cy: 13, r: 3 }],
]);
export const Check = icon('check', ['M20 6 9 17l-5-5']);
export const ChevronDown = icon('chevron-down', ['m6 9 6 6 6-6']);
export const ChevronLeft = icon('chevron-left', ['m15 18-6-6 6-6']);
export const ChevronRight = icon('chevron-right', ['m9 18 6-6-6-6']);
export const Columns2 = icon('columns-2', [
  ['rect', { width: 18, height: 18, x: 3, y: 3, rx: 2 }],
  'M12 3v18',
]);
export const DoorOpen = icon('door-open', [
  'M11 20H2',
  'M11 4.562v16.157a1 1 0 0 0 1.242.97L19 20V5.562a2 2 0 0 0-1.515-1.94l-4-1A2 2 0 0 0 11 4.561z',
  'M11 4H8a2 2 0 0 0-2 2v14',
  'M14 12h.01',
  'M22 20h-3',
]);
export const Film = icon('film', [
  ['rect', { width: 18, height: 18, x: 3, y: 3, rx: 2 }],
  'M7 3v18',
  'M3 7.5h4',
  'M3 12h18',
  'M3 16.5h4',
  'M17 3v18',
  'M17 7.5h4',
  'M17 16.5h4',
]);
export const Grid2X2 = icon('grid-2x2', [
  'M12 3v18',
  'M3 12h18',
  ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }],
]);
export const ImageIcon = icon('image', [
  ['rect', { width: 18, height: 18, x: 3, y: 3, rx: 2, ry: 2 }],
  ['circle', { cx: 9, cy: 9, r: 2 }],
  'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21',
]);
export const ImagePlus = icon('image-plus', [
  'M16 5h6',
  'M19 2v6',
  'M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5',
  'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21',
  ['circle', { cx: 9, cy: 9, r: 2 }],
]);
export const Info = icon('info', [['circle', { cx: 12, cy: 12, r: 10 }], 'M12 16v-4', 'M12 8h.01']);
export const Layers = icon('layers', [
  'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z',
  'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12',
  'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17',
]);
export const Link2 = icon('link-2', [
  'M9 17H7A5 5 0 0 1 7 7h2',
  'M15 7h2a5 5 0 1 1 0 10h-2',
  ['line', { x1: 8, x2: 16, y1: 12, y2: 12 }],
]);
export const List = icon('list', [
  'M3 12h.01',
  'M3 18h.01',
  'M3 6h.01',
  'M8 12h13',
  'M8 18h13',
  'M8 6h13',
]);
export const Lock = icon('lock', [
  ['rect', { width: 18, height: 11, x: 3, y: 11, rx: 2, ry: 2 }],
  'M7 11V7a5 5 0 0 1 10 0v4',
]);
export const LogIn = icon('log-in', [
  'm10 17 5-5-5-5',
  'M15 12H3',
  'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4',
]);
export const Maximize2 = icon('maximize-2', ['M15 3h6v6', 'm21 3-7 7', 'm3 21 7-7', 'M9 21H3v-6']);
export const MousePointer2 = icon('mouse-pointer-2', [
  'M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z',
]);
export const PenLine = icon('pen-line', [
  'M12 20h9',
  'M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z',
]);
export const Pencil = icon('pencil', [
  'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
  'm15 5 4 4',
]);
export const Pin = icon('pin', [
  'M12 17v5',
  'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
]);
export const PinOff = icon('pin-off', [
  'M12 17v5',
  'M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89',
  'm2 2 20 20',
  'M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11',
]);
export const Plus = icon('plus', ['M5 12h14', 'M12 5v14']);
export const Redo2 = icon('redo-2', [
  'm15 14 5-5-5-5',
  'M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13',
]);
export const RotateCcw = icon('rotate-ccw', [
  'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8',
  'M3 3v5h5',
]);
export const Save = icon('save', [
  'M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  'M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7',
  'M7 3v4a1 1 0 0 0 1 1h7',
]);
export const Scissors = icon('scissors', [
  ['circle', { cx: 6, cy: 6, r: 3 }],
  'M8.12 8.12 12 12',
  'M20 4 8.12 15.88',
  ['circle', { cx: 6, cy: 18, r: 3 }],
  'M14.8 14.8 20 20',
]);
export const SendHorizontal = icon('send-horizontal', [
  'M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z',
  'M6 12h16',
]);
export const SlidersHorizontal = icon('sliders-horizontal', [
  ['line', { x1: 21, x2: 14, y1: 4, y2: 4 }],
  ['line', { x1: 10, x2: 3, y1: 4, y2: 4 }],
  ['line', { x1: 21, x2: 12, y1: 12, y2: 12 }],
  ['line', { x1: 8, x2: 3, y1: 12, y2: 12 }],
  ['line', { x1: 21, x2: 16, y1: 20, y2: 20 }],
  ['line', { x1: 12, x2: 3, y1: 20, y2: 20 }],
  ['line', { x1: 14, x2: 14, y1: 2, y2: 6 }],
  ['line', { x1: 8, x2: 8, y1: 10, y2: 14 }],
  ['line', { x1: 16, x2: 16, y1: 18, y2: 22 }],
]);
export const Square = icon('square', [['rect', { width: 18, height: 18, x: 3, y: 3, rx: 2 }]]);
export const Trash2 = icon('trash-2', [
  'M3 6h18',
  'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6',
  'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2',
  ['line', { x1: 10, x2: 10, y1: 11, y2: 17 }],
  ['line', { x1: 14, x2: 14, y1: 11, y2: 17 }],
]);
export const Undo2 = icon('undo-2', [
  'M9 14 4 9l5-5',
  'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11',
]);
export const Video = icon('video', [
  'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5',
  ['rect', { x: 2, y: 6, width: 14, height: 12, rx: 2 }],
]);
export const X = icon('x', ['M18 6 6 18', 'm6 6 12 12']);
export const XCircle = icon('circle-x', [
  ['circle', { cx: 12, cy: 12, r: 10 }],
  'm15 9-6 6',
  'm9 9 6 6',
]);
