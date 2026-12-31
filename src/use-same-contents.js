import { useRef } from 'react';

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

/** Plain objects and lists by what they hold; anything else, such as a File, by identity. */
export function sameContents(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, index) => sameContents(item, b[index]));
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) => Object.prototype.hasOwnProperty.call(b, key) && sameContents(a[key], b[key])
    )
  );
}

/**
 * The given value, or the one from an earlier render while the two hold the same. An application
 * that writes `overrideValues={{ … }}` in place gives another object at each render.
 */
export function useSameContents(value) {
  const kept = useRef(value);
  if (!sameContents(kept.current, value)) kept.current = value;
  return kept.current;
}
