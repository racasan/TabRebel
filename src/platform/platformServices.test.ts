import { describe, expect, it } from 'vitest';
import { APP_PAGES, isElectronDesktop } from './platformServices';

describe('Platform services', () => {
  it('exposes all six functional pages in desktop order', () => {
    expect(APP_PAGES.map((page) => page.id)).toEqual([
      'practice', 'library', 'tiny-loops', 'scales', 'chords', 'settings',
    ]);
  });

  it('reports Electron desktop presence accurately', () => {
    expect(isElectronDesktop()).toBe(false);
  });
});
