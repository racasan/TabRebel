import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TimelineViewportRange } from '../utils/timelineViewport';
import { TimelineViewportNavigator } from './TimelineViewportNavigator';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function NavigatorHarness({ onResize }: { onResize?: () => void } = {}) {
  const [range, setRange] = useState<TimelineViewportRange>({ start: 0.2, end: 0.6 });
  return (
    <TimelineViewportNavigator
      minimumWidth={0.1}
      range={range}
      step={0.1}
      onChange={setRange}
      onResize={onResize}
    />
  );
}

describe('TimelineViewportNavigator', () => {
  it('exposes separate accessible pan and resize controls', () => {
    const markup = renderToStaticMarkup(
      <TimelineViewportNavigator
        minimumWidth={0.1}
        range={{ start: 0.2, end: 0.6 }}
        step={0.1}
        onChange={() => undefined}
      />,
    );

    expect(markup).toContain('aria-label="Tab timeline pan and zoom"');
    expect(markup).toContain('aria-label="Pan visible tab timeline"');
    expect(markup).toContain('aria-label="Resize visible timeline from the left"');
    expect(markup).toContain('aria-label="Resize visible timeline from the right"');
  });

  it('supports keyboard panning while preserving the visible width', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<NavigatorHarness />));

    const panControl = container.querySelector<HTMLElement>('[aria-label="Pan visible tab timeline"]');
    expect(panControl?.getAttribute('aria-valuetext')).toBe('Visible window from 20% to 60%');

    act(() => panControl?.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      key: 'ArrowRight',
    })));

    expect(panControl?.getAttribute('aria-valuetext')).toBe('Visible window from 30% to 70%');
    act(() => root.unmount());
  });

  it('supports keyboard zooming from either anchored edge', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<NavigatorHarness />));

    const leftHandle = container.querySelector<HTMLElement>('[aria-label="Resize visible timeline from the left"]');
    const rightHandle = container.querySelector<HTMLElement>('[aria-label="Resize visible timeline from the right"]');

    act(() => leftHandle?.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      key: 'ArrowRight',
    })));
    expect(leftHandle?.getAttribute('aria-valuenow')).toBe('30');

    act(() => rightHandle?.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      key: 'ArrowRight',
    })));
    expect(rightHandle?.getAttribute('aria-valuenow')).toBe('70');
    act(() => root.unmount());
  });

  it('pans and resizes through pointer dragging and allows dragging back to the starting position', () => {
    const onResize = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<NavigatorHarness onResize={onResize} />));

    const track = container.querySelector<HTMLElement>('.timeline-viewport-track');
    const panControl = container.querySelector<HTMLElement>('[aria-label="Pan visible tab timeline"]');
    const leftHandle = container.querySelector<HTMLElement>('[aria-label="Resize visible timeline from the left"]');
    if (!track || !panControl || !leftHandle) throw new Error('Navigator controls did not render.');

    Object.defineProperty(track, 'getBoundingClientRect', {
      value: () => ({ width: 1000 }),
    });
    for (const control of [panControl, leftHandle]) {
      Object.defineProperties(control, {
        setPointerCapture: { value: () => undefined },
        hasPointerCapture: { value: () => false },
      });
    }

    act(() => {
      panControl.dispatchEvent(pointerEvent('pointerdown', 100));
      panControl.dispatchEvent(pointerEvent('pointermove', 200));
    });
    expect(panControl.getAttribute('aria-valuetext')).toBe('Visible window from 30% to 70%');
    expect(onResize).not.toHaveBeenCalled();

    act(() => {
      leftHandle.dispatchEvent(pointerEvent('pointerdown', 300));
      leftHandle.dispatchEvent(pointerEvent('pointermove', 400));
      leftHandle.dispatchEvent(pointerEvent('pointermove', 450));
      leftHandle.dispatchEvent(pointerEvent('pointermove', 300));
      leftHandle.dispatchEvent(pointerEvent('pointerup', 300));
    });
    expect(panControl.getAttribute('aria-valuetext')).toBe('Visible window from 30% to 70%');
    expect(onResize).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });

  it('reports handle movement without treating center panning or no-op edge keys as a resize', () => {
    const onResize = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(
      <TimelineViewportNavigator
        minimumWidth={0.1}
        range={{ start: 0, end: 0.6 }}
        step={0.1}
        onChange={() => undefined}
        onResize={onResize}
      />,
    ));

    const panControl = container.querySelector<HTMLElement>('[aria-label="Pan visible tab timeline"]');
    const leftHandle = container.querySelector<HTMLElement>('[aria-label="Resize visible timeline from the left"]');

    act(() => panControl?.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      key: 'ArrowRight',
    })));
    expect(onResize).not.toHaveBeenCalled();

    act(() => leftHandle?.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      key: 'Home',
    })));
    expect(onResize).not.toHaveBeenCalled();

    act(() => leftHandle?.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      key: 'ArrowRight',
    })));
    expect(onResize).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });
});

function pointerEvent(type: string, clientX: number): Event {
  const event = new MouseEvent(type, { bubbles: true, clientX });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  return event;
}
