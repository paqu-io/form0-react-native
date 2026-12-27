import assert from 'node:assert/strict';
import test from 'node:test';
import { SkiaContext } from '../src/building-plan/skia-context.js';
import { SvgContext } from '../src/building-plan/svg-context.js';

/**
 * A Skia that writes down what it is told. Its canvas, like the phone's, is gone once its picture
 * is finished: there a call on it closes the app, here it throws.
 */
function fakeSkia() {
  const calls = [];
  const recorded = (name, into = calls) => (...given) => void into.push([name, ...given]);
  const paint = () => {
    const now = {};
    const set = (name) => (value) => void (now[name] = value);
    return {
      now,
      setAntiAlias() {},
      setStyle: set('style'),
      setColor: set('color'),
      setStrokeWidth: set('width'),
      setStrokeCap: set('cap'),
      setStrokeJoin: set('join'),
      setPathEffect: set('effect'),
    };
  };
  const Skia = {
    Paint: paint,
    Color: () => Float32Array.of(0, 0.5, 1, 1),
    XYWHRect: (x, y, width, height) => ({ x, y, width, height }),
    PathEffect: { MakeDash: (lengths) => ({ lengths }) },
    PathBuilder: {
      Make() {
        let steps = [];
        return {
          reset: () => void (steps = []),
          moveTo: (...at) => void steps.push(['M', ...at]),
          lineTo: (...at) => void steps.push(['L', ...at]),
          cubicTo: (...at) => void steps.push(['C', ...at]),
          close: () => void steps.push(['Z']),
          setFillType() {},
          build: () => [...steps],
        };
      },
    },
    Font: (typeface, size) => ({
      typeface,
      size,
      setEmbolden(bold) {
        this.bold = bold;
      },
      setHinting() {},
      setSubpixel() {},
    }),
    PictureRecorder() {
      let alive = false;
      const own = [];
      const canvas = {};
      ['save', 'restore', 'concat', 'drawPath', 'drawRect', 'drawText', 'clipPath'].forEach(
        (name) => {
          canvas[name] = (...given) => {
            assert.ok(alive, `${name} on a canvas whose picture is finished`);
            own.push([name, ...given.map((one) => (one?.now ? { ...one.now } : one))]);
          };
        }
      );
      return {
        beginRecording: () => ((alive = true), canvas),
        finishRecordingAsPicture() {
          assert.ok(alive, 'a picture finished twice');
          alive = false;
          recorded('picture')(own.length);
          return { drawn: own };
        },
      };
    },
  };
  return { Skia, calls };
}

const face = (weight, mono) => ({ typeface: `${weight} ${mono}`, bold: mono });
const onSkia = (faceOf = face) => new SkiaContext(fakeSkia().Skia, faceOf);
const names = ({ picture }) => picture.drawn.map(([name]) => name);

test('a text measured between two drawings leaves the finished canvas alone', () => {
  const ctx = onSkia();
  const measure = () => {
    ctx.save();
    ctx.font = '600 12px Figtree';
    const { width } = ctx.measureText('Shared wall');
    ctx.restore();
    return width;
  };
  assert.ok(measure() > 0, 'before the first drawing');
  ctx.clearRect();
  ctx.fillRect(0, 0, 10, 10);
  const drawing = ctx.takeDrawing();
  assert.deepEqual(names(drawing), ['drawRect']);
  assert.ok(measure() > 0);
  ctx.beginPath();
  ctx.rect(0, 0, 4, 4);
  ctx.fill();
  ctx.stroke();
  ctx.strokeRect(0, 0, 4, 4);
  ctx.clip();
  ctx.fillText('late', 0, 0);
  assert.equal(ctx.takeDrawing().picture, drawing.picture, 'the same picture until the next one');
  ctx.clearRect();
  ctx.fillText('next', 0, 0);
  assert.deepEqual(names(ctx.takeDrawing()), ['drawText']);
});

test('a drawing left unfinished is finished before the next one starts', () => {
  const { Skia, calls } = fakeSkia();
  const ctx = new SkiaContext(Skia, face);
  ctx.clearRect();
  ctx.fillRect(0, 0, 1, 1);
  ctx.clearRect();
  assert.deepEqual(names(ctx.takeDrawing()), []);
  assert.equal(calls.length, 2);
});

test('a path, its widths and its dashes are in points of the screen, as the SVG drawing has them', () => {
  const draw = (ctx) => {
    ctx.ratio = 2;
    ctx.setTransform(6, 0, 0, 6, 20, 40);
    ctx.clearRect();
    ctx.beginPath();
    ctx.moveTo(1, 2);
    ctx.lineTo(5, 2);
    ctx.arc(5, 4, 2, -Math.PI / 2, 0);
    ctx.closePath();
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    return ctx.takeDrawing();
  };
  const [[, path, pencil]] = draw(onSkia()).picture.drawn;
  const [svg] = draw(new SvgContext()).shapes;
  assert.equal(pencil.width, svg.width);
  assert.deepEqual(pencil.effect.lengths, svg.dash);
  const numbers = path.filter(([step]) => 'MLC'.includes(step)).flatMap(([, ...at]) => at);
  const expected = svg.d.match(/-?[\d.]+/g).map(Number);
  assert.equal(numbers.length, expected.length);
  numbers.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 0.006));
});

test('a clip ends with the save it was made in', () => {
  const ctx = onSkia();
  ctx.clearRect();
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 4, 4);
  ctx.clip('evenodd');
  ctx.fillRect(0, 0, 9, 9);
  ctx.restore();
  // One too many, which a canvas in a browser ignores.
  ctx.restore();
  assert.deepEqual(names(ctx.takeDrawing()), ['save', 'clipPath', 'drawRect', 'restore']);
});

test('a save costs Skia nothing until something is clipped in it, and settings are made once', () => {
  const { Skia } = fakeSkia();
  const set = [];
  const { Paint } = Skia;
  Skia.Paint = () => {
    const paint = Paint();
    const { setColor, setStrokeWidth } = paint;
    paint.setColor = (color) => (set.push('color'), setColor(color));
    paint.setStrokeWidth = (width) => (set.push('width'), setStrokeWidth(width));
    return paint;
  };
  const ctx = new SkiaContext(Skia, face);
  ctx.clearRect();
  for (let at = 0; at < 5; at += 1) {
    ctx.save();
    ctx.translate(at, 0);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1, 0);
    ctx.stroke();
    ctx.restore();
  }
  // Clipped twice in one save, and in one inside it.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 9, 9);
  ctx.clip();
  ctx.clip();
  ctx.save();
  ctx.clip();
  ctx.restore();
  ctx.restore();
  assert.deepEqual(names(ctx.takeDrawing()), [
    ...['drawPath', 'drawPath', 'drawPath', 'drawPath', 'drawPath'],
    ...['save', 'clipPath', 'clipPath', 'save', 'clipPath', 'restore', 'restore'],
  ]);
  assert.deepEqual(set, ['color', 'width']);
});

test('a text is placed by its side and its line, turned with the plan', () => {
  const ctx = onSkia();
  ctx.clearRect();
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('4.00', 50, 20);
  ctx.translate(50, 20);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('4.00', 0, 0);
  const [flat, , turn, turned] = ctx.takeDrawing().picture.drawn;
  const close = (value, wanted) => assert.ok(Math.abs(value - wanted) < 1e-9, `${value}`);
  close(flat[2], 38);
  close(flat[3], 23.5);
  assert.equal(flat[5].typeface, '600 true');
  assert.equal(flat[5].bold, true);
  assert.equal(turn[0], 'concat');
  close(turn[1][3], 1);
  close(turned[2], -12);
  close(turned[3], 3.5);
});

test('texts wait for their typefaces, the lines do not', () => {
  const ctx = onSkia(() => null);
  ctx.clearRect();
  ctx.fillText('Bedroom', 0, 0);
  ctx.fillRect(0, 0, 2, 2);
  assert.deepEqual(names(ctx.takeDrawing()), ['drawRect']);
});
