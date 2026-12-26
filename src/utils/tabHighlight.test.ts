import { describe, expect, it } from 'vitest';
import {
  getActiveTabCells,
  getDisplayNotesForTabView,
  getOnionSkinTabCells,
  getUpcomingOnionSkinNotes,
} from './tabHighlight';
import type { PlaybackStep } from '../playback/playbackEngine';
import type { TabNoteEvent } from '../types/tab';

function note(line: number, column: number, fret: number): TabNoteEvent {
  return {
    id: `${line}-${column}`,
    trackId: 'track-ascii-guitar',
    string: 1,
    fret,
    startMs: 0,
    durationMs: 500,
    sourceLine: line,
    sourceColumn: column,
  };
}

function step(index: number, notes = [note(index, index, index)]): PlaybackStep {
  return {
    id: `step-${index}`,
    startMs: index * 500,
    notes,
  };
}

describe('getActiveTabCells', () => {
  it('marks every digit in fretted notes and marks the 0 character for open strings', () => {
    const cells = getActiveTabCells([note(2, 5, 12), note(3, 8, 0)]);

    expect(cells.has('2:5')).toBe(true);
    expect(cells.has('2:6')).toBe(true);
    expect(cells.has('3:8')).toBe(true);
    expect(cells.has('3:0')).toBe(false);
    expect(cells.has('2:7')).toBe(false);
  });

  it('marks muted tab symbols at their source column', () => {
    const mutedNote = note(2, 5, -1);
    mutedNote.techniques = [{ type: 'mute', symbol: 'x' }];

    const cells = getActiveTabCells([mutedNote]);

    expect(Array.from(cells)).toEqual(['2:5']);
  });
});

describe('getOnionSkinTabCells', () => {
  it('marks upcoming note cells with their preview depth', () => {
    const cells = getOnionSkinTabCells([
      { depth: 1, notes: [note(2, 5, 12)] },
      { depth: 2, notes: [note(3, 8, 0)] },
    ]);

    expect(cells.get('2:5')).toBe(1);
    expect(cells.get('2:6')).toBe(1);
    expect(cells.get('3:8')).toBe(2);
  });

  it('keeps the nearest preview when upcoming depths overlap', () => {
    const cells = getOnionSkinTabCells([
      { depth: 2, notes: [note(2, 5, 12)] },
      { depth: 1, notes: [note(2, 5, 12)] },
    ]);

    expect(cells.get('2:5')).toBe(1);
    expect(cells.get('2:6')).toBe(1);
  });
});

describe('getUpcomingOnionSkinNotes', () => {
  it('excludes the current step and assigns one depth to simultaneous notes', () => {
    const chord = [note(1, 4, 3), note(2, 4, 2)];
    const previews = getUpcomingOnionSkinNotes({
      steps: [step(0), step(1, chord), step(2)],
      currentStepIndex: 0,
      depth: 2,
    });

    expect(previews).toEqual([
      { depth: 1, notes: chord },
      { depth: 2, notes: [note(2, 2, 2)] },
    ]);
  });

  it('clamps the requested depth between one and four playback steps', () => {
    const steps = Array.from({ length: 7 }, (_, index) => step(index));

    expect(getUpcomingOnionSkinNotes({ steps, currentStepIndex: 0, depth: 99 })).toHaveLength(4);
    expect(getUpcomingOnionSkinNotes({ steps, currentStepIndex: 0, depth: 0 })).toHaveLength(1);
  });

  it('stops at the right loop boundary without wrapping', () => {
    const steps = Array.from({ length: 6 }, (_, index) => step(index));
    const range = { startStepIndex: 1, endStepIndex: 3 };

    expect(getUpcomingOnionSkinNotes({ steps, currentStepIndex: 2, depth: 4, range })).toEqual([
      { depth: 1, notes: steps[3].notes },
    ]);
    expect(getUpcomingOnionSkinNotes({ steps, currentStepIndex: 3, depth: 4, range })).toEqual([]);
  });

  it('starts at the left boundary when the playhead is before the selected loop', () => {
    const steps = Array.from({ length: 6 }, (_, index) => step(index));

    expect(getUpcomingOnionSkinNotes({
      steps,
      currentStepIndex: 0,
      depth: 2,
      range: { startStepIndex: 2, endStepIndex: 4 },
    })).toEqual([
      { depth: 1, notes: steps[2].notes },
      { depth: 2, notes: steps[3].notes },
    ]);
  });
});

describe('getDisplayNotesForTabView', () => {
  it('keeps note source lines unchanged in normal view', () => {
    const displayNotes = getDisplayNotesForTabView([note(0, 4, 3), note(5, 8, 7)], 'normal');

    expect(displayNotes.map((displayNote) => displayNote.sourceLine)).toEqual([0, 5]);
  });

  it('maps note source lines to the reversed six-line block in TabRebel view', () => {
    const displayNotes = getDisplayNotesForTabView([note(0, 4, 3), note(5, 8, 7)], 'tabrebel');

    expect(displayNotes.map((displayNote) => displayNote.sourceLine)).toEqual([5, 0]);
    expect(displayNotes.map((displayNote) => displayNote.sourceColumn)).toEqual([4, 8]);
  });

  it('maps source lines inside later tab blocks separated by a blank line', () => {
    const displayNotes = getDisplayNotesForTabView([note(7, 4, 3), note(12, 8, 7)], 'tabrebel');

    expect(displayNotes.map((displayNote) => displayNote.sourceLine)).toEqual([12, 7]);
  });
});
