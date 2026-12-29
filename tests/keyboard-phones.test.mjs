import test from 'node:test';
import assert from 'node:assert/strict';
import { barTopInForm, keyboardOverlap, keyboardTopInWindow } from '../src/keyboard-layout.js';

// Phones as React Native tells of them, from its Android sources, 0.78 to 0.89. `measureInWindow`
// leaves out the status bar up to 0.85, and from 0.86 only in an app that isn't edge to edge; so
// does the window's height from 0.86, with the bar at the bottom. Before, its height depends on the
// phone (`windowWithBars`). The keyboard is told by its top on the screen and its height without the
// bar.

const BAR = 44;

/** @returns what a form is told as the keyboard opens, and where that is on the screen */
function phone({
  screen = 914.3,
  status = 46.1,
  bar = 24,
  keyboard = 341,
  reactNative = 88,
  // The app draws under the phone's bars; React Native may not know (Expo Go).
  edgeToEdge = true,
  knows = edgeToEdge,
  // What there is of the window for the app gets shorter with the keyboard.
  shrinks = false,
  windowWithBars = edgeToEdge,
  // The app's part of the screen, beside another one.
  shared = null,
  // The app's own: above the form, and under it.
  header = 60,
  footer = edgeToEdge ? bar : 0,
}) {
  const top = shared?.top ?? 0;
  const bottom = shared ? shared.top + shared.height : screen;
  const keyboardTop = bottom - bar - keyboard;
  const appTop = top + (edgeToEdge ? 0 : status);
  const appBottom = shrinks ? keyboardTop : bottom - (edgeToEdge ? 0 : bar);
  const form = { y: appTop + header, height: appBottom - footer - appTop - header };
  const isOld = reactNative < 86;
  const leavesOutBars = isOld ? !windowWithBars : !knows;
  const start = top + (isOld || !knows ? status : 0);
  return {
    form: { ...form, y: form.y - start },
    keyboardTop: keyboardTop - start,
    told: {
      platform: 'android',
      end: { height: keyboard, screenY: keyboardTop },
      windowHeight: bottom - top - (leavesOutBars ? status + bar : 0),
      screenHeight: screen,
      statusBar: status,
      reactNative,
      ...(reactNative < 81 ? {} : { edgeToEdge: knows }),
    },
  };
}

const PHONES = {
  'a Pixel 8a in Expo Go': { knows: false },
  'edge to edge': {},
  'edge to edge, three buttons': { bar: 48 },
  'edge to edge, no bar at the bottom': { bar: 0 },
  'edge to edge, 0.83': { reactNative: 83 },
  'edge to edge, 0.83, three buttons': { reactNative: 83, bar: 48 },
  'edge to edge, 0.83, a window without the bars': { reactNative: 83, windowWithBars: false },
  'edge to edge, 0.78, a deep notch': { reactNative: 78, status: 59 },
  'clear of the bars, its window shrinks': { edgeToEdge: false, shrinks: true },
  'clear of the bars, its window stays': { edgeToEdge: false },
  'clear of the bars, 0.78, its window shrinks': {
    reactNative: 78,
    edgeToEdge: false,
    shrinks: true,
  },
  'clear of the bars, 0.78, its window stays': { reactNative: 78, edgeToEdge: false },
  'a small phone': { screen: 640, status: 24, bar: 48, keyboard: 250 },
  'a tall phone, a tall keyboard': { screen: 1010, status: 52, keyboard: 420 },
  'a phone on its side': { screen: 412, status: 24, keyboard: 200 },
  'a tablet with a bar of its own': { screen: 1280, status: 24, bar: 60, keyboard: 420 },
  'an app with something under the form': { footer: 90 },
  'an app whose form ends under the bar': { footer: 0 },
  'the lower of two apps': { shared: { top: 460, height: 454.3 }, status: 0 },
  'the lower of two apps, three buttons': {
    shared: { top: 460, height: 454.3 },
    status: 0,
    bar: 48,
  },
};

for (const [name, of] of Object.entries(PHONES))
  test(`the keyboard's bar stands on the keyboard: ${name}`, () => {
    const { form, keyboardTop, told } = phone(of);
    const top = keyboardTopInWindow(told);
    assert.ok(Math.abs(top - keyboardTop) < 0.01, `its top is ${keyboardTop}, not ${top}`);
    const bar = form.y + barTopInForm(form, top, BAR);
    assert.ok(Math.abs(bar + BAR - keyboardTop) < 0.01);
  });

test('the bar stays where it is when the form gets shorter for the keyboard', () => {
  // The Pixel, 2026-12-29: the app was told the keyboard's height for its bar 60 ms after the
  // keyboard, and the form ended at the keyboard from then on. The bar went up by all of it.
  const { form, told } = phone(PHONES['a Pixel 8a in Expo Go']);
  const top = keyboardTopInWindow(told);
  const shorter = { ...form, height: top - form.y };
  assert.equal(keyboardOverlap(form, top), 341);
  assert.equal(keyboardOverlap(shorter, top), 0);
  assert.equal(barTopInForm(shorter, top, BAR), barTopInForm(form, top, BAR));
});

test('the bar stands at the end of a form that ends above the keyboard', () => {
  assert.equal(barTopInForm({ y: 60, height: 400 }, 503, BAR), 356);
});
