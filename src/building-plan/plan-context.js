/**
 * The part of a canvas's 2D context that form0-core's plan draws with, on a phone: its state, its
 * transforms, arcs as Bézier curves, and how wide a text is. What is drawn goes to Skia
 * (`skia-context.js`) or, without it, to SVG shapes (`svg-context.js`), in screen points.
 *
 * Not here, since the plan doesn't use them: images, gradients, shadows, curves but arcs.
 */
import { figtreeWidth } from './figtree-widths.js';

const FULL_TURN = Math.PI * 2;
// A fixed-width character's advance, in parts of the text's size.
const MONO_ADVANCE = 0.6;
/** From where a text is put to its baseline, in parts of its size: the same on Android and iOS. */
export const BASELINES = { alphabetic: 0, middle: 0.35, top: 0.8, bottom: -0.2 };

// Fonts as the plan writes them, read once each.
const FACES = new Map();

const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** One that draws adds `clearRect`, the paths, `curveTo`, the paints and `write`. */
export class PlanContext {
  /** Screen pixels a point: the plan draws in pixels, as on the web, and SVG counts in points. */
  ratio = 1;

  fillStyle = '#000';
  strokeStyle = '#000';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  globalAlpha = 1;
  font = '400 10px sans-serif';
  textAlign = 'start';
  textBaseline = 'alphabetic';

  matrix = [1, 0, 0, 1, 0, 0];
  dash = [];
  clipped = null;
  stack = [];
  // Where the path's pen is, in the plan's own units (`arcTo`).
  pen = null;

  save() {
    const { fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, globalAlpha, font } = this;
    const { textAlign, textBaseline, matrix, dash, clipped } = this;
    this.stack.push({
      fillStyle,
      strokeStyle,
      lineWidth,
      lineCap,
      lineJoin,
      globalAlpha,
      font,
      textAlign,
      textBaseline,
      matrix,
      dash,
      clipped,
    });
  }

  restore() {
    const state = this.stack.pop();
    if (state) Object.assign(this, state);
  }

  setTransform(a, b, c, d, e, f) {
    const { ratio } = this;
    this.matrix = [a / ratio, b / ratio, c / ratio, d / ratio, e / ratio, f / ratio];
  }

  translate(x, y) {
    this.matrix = multiply(this.matrix, [1, 0, 0, 1, x, y]);
  }

  scale(x, y) {
    this.matrix = multiply(this.matrix, [x, 0, 0, y, 0, 0]);
  }

  rotate(angle) {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    this.matrix = multiply(this.matrix, [cos, sin, -sin, cos, 0, 0]);
  }

  arc(x, y, radius, start, end, counterclockwise = false) {
    this.lineTo(x + radius * Math.cos(start), y + radius * Math.sin(start));
    let turn = end - start;
    if (counterclockwise ? turn <= -FULL_TURN : turn >= FULL_TURN)
      turn = counterclockwise ? -FULL_TURN : FULL_TURN;
    else {
      turn %= FULL_TURN;
      if (!counterclockwise && turn < 0) turn += FULL_TURN;
      if (counterclockwise && turn > 0) turn -= FULL_TURN;
    }
    this.curve(x, y, radius, start, turn);
  }

  /** An arc as Bézier curves, a quarter turn each at most: they hold under any transform. */
  curve(x, y, radius, start, turn) {
    const parts = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9));
    const step = turn / parts;
    const pull = (4 / 3) * Math.tan(step / 4);
    for (let part = 0, a = start; part < parts; part += 1, a += step) {
      const b = a + step;
      const [cosA, sinA, cosB, sinB] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
      this.pen = [x + radius * cosB, y + radius * sinB];
      this.curveTo(
        x + radius * (cosA - pull * sinA),
        y + radius * (sinA + pull * cosA),
        x + radius * (cosB + pull * sinB),
        y + radius * (sinB - pull * cosB),
        ...this.pen
      );
    }
  }

  arcTo(x1, y1, x2, y2, radius) {
    const [x0, y0] = this.pen || [x1, y1];
    const [before, after] = [Math.hypot(x0 - x1, y0 - y1), Math.hypot(x2 - x1, y2 - y1)];
    const u = [(x0 - x1) / (before || 1), (y0 - y1) / (before || 1)];
    const v = [(x2 - x1) / (after || 1), (y2 - y1) / (after || 1)];
    const cross = u[0] * v[1] - u[1] * v[0];
    if (!radius || !before || !after || Math.abs(cross) < 1e-9) return this.lineTo(x1, y1);
    const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
    const [along, away] = [radius / Math.tan(half), radius / Math.sin(half)];
    const middle = [u[0] + v[0], u[1] + v[1]];
    const length = Math.hypot(...middle);
    const centre = [x1 + (middle[0] / length) * away, y1 + (middle[1] / length) * away];
    const from = [x1 + u[0] * along, y1 + u[1] * along];
    const to = [x1 + v[0] * along, y1 + v[1] * along];
    this.lineTo(...from);
    const start = Math.atan2(from[1] - centre[1], from[0] - centre[0]);
    let turn = Math.atan2(to[1] - centre[1], to[0] - centre[0]) - start;
    if (turn > Math.PI) turn -= FULL_TURN;
    if (turn < -Math.PI) turn += FULL_TURN;
    this.curve(centre[0], centre[1], radius, start, turn);
  }

  setLineDash(dash) {
    this.dash = dash;
  }

  getLineDash() {
    return this.dash;
  }

  /** Points a unit of the plan takes on screen. */
  get size() {
    const m = this.matrix;
    return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  }

  /** The font's weight and size, and whether it is the lengths' fixed-width face. */
  get face() {
    const { font } = this;
    let face = FACES.get(font);
    if (!face) {
      const [, weight, size] = /^(?:(\d{3}) )?([\d.]+)px/.exec(font) || [];
      const mono = font.includes('mono');
      face = { weight: Number(weight) || 400, size: Number(size) || 10, mono };
      if (FACES.size > 300) FACES.clear();
      FACES.set(font, face);
    }
    return face;
  }

  measureText(text) {
    const { weight, size, mono } = this.face;
    const said = String(text);
    return {
      width: mono ? said.length * size * MONO_ADVANCE : figtreeWidth(said, size, weight),
    };
  }

  fillText(text, x, y) {
    this.write(text, x, y, false);
  }

  strokeText(text, x, y) {
    this.write(text, x, y, true);
  }
}
