/**
 * The plan drawn by Skia (`@shopify/react-native-skia`), on the phone's graphics chip: each call of
 * form0-core's plan goes to a Skia picture. A whole drawing is quick enough to be made again at
 * every step of a zoom, so names, lengths and lines keep their size on screen.
 *
 * Skia's canvas is gone once its picture is finished, and a call on it then closes the app. The
 * plan also measures texts between two drawings, in a `save` and `restore` of its own: `sheet` is
 * there only during a drawing, and nothing else may keep it.
 *
 * Each call to Skia costs a phone more than the work here, so one is made only for what changed: a
 * paint's settings, a `save` once something is clipped in it.
 */
import { BASELINES, PlanContext } from './plan-context.js';

const CAPS = { butt: 0, round: 1, square: 2 };
const JOINS = { miter: 0, round: 1, bevel: 2 };
const STROKE = 1;
const [WINDING, EVEN_ODD] = [0, 1];
const INTERSECT = 1;
const NO_HINTING = 0;
const SHARES = { center: 0.5, right: 1, end: 1 };
// Further than any screen: what Skia needs to know of a picture's size, in points.
const REACH = { x: -20, y: -20, width: 4000, height: 4000 };
// Sizes and dashes can follow the zoom: what is kept for them starts again past this many.
const KEPT = 300;

/** Sets a paint, but for what it is set to already. */
const setterOf = (paint) => {
  const now = {};
  return (name, value) => {
    if (now[name] === value) return;
    now[name] = value;
    paint[name](value);
  };
};

export class SkiaContext extends PlanContext {
  sheet = null;
  picture = null;
  colors = new Map();
  fonts = new Map();
  dashes = new Map();

  /**
   * @param {object} Skia the library's API
   * @param {(weight: number, mono: boolean) => { typeface: object, bold: boolean } | null} faceOf
   *   null while the typefaces are on their way: its texts are left out of the drawing
   */
  constructor(Skia, faceOf) {
    super();
    this.Skia = Skia;
    this.faceOf = faceOf;
    this.fillPaint = Skia.Paint();
    this.strokePaint = Skia.Paint();
    this.fillPaint.setAntiAlias(true);
    this.strokePaint.setAntiAlias(true);
    this.strokePaint.setStyle(STROKE);
    this.setFill = setterOf(this.fillPaint);
    this.setStroke = setterOf(this.strokePaint);
    this.startPath();
  }

  /** The picture of what was drawn since the last `clearRect`; asked again, the same one. */
  takeDrawing() {
    if (this.sheet) this.picture = this.recorder.finishRecordingAsPicture();
    this.sheet = this.recorder = null;
    return { picture: this.picture };
  }

  /** The plan clears its whole canvas: a new drawing starts. */
  clearRect() {
    if (this.sheet) this.takeDrawing();
    this.clipped = null;
    this.recorder = this.Skia.PictureRecorder();
    this.sheet = this.recorder.beginRecording(REACH);
  }

  restore() {
    const { clipped } = this;
    super.restore();
    if (this.clipped !== clipped) this.sheet?.restore();
  }

  startPath() {
    this.path = this.Skia.PathBuilder.Make();
    this.rule = WINDING;
    this.built = null;
  }

  beginPath() {
    this.path.reset();
    this.rule = WINDING;
    this.built = null;
    this.pen = null;
  }

  moveTo(x, y) {
    const m = this.matrix;
    this.built = null;
    this.path.moveTo(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    this.pen = [x, y];
  }

  lineTo(x, y) {
    if (!this.pen) return this.moveTo(x, y);
    const m = this.matrix;
    this.built = null;
    this.path.lineTo(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    this.pen = [x, y];
  }

  closePath() {
    if (!this.pen) return;
    this.built = null;
    this.path.close();
  }

  curveTo(x1, y1, x2, y2, x, y) {
    const m = this.matrix;
    const across = (px, py) => m[0] * px + m[2] * py + m[4];
    const down = (px, py) => m[1] * px + m[3] * py + m[5];
    this.built = null;
    this.path.cubicTo(
      ...[across(x1, y1), down(x1, y1), across(x2, y2), down(x2, y2), across(x, y), down(x, y)]
    );
  }

  rect(x, y, width, height) {
    this.moveTo(x, y);
    this.lineTo(x + width, y);
    this.lineTo(x + width, y + height);
    this.lineTo(x, y + height);
    this.path.close();
    this.pen = [x, y];
  }

  kept(map, key, make) {
    let value = map.get(key);
    if (value === undefined) {
      if (map.size > KEPT) map.clear();
      map.set(key, (value = make()));
    }
    return value;
  }

  colorOf(color) {
    const { globalAlpha } = this;
    return this.kept(this.colors, `${color}|${globalAlpha}`, () => {
      const [red, green, blue, alpha] = this.Skia.Color(color);
      return Float32Array.of(red, green, blue, alpha * globalAlpha);
    });
  }

  /** The path so far, as Skia draws it. */
  pathFor(rule = 'nonzero') {
    const type = rule === 'evenodd' ? EVEN_ODD : WINDING;
    if (type !== this.rule) {
      this.path.setFillType(type);
      this.rule = type;
      this.built = null;
    }
    this.built ??= this.path.build();
    return this.built;
  }

  fill(rule = 'nonzero') {
    if (!this.sheet) return;
    this.setFill('setColor', this.colorOf(this.fillStyle));
    this.sheet.drawPath(this.pathFor(rule), this.fillPaint);
  }

  // The plan fills rectangles only where nothing is turned: its ground, the grid's marks.
  fillRect(x, y, width, height) {
    if (!this.sheet) return;
    const m = this.matrix;
    const [left, top] = [m[0] * x + m[4], m[3] * y + m[5]];
    this.setFill('setColor', this.colorOf(this.fillStyle));
    const box = this.Skia.XYWHRect(left, top, m[0] * width, m[3] * height);
    this.sheet.drawRect(box, this.fillPaint);
  }

  /** The stroke's paint as it is now. */
  pencil() {
    const { size, dash } = this;
    this.setStroke('setColor', this.colorOf(this.strokeStyle));
    this.setStroke('setStrokeWidth', this.lineWidth * size);
    this.setStroke('setStrokeCap', CAPS[this.lineCap]);
    this.setStroke('setStrokeJoin', JOINS[this.lineJoin]);
    const lengths = dash.map((value) => value * size);
    const dashed = () => this.Skia.PathEffect.MakeDash(lengths, 0);
    const effect = dash.length ? this.kept(this.dashes, lengths.join(), dashed) : null;
    this.setStroke('setPathEffect', effect);
    return this.strokePaint;
  }

  stroke() {
    if (!this.sheet) return;
    this.sheet.drawPath(this.pathFor(), this.pencil());
  }

  strokeRect(x, y, width, height) {
    const { path, rule, built, pen } = this;
    this.startPath();
    this.rect(x, y, width, height);
    this.stroke();
    Object.assign(this, { path, rule, built, pen });
  }

  /** What follows shows only inside the path, until the `restore`. */
  clip(rule = 'nonzero') {
    if (!this.sheet) return;
    const { clipped = null } = this.stack.at(-1) || {};
    if (this.stack.length && clipped === this.clipped) this.sheet.save();
    this.clipped = (this.clipped || 0) + 1;
    this.sheet.clipPath(this.pathFor(rule), INTERSECT, true);
  }

  fontOf(size) {
    const { weight, mono } = this.face;
    const face = this.faceOf(weight, mono);
    if (!face) return null;
    return this.kept(this.fonts, `${weight} ${mono} ${size.toFixed(2)}`, () => {
      const font = this.Skia.Font(face.typeface, size);
      font.setEmbolden(face.bold);
      // Hinted, letters jump by whole pixels while the plan moves.
      font.setHinting(NO_HINTING);
      font.setSubpixel(true);
      return font;
    });
  }

  write(text, x, y, outline) {
    if (!this.sheet) return;
    const m = this.matrix;
    const scale = this.size;
    const size = this.face.size * scale;
    const font = this.fontOf(size);
    if (!font) return;
    const said = String(text);
    const left = -this.measureText(said).width * scale * (SHARES[this.textAlign] ?? 0);
    const drop = (BASELINES[this.textBaseline] ?? 0) * size;
    const [atX, atY] = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    let paint = this.fillPaint;
    if (outline) paint = this.pencil();
    else this.setFill('setColor', this.colorOf(this.fillStyle));
    const [cos, sin] = [m[0] / scale, m[1] / scale];
    if (Math.abs(sin) < 1e-9 && cos > 0) {
      this.sheet.drawText(said, atX + left, atY + drop, paint, font);
      return;
    }
    this.sheet.save();
    this.sheet.concat([cos, -sin, atX, sin, cos, atY, 0, 0, 1]);
    this.sheet.drawText(said, left, drop, paint, font);
    this.sheet.restore();
  }
}
