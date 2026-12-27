import { describe, expect, it } from 'vitest';
import { formatBend, getTechniqueHints, getTechniqueMarker } from './tabTechniques';
import type { TabNoteEvent } from '../types/tab';

function note(overrides: Partial<TabNoteEvent>): TabNoteEvent {
  return {
    id: 'note-1',
    trackId: 'track-ascii-guitar',
    string: 1,
    fret: 7,
    startMs: 0,
    durationMs: 500,
    sourceLine: 0,
    sourceColumn: 0,
    ...overrides,
  };
}

describe('getTechniqueHints', () => {
  it('turns active note techniques into practice hints', () => {
    const hints = getTechniqueHints([
      note({ techniques: [{ type: 'hammer-on', symbol: 'h', fromFret: 5 }] }),
      note({ fret: 5, techniques: [{ type: 'pull-off', symbol: 'p', fromFret: 7 }] }),
      note({ techniques: [{ type: 'bend', symbol: 'b', targetFret: 9 }] }),
      note({ fret: -1, techniques: [{ type: 'mute', symbol: 'x' }] }),
      note({ fret: 12, techniques: [{ type: 'natural-harmonic', symbol: '<>' }] }),
      note({ techniques: [{ type: 'palm-mute', symbol: 'P.M.' }, { type: 'trill', symbol: 'tr', targetFret: 9 }] }),
      note({ techniques: [{ type: 'tremolo-bar', symbol: 'bar -1½ 0', semitones: -1.5 }] }),
    ]);

    expect(hints).toEqual([
      'Hammer-on from 5',
      'Pull-off from 7',
      'Bend toward 9',
      'Muted note',
      'Natural harmonic',
      'Palm mute',
      'Trill with 9',
      'Tremolo bar -1½',
    ]);
  });
});

describe('bend marks', () => {
  it.each([
    [[0, 2], 'b9'],
    [[2, 2], 'b9'],
    [[0, 1, 1, 2], 'b9'],
    [[0, 2, 2, 0], 'b9r7'],
    [[2, 0, 2], 'b9r7b9'],
    [[0, 2, 0.5, 1, 0], 'b9r7½b8r7'],
  ])('writes %j as %s', (semitones, mark) => {
    expect(formatBend(7, semitones)).toBe(mark);
  });
});

describe('quarter-tone bends', () => {
  it('names the point between two frets', () => {
    expect(getTechniqueHints([note({ techniques: [{ type: 'bend', symbol: 'b', targetFret: 7.5 }] })])).toEqual(['Bend toward 7½']);
  });
});

describe('getTechniqueMarker', () => {
  it('shows pitch names for playable notes and X for muted notes', () => {
    expect(getTechniqueMarker(note({ fret: -1, techniques: [{ type: 'mute', symbol: 'x' }] }))).toBe('X');
    expect(getTechniqueMarker(note({ string: 1, fret: 0 }))).toBe('E');
    expect(getTechniqueMarker(note({ string: 1, fret: 5, techniques: [{ type: 'hammer-on', symbol: 'h', fromFret: 3 }] }))).toBe('A');
    expect(getTechniqueMarker(note({ string: 5, fret: 3 }))).toBe('C');
  });
});
