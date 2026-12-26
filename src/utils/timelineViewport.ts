export interface TimelineViewportRange {
  start: number;
  end: number;
}

export type TimelineViewportEdge = 'start' | 'end';

const FULL_RANGE: TimelineViewportRange = { start: 0, end: 1 };

export function getTimelineViewportWidth(range: TimelineViewportRange): number {
  return Math.max(0, range.end - range.start);
}

export function panTimelineViewport(
  range: TimelineViewportRange,
  delta: number,
): TimelineViewportRange {
  const width = getTimelineViewportWidth(range);
  if (width >= 1) return FULL_RANGE;

  const start = clamp(range.start + delta, 0, 1 - width);
  return { start, end: start + width };
}

export function resizeTimelineViewport(
  range: TimelineViewportRange,
  edge: TimelineViewportEdge,
  delta: number,
  minimumWidth: number,
): TimelineViewportRange {
  const clampedMinimumWidth = clamp(minimumWidth, 0, 1);
  if (edge === 'start') {
    return {
      start: clamp(range.start + delta, 0, range.end - clampedMinimumWidth),
      end: range.end,
    };
  }

  return {
    start: range.start,
    end: clamp(range.end + delta, range.start + clampedMinimumWidth, 1),
  };
}

export function getTimelineZoom(
  baselineViewportWidth: number,
  range: TimelineViewportRange,
): number {
  const width = getTimelineViewportWidth(range);
  if (width <= 0) return 1;
  return clamp(baselineViewportWidth, Number.EPSILON, 1) / width;
}

export function getTimelineScrollLeft(
  range: TimelineViewportRange,
  maximumScrollLeft: number,
): number {
  const width = getTimelineViewportWidth(range);
  if (maximumScrollLeft <= 0 || width >= 1) return 0;
  return clamp(range.start / (1 - width), 0, 1) * maximumScrollLeft;
}

export function getTimelineRangeFromScroll(
  range: TimelineViewportRange,
  scrollLeft: number,
  maximumScrollLeft: number,
): TimelineViewportRange {
  const width = getTimelineViewportWidth(range);
  if (maximumScrollLeft <= 0 || width >= 1) return { start: 0, end: width };

  const start = clamp(scrollLeft / maximumScrollLeft, 0, 1) * (1 - width);
  return { start, end: start + width };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
