import { describe, expect, it } from 'vitest';
import { getImportSuccessMessage } from './importSummary';
import type { ImportedTab } from '../types/tab';

function baseTab(overrides: Partial<ImportedTab>): ImportedTab {
  return {
    id: 'tab-1',
    title: 'Song',
    sourceFileName: 'song.txt',
    sourceFormat: 'ascii',
    tabText: '',
    flippedTabText: '',
    supplementalText: '',
    tempo: { bpm: 120, source: 'detected' },
    tracks: [
      {
        id: 'track-1',
        name: 'Guitar',
        tuning: ['E', 'B', 'G', 'D', 'A', 'E'],
        stringCount: 6,
        notes: [],
      },
    ],
    blocks: [],
    chordDiagrams: [],
    warnings: [],
    importedAt: '2026-06-11T00:00:00.000Z',
    ...overrides,
  };
}

describe('getImportSuccessMessage', () => {
  it('summarizes Guitar Pro imports with selected track, tempo, note count, and warnings', () => {
    const tab = baseTab({
      sourceFormat: 'guitar-pro',
      sourceFileName: 'song.gp4',
      tempo: { bpm: 96, source: 'imported' },
      tracks: [
        {
          id: 'track-1',
          name: 'Lead Guitar',
          tuning: ['E', 'B', 'G', 'D', 'A', 'E'],
          stringCount: 6,
          notes: [
            {
              id: 'note-1',
              trackId: 'track-1',
              string: 1,
              fret: 3,
              startMs: 0,
              durationMs: 500,
              sourceLine: 0,
              sourceColumn: 4,
            },
          ],
        },
      ],
      warnings: ['Imported the first compatible six-string track. 2 additional track(s) are hidden for now.'],
    });

    expect(getImportSuccessMessage(tab, 'song.gp4')).toBe(
      'Imported song.gp4. Track: Lead Guitar. Tempo: 96 BPM. Notes: 1. '
      + 'Imported the first compatible six-string track. 2 additional track(s) are hidden for now.',
    );
  });

  it('summarizes ASCII imports by detected tab block count', () => {
    const tab = baseTab({
      warnings: ['Tempo was not found.'],
      blocks: [
        { id: 'block-1', startLine: 0, endLine: 5, lines: [], stringOrder: [1, 2, 3, 4, 5, 6] },
        { id: 'block-2', startLine: 7, endLine: 12, lines: [], stringOrder: [1, 2, 3, 4, 5, 6] },
      ],
    });

    expect(getImportSuccessMessage(tab, 'song.txt')).toBe('Imported song.txt with 2 tab blocks. Tempo was not found.');
  });
});
