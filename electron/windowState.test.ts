import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOW_BOUNDS, normalizeWindowBounds } from './windowState';

const display = { x: 0, y: 0, width: 1920, height: 1080 };

describe('normalizeWindowBounds', () => {
  it('uses safe defaults for missing or malformed state', () => {
    expect(normalizeWindowBounds(null, [display])).toEqual(DEFAULT_WINDOW_BOUNDS);
    expect(normalizeWindowBounds({ width: 'wide', height: -20 }, [display])).toEqual({
      width: 1280,
      height: 650,
      isMaximized: false,
    });
  });

  it('preserves valid visible bounds and maximized state', () => {
    expect(normalizeWindowBounds({ x: 120, y: 80, width: 1400, height: 900, isMaximized: true }, [display])).toEqual({
      x: 120,
      y: 80,
      width: 1400,
      height: 900,
      isMaximized: true,
    });
  });

  it('drops off-screen coordinates and clamps the window to the primary display', () => {
    expect(normalizeWindowBounds({ x: 4000, y: 4000, width: 3000, height: 2000 }, [display])).toEqual({
      width: 1920,
      height: 1080,
      isMaximized: false,
    });
  });

  it('sizes a window for the larger display it was saved on', () => {
    const secondary = { x: 1920, y: 0, width: 3840, height: 2160 };
    expect(normalizeWindowBounds({ x: 2000, y: 50, width: 3000, height: 1900 }, [display, secondary])).toEqual({
      x: 2000,
      y: 50,
      width: 3000,
      height: 1900,
      isMaximized: false,
    });
  });

  it('accepts a window that is visible on a secondary display', () => {
    const secondary = { x: 1920, y: 0, width: 1280, height: 1024 };
    expect(normalizeWindowBounds({ x: 2050, y: 100, width: 1100, height: 800 }, [display, secondary])).toEqual({
      x: 2050,
      y: 100,
      width: 1100,
      height: 800,
      isMaximized: false,
    });
  });
});
