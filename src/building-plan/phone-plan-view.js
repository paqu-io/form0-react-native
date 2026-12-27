/**
 * form0-core's plan view on a phone: it draws into `SvgContext`, and gives each drawing to
 * `listenToDrawing`'s listener (`plan-drawing.jsx`). What it draws and does is core's
 * (`form0-core/building-plan/canvas`).
 *
 * While a finger moves or zooms the view, the picture there is moves with it, which costs a phone
 * nothing, and is drawn again a few times a second and when the finger lifts. Everything else is
 * drawn once a frame: a press or a release changes the plan in several steps.
 */
import { PlanView } from 'form0-core/building-plan/canvas';
import { SvgContext } from './svg-context.js';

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
  constructor({ lessMotion = () => false, ...options }) {
    super(options);
    this.ctx = new SvgContext();
    this.canvas = { width: 0, height: 0 };
    this.asksLessMotion = lessMotion;
    this.showDrawing = null;
    // A frame of its own runs now; the frame that waits to draw.
    this.inFrame = false;
    this.drawFrame = null;
    // The viewport of the picture there is, and when it was drawn.
    this.drawnFor = null;
  }

  // A finger has no cursor, and React Native sends a touch's moves to where it started.
  setCursor() {}
  holdPointer() {}
  releasePointer() {}

  nextFrame(callback) {
    return requestAnimationFrame((time) => {
      this.inFrame = true;
      try {
        callback(time);
      } finally {
        this.inFrame = false;
      }
    });
  }

  cancelFrame(frame) {
    cancelAnimationFrame(frame);
  }

  lessMotion() {
    return this.asksLessMotion();
  }

  destroy() {
    if (this.drawFrame != null) cancelAnimationFrame(this.drawFrame);
    this.drawFrame = null;
    super.destroy();
  }

  setSize(width, height, pixelRatio = 1) {
    this.ctx.ratio = pixelRatio;
    this.drawnFor = null;
    super.setSize(width, height, pixelRatio);
  }

  render() {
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
    // Fingers move the view: nothing on the plan changes.
    if (this.isPanning && drawnFor && Date.now() - drawnFor.time < PICTURE_MS) {
      this.showDrawing?.({ ...drawnFor.drawing, shift: pictureShift(drawnFor, this) });
      return;
    }
    super.render();
    // Held until the move is known (`flushPointerMove`): nothing was drawn.
    if (this.rendersHeld) return;
    if (this.drawFrame != null) cancelAnimationFrame(this.drawFrame);
    this.drawFrame = null;
    const drawing = this.ctx.takeDrawing();
    const { panOffset, zoomLevel } = this;
    this.drawnFor = { drawing, panOffset: { ...panOffset }, zoomLevel, time: Date.now() };
    this.showDrawing?.({ ...drawing, shift: null });
  }

  /**
   * Gives each new drawing to `show`, and the one there is at once. `shift`: where the picture has
   * moved to since it was drawn (`pictureShift`), or null.
   * @param {(drawing: { shapes: object[], clips: object[], shift: object | null }) => void} show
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
