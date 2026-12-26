import { describe, expect, it } from 'vitest';
import {
  buildPlaybackSteps,
  clampPlaybackStep,
  clampCountInBeats,
  clampPlaybackRate,
  getCountInStepDurationMs,
  getPlaybackStepIntervalMs,
  getPlaybackStepDurationMs,
  getAbsoluteTimerDelayMs,
  getFollowingPlaybackDeadlineMs,
  getNextPlaybackStep,
} from './playbackEngine';
import type { TabNoteEvent } from '../types/tab';

function note(id: string, startMs: number, string: TabNoteEvent['string'], fret: number): TabNoteEvent {
  return {
    id,
    trackId: 'track-ascii-guitar',
    string,
    fret,
    startMs,
    durationMs: 500,
    sourceLine: string - 1,
    sourceColumn: startMs / 100,
  };
}

describe('buildPlaybackSteps', () => {
  it('groups notes that begin at the same time into one playback step', () => {
    const steps = buildPlaybackSteps([
      note('late', 1200, 1, 5),
      note('chord-low', 0, 6, 3),
      note('chord-high', 0, 1, 0),
    ]);

    expect(steps).toHaveLength(2);
    expect(steps[0].startMs).toBe(0);
    expect(steps[0].notes.map((item) => item.id)).toEqual(['chord-high', 'chord-low']);
    expect(steps[1].notes.map((item) => item.id)).toEqual(['late']);
  });
});

describe('written playback timing', () => {
  const durations = (notes: TabNoteEvent[]) => buildPlaybackSteps(notes, 'written')
    .map((step) => getPlaybackStepDurationMs(step, 120));

  it('waits through rests between notes', () => {
    expect(durations([note('a', 0, 1, 1), note('b', 1000, 1, 2)])).toEqual([1000, 500]);
  });

  it('does not stall on a long note that rings under shorter ones', () => {
    expect(durations([
      { ...note('bass', 0, 6, 0), durationMs: 2000 },
      note('a', 0, 1, 1),
      note('b', 500, 1, 2),
    ])).toEqual([500, 500]);
  });
});

describe('getPlaybackStepIntervalMs', () => {
  it('converts tempo to one beat per playback step', () => {
    expect(getPlaybackStepIntervalMs(120)).toBe(500);
    expect(getPlaybackStepIntervalMs(60)).toBe(1000);
  });

  it('clamps unsafe tempos to a playable range', () => {
    expect(getPlaybackStepIntervalMs(0)).toBe(2000);
    expect(getPlaybackStepIntervalMs(999)).toBe(231);
  });
});

describe('getCountInStepDurationMs', () => {
  it('uses the displayed tempo without applying playback-rate scaling again', () => {
    expect(getCountInStepDurationMs(60)).toBe(1000);
    expect(getCountInStepDurationMs(120)).toBe(500);
    expect(getCountInStepDurationMs(120, 8)).toBe(250);
  });
});

describe('getPlaybackStepDurationMs', () => {
  it('uses the longest imported note duration in the step', () => {
    const step = {
      id: 'step-0',
      startMs: 0,
      notes: [note('quarter', 0, 1, 3), { ...note('half', 0, 2, 5), durationMs: 1000 }],
    };

    expect(getPlaybackStepDurationMs(step, 120)).toBe(1000);
  });

  it('falls back to a quarter note when a step has no usable note duration', () => {
    expect(getPlaybackStepDurationMs({ id: 'empty', startMs: 0, notes: [] }, 120)).toBe(500);
  });

  it('stretches note timing for half-speed and quarter-speed practice', () => {
    const step = { id: 'step-0', startMs: 0, notes: [note('note', 0, 1, 3)] };

    expect(getPlaybackStepDurationMs(step, 120, 0.5)).toBe(1000);
    expect(getPlaybackStepDurationMs(step, 120, 0.25)).toBe(2000);
  });
});

describe('clampPlaybackRate', () => {
  it('keeps practice speed inside the supported quarter-to-double range', () => {
    expect(clampPlaybackRate(0)).toBe(0.25);
    expect(clampPlaybackRate(0.5)).toBe(0.5);
    expect(clampPlaybackRate(5)).toBe(2);
    expect(clampPlaybackRate(Number.NaN)).toBe(1);
  });
});

describe('absolute playback deadlines', () => {
  it('subtracts callback delay instead of adding drift to every step', () => {
    expect(getAbsoluteTimerDelayMs(1_000, 925)).toBe(75);
    expect(getFollowingPlaybackDeadlineMs({
      previousDeadlineMs: 1_000,
      nextDurationMs: 500,
      nowMs: 1_075,
    })).toBe(1_500);
  });

  it('rebases after a long suspension instead of bursting through missed notes', () => {
    expect(getAbsoluteTimerDelayMs(1_000, 1_200)).toBe(0);
    expect(getFollowingPlaybackDeadlineMs({
      previousDeadlineMs: 1_000,
      nextDurationMs: 500,
      nowMs: 2_000,
    })).toBe(2_500);
  });
});

describe('clampPlaybackStep', () => {
  it('keeps seek positions inside available playback steps', () => {
    expect(clampPlaybackStep(-1, 4)).toBe(0);
    expect(clampPlaybackStep(2, 4)).toBe(2);
    expect(clampPlaybackStep(9, 4)).toBe(3);
    expect(clampPlaybackStep(9, 0)).toBe(0);
  });
});

describe('getNextPlaybackStep', () => {
  it('stops at the final step when loop is off', () => {
    expect(getNextPlaybackStep({ currentStepIndex: 2, stepCount: 3, loopEnabled: false })).toEqual({
      didCompleteLoop: false,
      nextStepIndex: 2,
      shouldContinuePlaying: false,
    });
  });

  it('returns to the first step and keeps playing when loop is on', () => {
    expect(getNextPlaybackStep({ currentStepIndex: 2, stepCount: 3, loopEnabled: true })).toEqual({
      didCompleteLoop: true,
      nextStepIndex: 0,
      shouldContinuePlaying: true,
    });
  });

  it('advances normally before the final step', () => {
    expect(getNextPlaybackStep({ currentStepIndex: 1, stepCount: 3, loopEnabled: true })).toEqual({
      didCompleteLoop: false,
      nextStepIndex: 2,
      shouldContinuePlaying: true,
    });
  });

  it('loops inside a selected Tiny Loops range', () => {
    expect(
      getNextPlaybackStep({
        currentStepIndex: 4,
        stepCount: 8,
        loopEnabled: true,
        loopRange: { startStepIndex: 2, endStepIndex: 4 },
      }),
    ).toEqual({
      didCompleteLoop: true,
      nextStepIndex: 2,
      shouldContinuePlaying: true,
    });
  });

  it('stops at the selected range end when ranged looping is off', () => {
    expect(
      getNextPlaybackStep({
        currentStepIndex: 4,
        stepCount: 8,
        loopEnabled: false,
        loopRange: { startStepIndex: 2, endStepIndex: 4 },
      }),
    ).toEqual({
      didCompleteLoop: false,
      nextStepIndex: 4,
      shouldContinuePlaying: false,
    });
  });

  it('does not jump backward when stopped past loopRange.endStepIndex with loop off', () => {
    expect(
      getNextPlaybackStep({
        currentStepIndex: 6,
        stepCount: 8,
        loopEnabled: false,
        loopRange: { startStepIndex: 2, endStepIndex: 4 },
      }),
    ).toEqual({
      didCompleteLoop: false,
      nextStepIndex: 6,
      shouldContinuePlaying: false,
    });
  });
});

describe('clampCountInBeats', () => {
  it('allows count-ins for compound and long time signatures', () => {
    expect(clampCountInBeats(0)).toBe(1);
    expect(clampCountInBeats(3)).toBe(3);
    expect(clampCountInBeats(16)).toBe(16);
    expect(clampCountInBeats(24)).toBe(24);
    expect(clampCountInBeats(200)).toBe(128);
  });
});
