/**
 * form0-core's plan view on a phone: it draws with Skia (`skia-context.js`), or as SVG in an app
 * without it (`svg-context.js`), and gives each drawing to `listenToDrawing`'s listener
 * (`plan-drawing.jsx`). What it draws and does is core's (`form0-core/building-plan/canvas`).
 *
 * It draws once a frame: a press or a release changes the plan in several steps. As SVG, which is
 * slow, the picture there is moves with the fingers instead, and is drawn again a few times a second
 * and when they lift. A view on a screen hidden under another one draws nothing until it is shown
 * again (`setShown`).
 */
import { PlanView } from 'form0-core/building-plan/canvas';
import { SvgContext } from './svg-context.js';

// A screen's frame at 60 a second, in milliseconds.
const FRAME_MS = 1000 / 60;

// How long a moved picture stands in for a new drawing, in milliseconds: the grid and the names
// catch up with the zoom this often.
const PICTURE_MS = 180;

/** Where a picture drawn for one viewport goes in another: scaled by `scale`, then moved. */
export function pictureShift(drawn, view) {
  const scale = view.zoomLevel / drawn.zoomLevel;
  return {
    scale,
    x: view.panOffset.x - drawn.panOffset.x * scale,
    y: view.panOffset.y - drawn.panOffset.y * scale,
  };
}

export class PhonePlanView extends PlanView {
  /**
   * @param {object} options core's `PlanView`'s, and
   * @param {() => boolean} [options.lessMotion]
   * @param {object | null} [options.context] what it draws on, without one as SVG
   */
  constructor({ lessMotion = () => false, context = null, ...options }) {
    super(options);
    this.ctx = context || new SvgContext();
    this.movesPicture = !context;
    this.canvas = { width: 0, height: 0 };
    this.asksLessMotion = lessMotion;
    this.showDrawing = null;
    // A frame of its own runs now; the frame that waits to draw.
    this.inFrame = false;
    this.drawFrame = null;
    // How long a drag's last step took, in milliseconds.
    this.stepMs = 0;
    // The viewport of the picture there is, and when it was drawn.
    this.drawnFor = null;
    // Hidden under another screen, and with something new to draw.
    this.hidden = false;
    this.drawsLate = false;
  }

  // A finger has no cursor, and React Native sends a touch's moves to where it started.
  setCursor() {}
  holdPointer() {}
  releasePointer() {}

  nextFrame(callback) {
    return requestAnimationFrame((time) => this.runFrame(() => callback(time)));
  }

  runFrame(callback) {
    this.inFrame = true;
    try {
      callback();
    } finally {
      this.inFrame = false;
    }
  }

  /**
   * After a drag's step longer than a frame, the next one starts as soon as JavaScript is free,
   * React's own work done: waiting for the screen's next frame as well made every step of a large
   * plan up to 17 ms longer. The frame still starts it if it comes first.
   */
  nextStep(callback) {
    const waits = { idle: null, frame: null };
    const run = () => {
      this.cancelFrame(waits);
      const from = Date.now();
      this.runFrame(callback);
      this.stepMs = Date.now() - from;
    };
    if (this.stepMs > FRAME_MS && globalThis.requestIdleCallback)
      waits.idle = requestIdleCallback(run);
    waits.frame = requestAnimationFrame(run);
    return waits;
  }

  /** `waits`: what `nextFrame` or `nextStep` returned. */
  cancelFrame(waits) {
    if (waits?.idle != null) cancelIdleCallback(waits.idle);
    cancelAnimationFrame(waits?.frame ?? waits);
  }

  lessMotion() {
    return this.asksLessMotion();
  }

  destroy() {
    if (this.drawFrame != null) cancelAnimationFrame(this.drawFrame);
    this.drawFrame = null;
    // What still asks for a drawing gets none.
    this.hidden = true;
    super.destroy();
  }

  setSize(width, height, pixelRatio = 1) {
    this.ctx.ratio = pixelRatio;
    this.drawnFor = null;
    super.setSize(width, height, pixelRatio);
  }

  /** Whether its screen is the one on top; shown again, what changed meanwhile is drawn. */
  setShown(shown) {
    this.hidden = !shown;
    if (!shown) return;
    // iOS takes the native views of a hidden screen away: Skia's new one has no picture yet.
    if (!this.drawsLate) return void (this.movesPicture || this.showAgain());
    this.drawsLate = false;
    this.render();
  }

  showAgain() {
    if (this.drawnFor) this.showDrawing?.({ ...this.drawnFor.drawing, shift: null });
  }

  render() {
    if (this.hidden) {
      this.drawsLate = true;
      return;
    }
    // A drag's step draws in its own frame; all else that changes before the next one, together.
    if (this.inFrame) this.draw();
    else
      this.drawFrame ??= requestAnimationFrame(() => {
        this.drawFrame = null;
        this.draw();
      });
  }

  draw() {
    const { drawnFor } = this;
    // Fingers move the view, or it glides: nothing on the plan changes. Front, a few shapes,
    // and 3D's names are drawn each time.
    const onPlan = this.movesPicture && !this.frontShown() && !this.view3dDrawn();
    const moves = onPlan && (this.isPanning || this.viewMotion);
    if (moves && drawnFor && Date.now() - drawnFor.time < PICTURE_MS) {
      this.showDrawing?.({ ...drawnFor.drawing, shift: pictureShift(drawnFor, this) });
      return;
    }
    super.render();
    // Held until the move is known (`flushPointerMove`), or it has no size yet: nothing was drawn.
    if (this.rendersHeld || this.viewWidth === undefined) return;
    if (this.drawFrame != null) cancelAnimationFrame(this.drawFrame);
    this.drawFrame = null;
    const drawing = this.ctx.takeDrawing();
    const { panOffset, zoomLevel } = this;
    this.drawnFor = { drawing, panOffset: { ...panOffset }, zoomLevel, time: Date.now() };
    this.showDrawing?.({ ...drawing, shift: null });
  }

  /**
   * Gives each new drawing to `show`, and the one there is at once. `shift`: where the picture has
   * moved to since it was drawn (`pictureShift`), or null; `picture`: Skia's.
   * @param {(drawing: { picture: object } | { shapes: object[], clips: object[],
   *   shift: object | null }) => void} show
   * @returns {() => void} stops
   */
  listenToDrawing(show) {
    this.showDrawing = show;
    show({ ...this.ctx.takeDrawing(), shift: null });
    return () => {
      if (this.showDrawing === show) this.showDrawing = null;
    };
  }
}
