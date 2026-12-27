/**
 * The plan's drawing kept as a list of SVG shapes (`plan-drawing.jsx` shows them), for an app
 * without Skia. Every coordinate is final, so a shape that didn't change is the same text as in the
 * drawing before.
 */
import { BASELINES, PlanContext } from './plan-context.js';

const ANCHORS = { center: 'middle', right: 'end', end: 'end' };

const round = (value) => Math.round(value * 100) / 100;
// A direction's cosine and sine: two decimals would tilt a long name.
const round4 = (value) => Math.round(value * 1e4) / 1e4;

export class SvgContext extends PlanContext {
  // The path being made, its text.
  path = '';
  shapes = [];
  clips = [];

  /** What was drawn since the last `clearRect`: the shapes in order, and the clips they name. */
  takeDrawing() {
    return { shapes: this.shapes, clips: this.clips };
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

  curveTo(x1, y1, x2, y2, x, y) {
    this.path += `C${this.at(x1, y1)} ${this.at(x2, y2)} ${this.at(x, y)}`;
  }

  rectPath(x, y, width, height) {
    const corners = [this.at(x + width, y), this.at(x + width, y + height), this.at(x, y + height)];
    return `M${this.at(x, y)}L${corners.join('L')}Z`;
  }

  rect(x, y, width, height) {
    this.path += this.rectPath(x, y, width, height);
    this.pen = [x, y];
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
}
