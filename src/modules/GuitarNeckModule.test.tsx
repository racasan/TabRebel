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

  it('names the techniques of the notes that are playing', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const getHints = (activeNotes: TabNoteEvent[], showTechniqueHints?: boolean) => {
      act(() => root.render(
        <GuitarNeckModule
          activeNotes={activeNotes}
          orientation="player"
          scaleRoot="C"
          scaleType="off"
          showTechniqueHints={showTechniqueHints}
          onScaleRootChange={vi.fn()}
          onScaleTypeChange={vi.fn()}
        />,
      ));
      return [...container.querySelectorAll('.technique-hints span')].map((hint) => hint.textContent);
    };
    const muted: TabNoteEvent = {
      ...note('muted', 5),
      techniques: [{ type: 'palm-mute', symbol: 'P.M.' }, { type: 'wide-vibrato', symbol: '~~' }],
    };

    expect(getHints([])).toEqual(['No technique']);
    expect(getHints([note('plain', 5)])).toEqual(['No technique']);
    expect(getHints([muted])).toEqual(['Palm mute', 'Wide vibrato']);
    expect(getHints([muted], false)).toEqual([]);

    act(() => root.unmount());
  });

  it('draws notes and scale markers at their real frets behind a capo', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const onNoteClick = vi.fn();
    const renderNeck = (activeNote: TabNoteEvent, capo: number, scaleType: 'off' | 'major' = 'off') => {
      act(() => root.render(
        <GuitarNeckModule
          activeNotes={[activeNote]}
          capo={capo}
          orientation="player"
          pitchShiftSemitones={capo}
          scaleRoot="C"
          scaleType={scaleType}
          onNoteClick={onNoteClick}
          onScaleRootChange={vi.fn()}
          onScaleTypeChange={vi.fn()}
        />,
      ));
      const marker = container.querySelector('.note-marker');
      if (!marker) throw new Error('The active note is not on the neck.');
      return marker;
    };
    const position = (marker: Element) => marker.querySelector('circle')?.getAttribute('cx');
    const click = (marker: Element) => act(() => {
      marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const withoutCapo = position(renderNeck(note('plain', 5), 0));
    const behindCapo = renderNeck(note('capo', 2), 3);
    expect(position(behindCapo)).toBe(withoutCapo);
    expect(behindCapo.querySelector('text')?.textContent).toBe('A');
    click(behindCapo);
    expect(onNoteClick).toHaveBeenLastCalledWith(expect.objectContaining({ fret: 2 }));

    renderNeck(note('page', 10), 3);
    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('13–24');

    renderNeck(note('scale', 0), 3, 'major');
    const scaleMarkers = [...container.querySelectorAll('.scale-marker')];
    scaleMarkers.forEach(click);
    const clickedFrets = onNoteClick.mock.calls.slice(-scaleMarkers.length).map(([clicked]) => clicked.fret);
    expect(Math.min(...clickedFrets)).toBe(0);
    expect(Math.max(...clickedFrets)).toBe(9);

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
