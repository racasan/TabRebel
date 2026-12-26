import {
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  panTimelineViewport,
  resizeTimelineViewport,
  type TimelineViewportEdge,
  type TimelineViewportRange,
} from '../utils/timelineViewport';

export interface TimelineViewportNavigatorProps {
  minimumWidth: number;
  range: TimelineViewportRange;
  step: number;
  onChange: (range: TimelineViewportRange) => void;
  onResize?: () => void;
}

type DragMode = 'pan' | TimelineViewportEdge;

interface ActiveDrag {
  hasResized: boolean;
  initialRange: TimelineViewportRange;
  lastRange: TimelineViewportRange;
  mode: DragMode;
  pointerId: number;
  startX: number;
  trackWidth: number;
}

export function TimelineViewportNavigator({
  minimumWidth,
  range,
  step,
  onChange,
  onResize,
}: TimelineViewportNavigatorProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const startPercent = range.start * 100;
  const endPercent = range.end * 100;
  const centerPercent = ((range.start + range.end) / 2) * 100;

  function beginDrag(mode: DragMode, event: PointerEvent<HTMLElement>) {
    const track = trackRef.current;
    if (!track) return;

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      hasResized: false,
      initialRange: range,
      lastRange: range,
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      trackWidth: Math.max(1, track.getBoundingClientRect().width),
    };
  }

  function continueDrag(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const delta = (event.clientX - drag.startX) / drag.trackWidth;
    if (drag.mode === 'pan') {
      const nextRange = panTimelineViewport(drag.initialRange, delta);
      if (
        nextRange.start === drag.lastRange.start &&
        nextRange.end === drag.lastRange.end
      ) {
        return;
      }
      drag.lastRange = nextRange;
      onChange(nextRange);
      return;
    }

    const nextRange = resizeTimelineViewport(
      drag.initialRange,
      drag.mode,
      delta,
      minimumWidth,
    );
    if (
      nextRange.start === drag.lastRange.start &&
      nextRange.end === drag.lastRange.end
    ) {
      return;
    }
    drag.lastRange = nextRange;
    if (!drag.hasResized) {
      drag.hasResized = true;
      onResize?.();
    }
    onChange(nextRange);
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handlePanKeyDown(event: KeyboardEvent<HTMLElement>) {
    let nextRange: TimelineViewportRange | null = null;
    if (event.key === 'ArrowLeft') nextRange = panTimelineViewport(range, -step);
    if (event.key === 'ArrowRight') nextRange = panTimelineViewport(range, step);
    if (event.key === 'PageUp') nextRange = panTimelineViewport(range, -step * 10);
    if (event.key === 'PageDown') nextRange = panTimelineViewport(range, step * 10);
    if (event.key === 'Home') nextRange = panTimelineViewport(range, -1);
    if (event.key === 'End') nextRange = panTimelineViewport(range, 1);
    applyKeyboardRange(event, nextRange, range, onChange);
  }

  function handleEdgeKeyDown(edge: TimelineViewportEdge, event: KeyboardEvent<HTMLElement>) {
    let delta = 0;
    if (event.key === 'ArrowLeft') delta = -step;
    if (event.key === 'ArrowRight') delta = step;
    if (event.key === 'PageUp') delta = -step * 10;
    if (event.key === 'PageDown') delta = step * 10;

    let nextRange: TimelineViewportRange | null = delta === 0
      ? null
      : resizeTimelineViewport(range, edge, delta, minimumWidth);
    if (event.key === 'Home') {
      nextRange = resizeTimelineViewport(range, edge, -1, minimumWidth);
    }
    if (event.key === 'End') {
      nextRange = resizeTimelineViewport(range, edge, 1, minimumWidth);
    }
    applyKeyboardRange(event, nextRange, range, onChange, onResize);
  }

  return (
    <div className="timeline-viewport-navigator" aria-label="Tab timeline pan and zoom">
      <div className="timeline-viewport-track" ref={trackRef}>
        <div
          aria-label="Pan visible tab timeline"
          aria-orientation="horizontal"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(centerPercent)}
          aria-valuetext={`Visible window from ${Math.round(startPercent)}% to ${Math.round(endPercent)}%`}
          className="timeline-viewport-window"
          onKeyDown={handlePanKeyDown}
          onPointerCancel={finishDrag}
          onPointerDown={(event) => beginDrag('pan', event)}
          onPointerMove={continueDrag}
          onPointerUp={finishDrag}
          role="scrollbar"
          style={{
            '--timeline-window-start': `${startPercent}%`,
            '--timeline-window-width': `${endPercent - startPercent}%`,
          } as CSSProperties}
          tabIndex={0}
        >
          <span
            aria-label="Resize visible timeline from the left"
            aria-orientation="horizontal"
            aria-valuemax={Math.round((range.end - minimumWidth) * 100)}
            aria-valuemin={0}
            aria-valuenow={Math.round(startPercent)}
            className="timeline-viewport-handle start"
            onKeyDown={(event) => handleEdgeKeyDown('start', event)}
            onPointerCancel={finishDrag}
            onPointerDown={(event) => beginDrag('start', event)}
            onPointerMove={continueDrag}
            onPointerUp={finishDrag}
            role="slider"
            tabIndex={0}
          />
          <span className="timeline-viewport-grab-area" aria-hidden="true" />
          <span
            aria-label="Resize visible timeline from the right"
            aria-orientation="horizontal"
            aria-valuemax={100}
            aria-valuemin={Math.round((range.start + minimumWidth) * 100)}
            aria-valuenow={Math.round(endPercent)}
            className="timeline-viewport-handle end"
            onKeyDown={(event) => handleEdgeKeyDown('end', event)}
            onPointerCancel={finishDrag}
            onPointerDown={(event) => beginDrag('end', event)}
            onPointerMove={continueDrag}
            onPointerUp={finishDrag}
            role="slider"
            tabIndex={0}
          />
        </div>
      </div>
    </div>
  );
}

function applyKeyboardRange(
  event: KeyboardEvent<HTMLElement>,
  nextRange: TimelineViewportRange | null,
  currentRange: TimelineViewportRange,
  onChange: (range: TimelineViewportRange) => void,
  onApply?: () => void,
) {
  if (!nextRange) return;
  event.preventDefault();
  event.stopPropagation();
  if (
    nextRange.start === currentRange.start &&
    nextRange.end === currentRange.end
  ) {
    return;
  }
  onApply?.();
  onChange(nextRange);
}
