import { describe, expect, it } from 'vitest';
import {
  buildTinyLoopTimelineIndex,
  createMarqueeLoopSelection,
  createPresetLoopSelection,
  getTinyLoopRange,
  getTinyLoopRangeFromIndex,
  getTinyLoopStepLabel,
  updateTinyLoopSelection,
  type TinyLoopPreset,
} from './tinyLoops';
import type { PlaybackStep } from '../playback/playbackEngine';
import type { TabNoteEvent } from '../types/tab';

function note(id: string, measure: number | undefined, beat: number | undefined): TabNoteEvent {
  return {
    id,
    trackId: 'track-1',
    measure,
    beat,
    string: 1,
    fret: 5,
    startMs: Number(id.replace(/\D/g, '')) * 500,
    durationMs: 500,
    sourceLine: 0,
    sourceColumn: 4,
  };
}

function step(index: number, measure?: number, beat?: number): PlaybackStep {
  return {
    id: `step-${index}`,
    startMs: index * 500,
    notes: [note(`note-${index}`, measure, beat)],
  };
}

const measuredSteps = [
  step(0, 1, 1),
  step(1, 1, 2),
  step(2, 2, 1),
  step(3, 2, 2),
  step(4, 3, 1),
  step(5, 3, 2),
  step(6, 4, 1),
  step(7, 4, 2),
];

describe('getTinyLoopRange', () => {
  it('selects one bar from the current step measure', () => {
    expect(getTinyLoopRange({ preset: 'one-bar', currentStepIndex: 3, steps: measuredSteps })).toEqual({
      startStepIndex: 2,
      endStepIndex: 3,
      label: 'Bar 2',
    });
  });

  it('selects two bars starting from the current step measure', () => {
    expect(getTinyLoopRange({ preset: 'two-bar', currentStepIndex: 1, steps: measuredSteps })).toEqual({
      startStepIndex: 0,
      endStepIndex: 3,
      label: 'Bars 1-2',
    });
  });

  it('uses four bars for phrase loops and the whole tab for section loops', () => {
    expect(getTinyLoopRange({ preset: 'phrase', currentStepIndex: 1, steps: measuredSteps })).toEqual({
      startStepIndex: 0,
      endStepIndex: 7,
      label: 'Phrase bars 1-4',
    });
    expect(getTinyLoopRange({ preset: 'section', currentStepIndex: 5, steps: measuredSteps })).toEqual({
      startStepIndex: 0,
      endStepIndex: 7,
      label: 'Full section',
    });
  });

  it('falls back to four playback steps per visual bar when measure data is unavailable', () => {
    const steps = Array.from({ length: 24 }, (_, index) => step(index));

    expect(getTinyLoopRange({ preset: 'one-bar', currentStepIndex: 0, steps })).toEqual({
      startStepIndex: 0,
      endStepIndex: 3,
      label: '1-bar loop',
    });
    expect(getTinyLoopRange({ preset: 'two-bar', currentStepIndex: 0, steps })).toEqual({
      startStepIndex: 0,
      endStepIndex: 7,
      label: '2-bar loop',
    });
    expect(getTinyLoopRange({ preset: 'phrase', currentStepIndex: 0, steps })).toEqual({
      startStepIndex: 0,
      endStepIndex: 15,
      label: '4-bar loop',
    });
  });

  it('clamps fallback visual bars at the end of a tab', () => {
    const steps = Array.from({ length: 10 }, (_, index) => step(index));

    expect(getTinyLoopRange({ preset: 'two-bar', currentStepIndex: 7, steps })).toEqual({
      startStepIndex: 7,
      endStepIndex: 9,
      label: '2-bar loop',
    });
  });

  it('prefers visible bar guides when imported measure metadata is too granular', () => {
    const steps = Array.from({ length: 12 }, (_, index) => {
      const playbackStep = step(index, index + 1, 1);
      playbackStep.notes[0].sourceColumn = 5 + index * 4;
      return playbackStep;
    });
    const visualBarBoundaryColumns = [1, 19, 35, 51];

    expect(getTinyLoopRange({
      preset: 'one-bar',
      currentStepIndex: 0,
      steps,
      visualBarBoundaryColumns,
    })).toEqual({
      startStepIndex: 0,
      endStepIndex: 3,
      label: 'Bar 1',
    });
    expect(getTinyLoopRange({
      preset: 'two-bar',
      currentStepIndex: 0,
      steps,
      visualBarBoundaryColumns,
    })).toEqual({
      startStepIndex: 0,
      endStepIndex: 7,
      label: 'Bars 1-2',
    });
    expect(getTinyLoopRange({
      preset: 'one-bar',
      currentStepIndex: 5,
      steps,
      visualBarBoundaryColumns,
    })).toEqual({
      startStepIndex: 4,
      endStepIndex: 7,
      label: 'Bar 2',
    });
  });

  it('clamps end-of-song preset labels to the last available measure', () => {
    expect(getTinyLoopRange({ preset: 'two-bar', currentStepIndex: 7, steps: measuredSteps })).toEqual({
      startStepIndex: 6,
      endStepIndex: 7,
      label: 'Bar 4',
    });
  });

  it('returns null for empty input', () => {
    const preset: TinyLoopPreset = 'one-bar';
    expect(getTinyLoopRange({ preset, currentStepIndex: 0, steps: [] })).toBeNull();
  });

  it('creates preset selections and changes to custom when a boundary moves', () => {
    const presetRange = getTinyLoopRange({ preset: 'two-bar', currentStepIndex: 0, steps: measuredSteps });
    expect(presetRange).not.toBeNull();
    const selection = createPresetLoopSelection(presetRange!, 'two-bar');

    expect(selection.mode).toBe('preset');
    expect(selection.preset).toBe('two-bar');
    expect(updateTinyLoopSelection(selection, 'start', 2, measuredSteps.length)).toEqual({
      startStepIndex: 2,
      endStepIndex: 3,
      label: 'Steps 3-4',
      mode: 'custom',
    });
  });

  it('does not allow custom boundaries to cross', () => {
    const selection = {
      startStepIndex: 2,
      endStepIndex: 5,
      label: 'Steps 3-6',
      mode: 'custom' as const,
    };

    expect(updateTinyLoopSelection(selection, 'start', 7, 10).startStepIndex).toBe(5);
    expect(updateTinyLoopSelection(selection, 'end', 0, 10).endStepIndex).toBe(2);
  });

  it('creates a custom marquee range from the earliest and latest touched playback steps', () => {
    const selection = createMarqueeLoopSelection(
      [measuredSteps[1].notes[0].id, measuredSteps[4].notes[0].id],
      measuredSteps,
    );

    expect(selection).toEqual({
      startStepIndex: 1,
      endStepIndex: 4,
      label: 'Steps 2-5',
      marqueeNoteIds: [measuredSteps[1].notes[0].id, measuredSteps[4].notes[0].id],
      mode: 'custom',
    });
  });

  it('ignores marquee note IDs that do not belong to the current tab', () => {
    expect(createMarqueeLoopSelection(['missing-note'], measuredSteps)).toBeNull();
    expect(createMarqueeLoopSelection([], measuredSteps)).toBeNull();
  });

  it('preserves a complete large-tab custom range without copying every note ID', () => {
    const largeSteps = Array.from({ length: 4_034 }, (_, index) => (
      step(index, Math.floor(index / 8) + 1, (index % 8) + 1)
    ));
    const firstNoteId = largeSteps[0].notes[0].id;
    const lastNoteId = largeSteps[largeSteps.length - 1].notes[0].id;

    expect(createMarqueeLoopSelection([firstNoteId, lastNoteId], largeSteps)).toEqual({
      startStepIndex: 0,
      endStepIndex: 4_033,
      label: 'Steps 1-4034',
      marqueeNoteIds: [firstNoteId, lastNoteId],
      mode: 'custom',
    });
    expect(getTinyLoopRange({
      preset: 'section',
      currentStepIndex: 2_000,
      steps: largeSteps,
    })).toEqual({
      startStepIndex: 0,
      endStepIndex: 4_033,
      label: 'Full section',
    });

    const index = buildTinyLoopTimelineIndex(largeSteps);
    expect(index.stepMeasures).toHaveLength(4_034);
    expect(getTinyLoopRangeFromIndex({
      preset: 'section',
      currentStepIndex: 3_000,
      index,
    })).toEqual({
      startStepIndex: 0,
      endStepIndex: 4_033,
      label: 'Full section',
    });
  });

  it('formats marker labels with bar and beat metadata when available', () => {
    expect(getTinyLoopStepLabel(measuredSteps[3], 3)).toBe('Bar 2, beat 2');
    expect(getTinyLoopStepLabel(step(0), 0)).toBe('Step 1');
  });
});
