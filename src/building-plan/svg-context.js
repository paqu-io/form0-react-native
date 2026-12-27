/**
 * What form0-core's plan draws on, on a phone: the part of a canvas's 2D context the plan uses,
 * kept as a list of SVG shapes in screen points (`plan-drawing.jsx` shows them). Every coordinate
 * is final, so a shape that didn't change is the same text as in the drawing before.
 *
 * Not here, since the plan doesn't use them: images, gradients, shadows, curves but arcs.
 */
import { figtreeWidth } from './figtree-widths.js';

const FULL_TURN = Math.PI * 2;
// A fixed-width character's advance, in parts of the text's size.
const MONO_ADVANCE = 0.6;
// From where a text is put to its baseline, in parts of its size: SVG has no `textBaseline` that
// Android and iOS both follow.
const BASELINES = { alphabetic: 0, middle: 0.35, top: 0.8, bottom: -0.2 };
const ANCHORS = { center: 'middle', right: 'end', end: 'end' };

// What `save` keeps and `restore` brings back.
const STATE = [
  ...['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'globalAlpha', 'font'],
  ...['textAlign', 'textBaseline', 'matrix', 'dash', 'clipped'],
];

const round = (value) => Math.round(value * 100) / 100;
// A direction's cosine and sine: two decimals would tilt a long name.
const round4 = (value) => Math.round(value * 1e4) / 1e4;

const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export class SvgContext {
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
  // The path being made: its text, and where its pen is (in the plan's own units, for `arcTo`).
  path = '';
  pen = null;
  shapes = [];
  clips = [];

  /** What was drawn since the last `clearRect`: the shapes in order, and the clips they name. */
  takeDrawing() {
    return { shapes: this.shapes, clips: this.clips };
  }

  save() {
    this.stack.push(Object.fromEntries(STATE.map((name) => [name, this[name]])));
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

  /** The plan clears its whole canvas: a new drawing starts. */
  clearRect() {
    this.shapes = [];
    this.clips = [];
    this.clipped = null;
  }

  beginPath() {
    this.path = '';
    this.pen = null;
  }

  /** A point as the path's text has it. */
  at(x, y) {
    const m = this.matrix;
    return `${round(m[0] * x + m[2] * y + m[4])} ${round(m[1] * x + m[3] * y + m[5])}`;
  }

  moveTo(x, y) {
    this.path += `M${this.at(x, y)}`;
    this.pen = [x, y];
  }

  lineTo(x, y) {
    this.path += `${this.pen ? 'L' : 'M'}${this.at(x, y)}`;
    this.pen = [x, y];
  }

  closePath() {
    if (this.path) this.path += 'Z';
  }

  rectPath(x, y, width, height) {
    const corners = [this.at(x + width, y), this.at(x + width, y + height), this.at(x, y + height)];
    return `M${this.at(x, y)}L${corners.join('L')}Z`;
  }

  rect(x, y, width, height) {
    this.path += this.rectPath(x, y, width, height);
    this.pen = [x, y];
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
      const first = this.at(x + radius * (cosA - pull * sinA), y + radius * (sinA + pull * cosA));
      const second = this.at(x + radius * (cosB + pull * sinB), y + radius * (sinB - pull * cosB));
      this.pen = [x + radius * cosB, y + radius * sinB];
      this.path += `C${first} ${second} ${this.at(...this.pen)}`;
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

  /**
   * Adds a shape, or joins it to the one before when they are painted alike and joining can't
   * change what is seen (`joins`): the grid's hundreds of dots are then one shape.
   */
  add(shape, d, joins) {
    const last = this.shapes[this.shapes.length - 1];
    if (joins && last?.joins && last.paint === shape.paint) last.d += d;
    else this.shapes.push({ ...shape, d, joins });
  }

  paintFill(d, rule, joins) {
    if (!d) return;
    const { fillStyle: fill, globalAlpha: opacity, clipped: clip } = this;
    const paint = `${fill} ${rule} ${opacity} ${clip}`;
    this.add({ kind: 'fill', paint, fill, rule, opacity, clip }, d, joins && opacity === 1);
  }

  fill(rule = 'nonzero') {
    this.paintFill(this.path, rule, false);
  }

  fillRect(x, y, width, height) {
    this.paintFill(this.rectPath(x, y, width, height), 'nonzero', true);
  }

  paintStroke(d) {
    if (!d) return;
    const { strokeStyle: stroke, lineCap: cap, lineJoin: join, size } = this;
    const { globalAlpha: opacity, clipped: clip } = this;
    const width = round(this.lineWidth * size);
    const dash = this.dash.length ? this.dash.map((value) => round(value * size)) : null;
    const paint = `${stroke} ${width} ${cap} ${join} ${dash} ${opacity} ${clip}`;
    const shape = { kind: 'stroke', paint, stroke, width, cap, join, dash, opacity, clip };
    this.add(shape, d, opacity === 1);
  }

  stroke() {
    this.paintStroke(this.path);
  }

  strokeRect(x, y, width, height) {
    this.paintStroke(this.rectPath(x, y, width, height));
  }

  /** What follows shows only inside the path, and inside the clip there was. */
  clip(rule = 'nonzero') {
    this.clips.push({ d: this.path, rule, inside: this.clipped });
    this.clipped = this.clips.length - 1;
  }

  /** The font's weight and size, and whether it is the lengths' fixed-width face. */
  get face() {
    const { font } = this;
    const [, weight, size] = /^(?:(\d{3}) )?([\d.]+)px/.exec(font) || [];
    return { weight: Number(weight) || 400, size: Number(size) || 10, mono: font.includes('mono') };
  }

  measureText(text) {
    const { weight, size, mono } = this.face;
    const said = String(text);
    return {
      width: mono ? said.length * size * MONO_ADVANCE : figtreeWidth(said, size, weight),
    };
  }

  write(text, x, y, outline) {
    const m = this.matrix;
    const { weight, size, mono } = this.face;
    const scale = this.size;
    const turned = Math.abs(m[1]) > 1e-9 || m[0] < 0;
    const place = [round(m[0] * x + m[2] * y + m[4]), round(m[1] * x + m[3] * y + m[5])];
    const shape = {
      kind: 'text',
      text: String(text),
      x: place[0],
      y: place[1],
      turn: turned ? [round4(m[0] / scale), round4(m[1] / scale)] : null,
      drop: round((BASELINES[this.textBaseline] ?? 0) * size * scale),
      size: round(size * scale),
      weight,
      mono,
      anchor: ANCHORS[this.textAlign] || 'start',
      color: outline ? this.strokeStyle : this.fillStyle,
      outline: outline ? round(this.lineWidth * scale) : 0,
      opacity: this.globalAlpha,
      clip: this.clipped,
    };
    shape.paint = JSON.stringify(shape);
    this.shapes.push(shape);
  }

  fillText(text, x, y) {
    this.write(text, x, y, false);
  }

  strokeText(text, x, y) {
    this.write(text, x, y, true);
  }
}
