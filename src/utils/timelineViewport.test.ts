import { describe, expect, it } from 'vitest';
import {
  getTimelineRangeFromScroll,
  getTimelineScrollLeft,
  getTimelineViewportWidth,
  getTimelineZoom,
  panTimelineViewport,
  resizeTimelineViewport,
} from './timelineViewport';

describe('timeline viewport range', () => {
  it('pans the whole range without changing its width or leaving the track', () => {
    const range = { start: 0.2, end: 0.5 };
    const moved = panTimelineViewport(range, 0.25);

    expect(moved).toEqual({ start: 0.45, end: 0.75 });
    expect(getTimelineViewportWidth(moved)).toBeCloseTo(0.3);
    expect(panTimelineViewport(range, -1)).toEqual({ start: 0, end: 0.3 });
    expect(panTimelineViewport(range, 1)).toEqual({ start: 0.7, end: 1 });
  });

  it('resizes either edge around the opposite anchored edge', () => {
    const range = { start: 0.2, end: 0.8 };

    expect(resizeTimelineViewport(range, 'start', 0.2, 0.1)).toEqual({
      start: 0.4,
      end: 0.8,
    });
    expect(resizeTimelineViewport(range, 'end', -0.3, 0.1)).toEqual({
      start: 0.2,
      end: 0.5,
    });
    const minimumStartRange = resizeTimelineViewport(range, 'start', 1, 0.1);
    const minimumEndRange = resizeTimelineViewport(range, 'end', -1, 0.1);
    expect(minimumStartRange.start).toBeCloseTo(0.7);
    expect(minimumStartRange.end).toBe(0.8);
    expect(minimumEndRange.start).toBe(0.2);
    expect(minimumEndRange.end).toBeCloseTo(0.3);
  });

  it('derives zoom from the active window ratio', () => {
    expect(getTimelineZoom(0.5, { start: 0, end: 0.5 })).toBe(1);
    expect(getTimelineZoom(0.5, { start: 0.25, end: 0.5 })).toBe(2);
    expect(getTimelineZoom(0.5, { start: 0, end: 1 })).toBe(0.5);
  });

  it('maps between normalized ranges and native scroll positions', () => {
    const range = { start: 0.3, end: 0.7 };
    const scrollLeft = getTimelineScrollLeft(range, 600);

    expect(scrollLeft).toBeCloseTo(300);
    expect(getTimelineRangeFromScroll(range, scrollLeft, 600)).toEqual(range);
    const rangeAtEnd = getTimelineRangeFromScroll(range, 900, 600);
    expect(rangeAtEnd.start).toBeCloseTo(0.6);
    expect(rangeAtEnd.end).toBe(1);
  });
});
