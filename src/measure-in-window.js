import { UIManager, findNodeHandle } from 'react-native';

const TIMEOUT_MS = 500;

/**
 * The window rectangle of a host component or a native tag; null where it can't be told.
 * @returns {Promise<{ x: number, y: number, width: number, height: number } | null>}
 */
export function measureInWindow(target) {
  if (!target) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    const done = (x, y, width, height) => {
      clearTimeout(timer);
      resolve(Number.isFinite(y) && Number.isFinite(height) ? { x, y, width, height } : null);
    };
    try {
      if (typeof target.measureInWindow === 'function') {
        target.measureInWindow(done);
        return;
      }
      const handle = typeof target === 'number' ? target : findNodeHandle(target);
      if (handle == null) {
        done();
        return;
      }
      UIManager.measureInWindow(handle, done);
    } catch {
      done();
    }
  });
}
