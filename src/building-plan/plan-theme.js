/**
 * The plan's colours on a phone, from the form's theme: the same mixes as the web's
 * (form0-react `plan-tokens.css.js`), worked out here as React Native has no `color-mix`.
 */
import { DEFAULT_PLAN_THEME } from 'form0-core/building-plan/canvas';

const PLASTER = '#b8894a';

/** `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` or `rgba()` as [red, green, blue, alpha], or null. */
function channels(color) {
  const text = String(color ?? '').trim();
  const hex = /^#([\da-f]{3,8})$/i.exec(text)?.[1];
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length < 6 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const [red, green, blue, alpha = 255] = full.match(/../g).map((pair) => parseInt(pair, 16));
    return [red, green, blue, alpha / 255];
  }
  const parts = /^rgba?\(([^)]+)\)$/i.exec(text)?.[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (!parts || parts.length < 3 || parts.some(Number.isNaN)) return null;
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}

/** `percent` of a colour over another one; a colour written another way stays as it is. */
export function mixColors(color, percent, base) {
  const [over, under] = [channels(color), channels(base)];
  if (!over || !under) return color;
  const share = percent / 100;
  const mixed = [0, 1, 2].map((at) => Math.round(over[at] * share + under[at] * (1 - share)));
  return `rgb(${mixed.join(', ')})`;
}

const fade = (color, percent) => {
  const parts = channels(color);
  return parts ? `rgba(${parts.slice(0, 3).join(', ')}, ${percent / 100})` : color;
};

/**
 * @param {{ color: Record<string, string> }} theme the form's theme (`../theme.js`)
 * @returns {typeof DEFAULT_PLAN_THEME}
 */
export function planThemeOf({ color }) {
  const { foreground, background, primary, section, error, description: muted } = color;
  const wall = mixColors(foreground, 84, background);
  const plaster = mixColors(PLASTER, 55, background);
  const cross = mixColors(foreground, 30, section);
  return Object.freeze({
    ...DEFAULT_PLAN_THEME,
    wall,
    room: background,
    symbol: foreground,
    accent: primary,
    handle: background,
    cross,
    dot: cross,
    label: foreground,
    labelMuted: muted,
    overlay: fade(section, 82),
    error,
    ground: section,
    wallHalf: mixColors(wall, 50, background),
    wallFaint: mixColors(wall, 24, section),
    symbolHalf: mixColors(foreground, 50, background),
    symbolFaint: mixColors(foreground, 24, section),
    labelFaint: cross,
    below: mixColors(muted, 70, background),
    plaster,
    plasterFaint: mixColors(plaster, 35, section),
    keptFill: mixColors(primary, 16, background),
    removedFill: mixColors(error, 13, background),
  });
}
