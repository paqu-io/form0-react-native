/**
 * Skia (`@shopify/react-native-skia`), which draws the plan. In an app built without its native part
 * the plan is drawn as SVG, much slower, and a warning says so. It is looked for when the first plan
 * opens, not with the form.
 */
import { Image, Platform } from 'react-native';
import { FORM0_FONT_FAMILY_BY_WEIGHT, form0Fonts } from '../fonts.js';
import { SkiaContext } from './skia-context.js';

// The lengths' face: digits of one width.
const MONO = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
// Android has it in one weight, which Skia then thickens, as a browser does.
const THICKENED = Platform.OS !== 'ios';
const PLAIN = Platform.OS === 'ios' ? 'Helvetica' : 'sans-serif';

let skia;

function find() {
  // A browser has it only once its own part has been loaded.
  if (Platform.OS === 'web' && !globalThis.CanvasKit) return null;
  try {
    const { Skia, SkiaPictureView } = require('@shopify/react-native-skia');
    // One before 2.6 draws paths another way.
    if (!Skia?.PathBuilder || !SkiaPictureView || !globalThis.SkiaViewApi) return null;
    return { Skia, SkiaPictureView, faces: null, mono: null, loading: null };
  } catch {
    return null;
  }
}

/** `{ SkiaPictureView }`, or null when the app has no Skia. */
export function planSkia() {
  if (skia !== undefined) return skia;
  skia = find();
  if (!skia && Platform.OS !== 'web')
    console.warn(
      'form0: the building plan is drawn as SVG, which is slow. Install @shopify/react-native-skia ' +
        '2.6 or newer and build the app again.'
    );
  return skia;
}

function systemFace(family, weight) {
  try {
    const style = { weight, width: 5, slant: 0 };
    return skia.Skia.FontMgr.System().matchFamilyStyle(family, style);
  } catch {
    // Skia's own.
    return undefined;
  }
}

async function ownFace(weight) {
  const source = form0Fonts[FORM0_FONT_FAMILY_BY_WEIGHT[weight]];
  try {
    // A browser's bundler gives the address itself.
    const uri = typeof source === 'string' ? source : Image.resolveAssetSource(source).uri;
    const data = await skia.Skia.Data.fromURI(uri);
    const typeface = skia.Skia.Typeface.MakeFreeTypeFaceFromData(data);
    if (typeface) return typeface;
  } catch {
    // The system's own stands in for it.
  }
  return systemFace(PLAIN, weight);
}

/** The typefaces, once: resolves when texts can be drawn. */
function loadFaces() {
  skia.loading ??= Promise.all([400, 500, 600, 700].map(ownFace)).then(
    ([regular, medium, semibold, bold]) => {
      const mono = systemFace(MONO, 700);
      // A family that isn't there comes back without letters.
      const known = Boolean(mono) && skia.Skia.Font(mono, 12).getTextWidth('0') > 0;
      skia.faces = { 400: regular, 500: medium, 600: semibold, 700: bold };
      skia.mono = known ? { typeface: mono, bold: THICKENED } : { typeface: bold, bold: false };
    }
  );
  return skia.loading;
}

const faceOf = (weight, mono) => {
  const { faces } = skia;
  if (!faces) return null;
  return mono ? skia.mono : { typeface: faces[weight] || faces[400], bold: false };
};

/**
 * What a plan's view draws on.
 * @param {() => void} drawAgain called once the texts can be drawn
 * @returns {SkiaContext | null} null: as SVG
 */
export function skiaContext(drawAgain) {
  if (!planSkia()) return null;
  if (!skia.faces) loadFaces().then(drawAgain);
  return new SkiaContext(skia.Skia, faceOf);
}
