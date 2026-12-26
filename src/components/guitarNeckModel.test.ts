import { describe, expect, it } from 'vitest';
import {
  getAutoFretPage,
  getDoubleFretInlays,
  getFretBoundaryValues,
  getFretInlayPositions,
  getFretPage,
  getFretPositionInWindow,
  getNeckStringRows,
  getScaleMarkers,
  getScaleMarkersForRange,
  getScaleToneNames,
  isFretInWindow,
} from './guitarNeckModel';

describe('getNeckStringRows', () => {
  it('places bass E at the top and high e at the bottom', () => {
    expect(getNeckStringRows()).toEqual([
      { label: 'E', string: 6 },
      { label: 'A', string: 5 },
      { label: 'D', string: 4 },
      { label: 'G', string: 3 },
      { label: 'B', string: 2 },
      { label: 'e', string: 1 },
    ]);
  });
});

describe('getFretInlayPositions', () => {
  it('returns odd-numbered inlay frets for the first octave area', () => {
    expect(getFretInlayPositions()).toEqual([3, 5, 7, 9]);
  });
});

describe('getDoubleFretInlays', () => {
  it('places two 12th-fret dots between the requested string pairs', () => {
    expect(getDoubleFretInlays()).toEqual([
      { fret: 12, upperString: 2, lowerString: 3 },
      { fret: 12, upperString: 4, lowerString: 5 },
    ]);
  });
});

describe('paged fret windows', () => {
  it('keeps fret 12 on the low page and starts the high page at fret 13', () => {
    expect(getFretPage(12)).toBe('low');
    expect(getFretPage(13)).toBe('high');
    expect(getFretPage(24)).toBe('high');
    expect(getFretPage(25)).toBeNull();
    expect(isFretInWindow(12, 'low')).toBe(true);
    expect(isFretInWindow(13, 'low')).toBe(false);
    expect(isFretInWindow(13, 'high')).toBe(true);
  });

  it('uses twelve fixed fret spaces on both pages', () => {
    expect(getFretBoundaryValues('low')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(getFretBoundaryValues('high')).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
    expect(getFretPositionInWindow(1, 'low')).toBe(0.5);
    expect(getFretPositionInWindow(12, 'low')).toBe(11.5);
    expect(getFretPositionInWindow(13, 'high')).toBe(0.5);
    expect(getFretPositionInWindow(24, 'high')).toBe(11.5);
  });

  it('auto-follows one page but stays put for split chords and out-of-range notes', () => {
    expect(getAutoFretPage([{ fret: 15 }], 'low')).toBe('high');
    expect(getAutoFretPage([{ fret: 7 }], 'high')).toBe('low');
    expect(getAutoFretPage([{ fret: 7 }, { fret: 15 }], 'low')).toBe('low');
    expect(getAutoFretPage([{ fret: 7 }, { fret: 15 }], 'high')).toBe('high');
    expect(getAutoFretPage([{ fret: 25 }], 'high')).toBe('high');
  });

  it('uses upper-octave inlays on the high page', () => {
    expect(getFretInlayPositions('high')).toEqual([15, 17, 19, 21]);
    expect(getDoubleFretInlays('high')).toEqual([
      { fret: 24, upperString: 2, lowerString: 3 },
      { fret: 24, upperString: 4, lowerString: 5 },
    ]);
  });
});

describe('getScaleToneNames', () => {
  it('spells the C major scale with natural note names', () => {
    expect(getScaleToneNames('C', 'major')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  });

  it('spells the C minor scale with flat note names', () => {
    expect(getScaleToneNames('C', 'minor')).toEqual(['C', 'D', 'Eb', 'F', 'G', 'Ab', 'Bb']);
  });
});

describe('getScaleMarkers', () => {
  it('places C major scale tones across every string through the 12th fret', () => {
    const markers = getScaleMarkers('C', 'major');

    expect(markers).toContainEqual({ string: 5, fret: 3, note: 'C', isRoot: true });
    expect(markers).toContainEqual({ string: 2, fret: 1, note: 'C', isRoot: true });
    expect(markers).toContainEqual({ string: 6, fret: 1, note: 'F', isRoot: false });
    expect(markers).not.toContainEqual(expect.objectContaining({ string: 6, fret: 2 }));
  });

  it('returns no markers when the scale view is off', () => {
    expect(getScaleMarkers('C', 'off')).toEqual([]);
  });

  it('keeps absolute fret numbers when generating high-page scale markers', () => {
    const markers = getScaleMarkersForRange('C', 'major', 13, 24);

    expect(markers.every((marker) => marker.fret >= 13 && marker.fret <= 24)).toBe(true);
    expect(markers).toContainEqual({ string: 5, fret: 15, note: 'C', isRoot: true });
  });
});
