import { StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePlaybackEngine, type PlaybackEngineState } from './playbackEngine';
import type { TabNoteEvent, TabPlayOrder } from '../types/tab';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const notes: TabNoteEvent[] = [
  {
    id: 'loop-note-1',
    trackId: 'track-1',
    string: 1,
    fret: 3,
    startMs: 0,
    durationMs: 100,
    sourceLine: 0,
    sourceColumn: 0,
  },
  {
    id: 'loop-note-2',
    trackId: 'track-1',
    string: 1,
    fret: 5,
    startMs: 100,
    durationMs: 100,
    sourceLine: 0,
    sourceColumn: 3,
  },
];

describe('usePlaybackEngine loop completion state', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('counts explicit loop wraps and resets the count for a new start or restart', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const engineRef: { current?: PlaybackEngineState } = {};

    function Harness() {
      engineRef.current = usePlaybackEngine(notes, 120);
      return null;
    }

    act(() => root.render(<Harness />));
    act(() => engineRef.current?.playRange({ startStepIndex: 0, endStepIndex: 1 }));
    act(() => vi.advanceTimersByTime(100));
    act(() => vi.advanceTimersByTime(100));
    expect(engineRef.current?.completedLoopCount).toBe(1);

    act(() => engineRef.current?.restart());
    expect(engineRef.current?.completedLoopCount).toBe(0);

    act(() => vi.advanceTimersByTime(100));
    act(() => vi.advanceTimersByTime(100));
    expect(engineRef.current?.completedLoopCount).toBe(1);

    act(() => engineRef.current?.playRange({ startStepIndex: 0, endStepIndex: 0 }));
    expect(engineRef.current?.completedLoopCount).toBe(0);

    act(() => root.unmount());
  });

  it('revises the transport for explicit controls but not natural note advancement', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const engineRef: { current?: PlaybackEngineState } = {};

    function Harness() {
      engineRef.current = usePlaybackEngine(notes, 120);
      return null;
    }

    act(() => root.render(<Harness />));
    expect(engineRef.current?.transportRevision).toBe(0);
    act(() => engineRef.current?.play());
    expect(engineRef.current?.transportRevision).toBe(1);

    act(() => vi.advanceTimersByTime(100));
    expect(engineRef.current?.currentStepIndex).toBe(1);
    expect(engineRef.current?.transportRevision).toBe(1);

    act(() => engineRef.current?.seek(0));
    expect(engineRef.current?.transportRevision).toBe(2);
    act(() => engineRef.current?.restart());
    expect(engineRef.current?.transportRevision).toBe(3);

    act(() => root.unmount());
  });

  it('emits audio-ready step events before committing playback UI state', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const engineRef: { current?: PlaybackEngineState } = {};
    const events: Array<{ reason: string; stepIndex: number; visibleStepIndex?: number }> = [];

    function Harness() {
      engineRef.current = usePlaybackEngine(notes, 120);
      return null;
    }

    act(() => root.render(<Harness />));
    const unsubscribe = engineRef.current?.subscribeToStepStart((event) => {
      events.push({
        reason: event.reason,
        stepIndex: event.stepIndex,
        visibleStepIndex: engineRef.current?.currentStepIndex,
      });
    });

    act(() => engineRef.current?.play());
    expect(events.at(-1)).toEqual({ reason: 'play', stepIndex: 0, visibleStepIndex: 0 });

    act(() => vi.advanceTimersByTime(100));
    expect(events.at(-1)).toEqual({ reason: 'natural', stepIndex: 1, visibleStepIndex: 0 });
    expect(engineRef.current?.currentStepIndex).toBe(1);

    act(() => engineRef.current?.seek(0));
    expect(events.at(-1)?.reason).toBe('seek');
    act(() => engineRef.current?.restart());
    expect(events.at(-1)?.reason).toBe('restart');

    act(() => engineRef.current?.playRange(
      { startStepIndex: 0, endStepIndex: 1 },
      1,
    ));
    expect(events.at(-1)?.reason).toBe('restart');
    act(() => vi.advanceTimersByTime(500));
    expect(events.at(-1)?.reason).toBe('count-in-complete');

    act(() => engineRef.current?.playRange({ startStepIndex: 0, endStepIndex: 1 }));
    expect(events.at(-1)?.reason).toBe('range');

    unsubscribe?.();
    act(() => root.unmount());
  });

  it('keeps transport command identities stable across playback state changes', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const engineRef: { current?: PlaybackEngineState } = {};

    function Harness() {
      engineRef.current = usePlaybackEngine(notes, 120);
      return null;
    }

    act(() => root.render(<Harness />));
    const initialCommands = {
      pause: engineRef.current?.pause,
      play: engineRef.current?.play,
      playRange: engineRef.current?.playRange,
      restart: engineRef.current?.restart,
      seek: engineRef.current?.seek,
      setPlaybackRate: engineRef.current?.setPlaybackRate,
      stepBackward: engineRef.current?.stepBackward,
      stepForward: engineRef.current?.stepForward,
      stop: engineRef.current?.stop,
      toggleLoop: engineRef.current?.toggleLoop,
    };

    act(() => engineRef.current?.play());
    act(() => vi.advanceTimersByTime(100));
    act(() => engineRef.current?.pause());

    expect({
      pause: engineRef.current?.pause,
      play: engineRef.current?.play,
      playRange: engineRef.current?.playRange,
      restart: engineRef.current?.restart,
      seek: engineRef.current?.seek,
      setPlaybackRate: engineRef.current?.setPlaybackRate,
      stepBackward: engineRef.current?.stepBackward,
      stepForward: engineRef.current?.stepForward,
      stop: engineRef.current?.stop,
      toggleLoop: engineRef.current?.toggleLoop,
    }).toEqual(initialCommands);

    act(() => root.unmount());
  });

  it('emits count-in-complete once under React StrictMode and clears loopRange on reset restart', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const engineRef: { current?: PlaybackEngineState } = {};
    const countInEvents: number[] = [];

    function Harness() {
      engineRef.current = usePlaybackEngine(notes, 120);
      return null;
    }

    act(() => root.render(<StrictMode><Harness /></StrictMode>));
    const unsubscribe = engineRef.current?.subscribeToStepStart((event) => {
      if (event.reason === 'count-in-complete') countInEvents.push(event.stepIndex);
    });

    act(() => engineRef.current?.playRange({ startStepIndex: 1, endStepIndex: 1 }, 2));
    act(() => vi.advanceTimersByTime(500));
    act(() => vi.advanceTimersByTime(500));
    expect(countInEvents).toEqual([1]);

    act(() => engineRef.current?.restart(true));
    expect(engineRef.current?.currentStepIndex).toBe(0);

    unsubscribe?.();
    act(() => root.unmount());
  });

  describe('transport edge cases', () => {
    function mountEngine(engineNotes = notes, playOrder?: TabPlayOrder) {
      vi.useFakeTimers();
      const container = document.createElement('div');
      document.body.append(container);
      const root = createRoot(container);
      const engineRef: { current?: PlaybackEngineState } = {};
      const events: string[] = [];
      function Harness() {
        engineRef.current = usePlaybackEngine(engineNotes, 120, playOrder?.measureStartsMs ? 'written' : 'stepped', playOrder);
        return null;
      }
      act(() => root.render(<Harness />));
      engineRef.current?.subscribeToStepStart((event) => events.push(`${event.reason}:${event.stepIndex}`));
      const engine = () => {
        if (!engineRef.current) throw new Error('The engine did not mount.');
        return engineRef.current;
      };
      const advance = (ms: number) => {
        for (let elapsed = 0; elapsed < ms; elapsed += 50) act(() => vi.advanceTimersByTime(50));
      };
      return { advance, engine, events, unmount: () => act(() => root.unmount()) };
    }

    it('starts over when Play is pressed after the song ended, even after a tempo change', () => {
      const { advance, engine, events, unmount } = mountEngine();
      act(() => engine().play());
      advance(300);
      expect(engine().isPlaying).toBe(false);

      events.length = 0;
      act(() => engine().setPlaybackRate(1));
      act(() => engine().play());
      advance(300);
      expect(events).toEqual(['play:0', 'natural:1']);
      unmount();
    });

    it('plays the last step when the user moved there', () => {
      const { engine, events, unmount } = mountEngine();
      act(() => engine().seek(1));
      act(() => engine().play());
      expect(events).toEqual(['play:1']);
      unmount();
    });

    it.each(['play', 'restart'] as const)('cancels a count-in on %s', (command) => {
      const { advance, engine, events, unmount } = mountEngine();
      act(() => engine().playRange({ startStepIndex: 0, endStepIndex: 1 }, 4));
      advance(200);
      act(() => engine()[command]());
      expect(engine().isCountingIn).toBe(false);
      advance(2500);
      expect(events).not.toContain('count-in-complete:0');
      expect(events).not.toContain('count-in-complete:1');
      unmount();
    });

    it('restores the loop setting after leaving a range', () => {
      const { advance, engine, unmount } = mountEngine();
      act(() => engine().playRange({ startStepIndex: 0, endStepIndex: 1 }));
      expect(engine().isLoopEnabled).toBe(true);
      act(() => engine().releaseRange());
      expect(engine()).toMatchObject({ isLoopEnabled: false, isPlaying: false });

      act(() => engine().play());
      advance(300);
      expect(engine().isPlaying).toBe(false);

      act(() => engine().toggleLoop());
      act(() => engine().playRange({ startStepIndex: 0, endStepIndex: 0 }));
      act(() => engine().play());
      expect(engine().isLoopEnabled).toBe(true);
      unmount();
    });

    it('keeps looping a range that holds a single step', () => {
      const { advance, engine, events, unmount } = mountEngine();
      act(() => engine().playRange({ startStepIndex: 1, endStepIndex: 1 }));
      advance(350);
      expect(events).toEqual(['range:1', 'natural:1', 'natural:1', 'natural:1']);
      expect(engine().completedLoopCount).toBe(3);
      unmount();
    });

    describe('with repeats', () => {
      // Three 400 ms bars: notes at 0 and 100, then a note at 200 into bar 2, then one in bar 3.
      const barNotes = [[1, 0], [1, 100], [2, 600], [3, 800]].map(([measure, startMs], index) => ({
        ...notes[0], id: `n${index}`, measure, startMs,
      }));
      const order = (measures: number[]): TabPlayOrder => ({ measures, measureStartsMs: [0, 400, 800, 1200] });

      it('plays repeated bars again and keeps the rests around each jump', () => {
        const { advance, engine, events, unmount } = mountEngine(barNotes, order([1, 2, 1, 2, 3]));
        act(() => engine().play());
        advance(550);
        expect(events).toEqual(['play:0', 'natural:1']);
        advance(50);
        expect(events.at(-1)).toBe('natural:2');
        advance(150);
        expect(events).toHaveLength(3);
        advance(50);
        expect(events.at(-1)).toBe('natural:0');
        advance(1150);
        expect(events.slice(1)).toEqual([1, 2, 0, 1, 2, 3].map((step) => `natural:${step}`));
        expect(engine().isPlaying).toBe(true);
        advance(50);
        expect(engine().isPlaying).toBe(false);
        unmount();
      });

      it('plays each step for its own length when the bars have no written times', () => {
        const { advance, engine, events, unmount } = mountEngine(barNotes, { measures: [1, 1, 3] });
        act(() => engine().play());
        advance(350);
        expect(events).toEqual(['play:0', 'natural:1', 'natural:0', 'natural:1']);
        advance(50);
        expect(events.at(-1)).toBe('natural:3');
        unmount();
      });

      it('repeats a bar that holds a single note', () => {
        const { advance, engine, events, unmount } = mountEngine(barNotes, order([2, 2, 2]));
        act(() => engine().seek(2));
        act(() => engine().play());
        advance(1100);
        expect(events).toEqual(['play:2', 'natural:2', 'natural:2']);
        advance(100);
        expect(engine().isPlaying).toBe(false);
        unmount();
      });

      it('stays in the same pass after a pause and starts again from the first pass after a seek', () => {
        const { advance, engine, events, unmount } = mountEngine(barNotes, order([1, 1, 2, 3]));
        act(() => engine().play());
        advance(400);
        expect(events.at(-1)).toBe('natural:0');
        act(() => engine().pause());
        act(() => engine().play());
        advance(700);
        expect(events.slice(-3)).toEqual(['play:0', 'natural:1', 'natural:2']);

        act(() => engine().seek(1));
        events.length = 0;
        advance(300);
        expect(events).toEqual(['natural:0']);
        unmount();
      });

      it('leaves out bars that are never played, but can start from one', () => {
        const { advance, engine, events, unmount } = mountEngine(barNotes, order([1, 3]));
        act(() => engine().play());
        advance(1000);
        expect(events).toEqual(['play:0', 'natural:1', 'natural:3']);

        act(() => engine().seek(2));
        events.length = 0;
        act(() => engine().play());
        advance(200);
        expect(events).toEqual(['play:2', 'natural:3']);
        unmount();
      });

      it('previews the notes after the jump and loops the whole song in order', () => {
        const { advance, engine, events, unmount } = mountEngine(barNotes, order([1, 1, 3]));
        const upcoming = () => engine().getUpcomingSteps(3).map((step) => step.notes[0].id);
        expect(upcoming()).toEqual(['n1', 'n0', 'n1']);
        act(() => engine().toggleLoop());
        act(() => engine().play());
        advance(1200);
        expect(events.slice(-2)).toEqual(['natural:3', 'natural:0']);
        expect(engine().completedLoopCount).toBe(1);
        unmount();
      });

      it('plays a practice loop as written, without following repeats', () => {
        const { advance, engine, events, unmount } = mountEngine(barNotes, order([1, 2, 1, 2, 3]));
        act(() => engine().playRange({ startStepIndex: 1, endStepIndex: 3 }));
        expect(engine().getUpcomingSteps(2).map((step) => step.notes[0].id)).toEqual(['n2', 'n3']);
        advance(700);
        expect(events).toEqual(['range:1', 'natural:2', 'natural:3']);
        unmount();
      });
    });
  });
});
