import { Profiler, act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { TabNoteEvent } from '../types/tab';
import { GuitarNeckModule } from './GuitarNeckModule';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function note(id: string, fret: number): TabNoteEvent {
  return {
    id,
    trackId: 'track-1',
    string: 1,
    fret,
    startMs: fret * 100,
    durationMs: 500,
    sourceLine: 0,
    sourceColumn: fret,
  };
}

describe('GuitarNeckModule render isolation', () => {
  it('preserves its static board while active playback markers change', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const renderNeck = (activeNotes: TabNoteEvent[]) => (
      <GuitarNeckModule
        activeNotes={activeNotes}
        orientation="player"
        scaleRoot="C"
        scaleType="off"
        onNeckOrientationChange={vi.fn()}
        onScaleRootChange={vi.fn()}
        onScaleTypeChange={vi.fn()}
      />
    );

    act(() => root.render(renderNeck([note('first', 5)])));
    const staticBoard = container.querySelector('.neck-board');
    expect(staticBoard).not.toBeNull();

    act(() => root.render(renderNeck([note('second', 7)])));

    expect(container.querySelector('.neck-board')).toBe(staticBoard);
    expect(container.querySelector('.note-marker text')?.textContent).toBe('B');

    act(() => root.unmount());
    container.remove();
  });

  it('renders once per same-page playback step without triggering double renders', () => {
    const onRender = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const renderNeck = (activeNotes: TabNoteEvent[]) => (
      <Profiler id="neck" onRender={onRender}>
        <GuitarNeckModule
          activeNotes={activeNotes}
          orientation="player"
          scaleRoot="C"
          scaleType="off"
          onNeckOrientationChange={vi.fn()}
          onScaleRootChange={vi.fn()}
          onScaleTypeChange={vi.fn()}
        />
      </Profiler>
    );

    act(() => root.render(renderNeck([note('step-1', 5)])));
    onRender.mockClear();

    act(() => root.render(renderNeck([note('step-2', 7)])));
    expect(onRender).toHaveBeenCalledTimes(1);

    act(() => root.render(renderNeck([note('step-3', 15)])));
    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('13–24');

    act(() => root.unmount());
    container.remove();
  });
});
