import { describe, expect, it } from 'vitest';
import { CHORD_KEY_OPTIONS, getChordsForBrowser, validateChordLibrary } from './chordLibrary';

describe('chord browser library', () => {
  it('contains valid, uniquely identified six-string diagrams', () => {
    expect(validateChordLibrary()).toEqual([]);
  });

  it('provides seven family chords and six variants for every supported key', () => {
    for (const option of CHORD_KEY_OPTIONS) {
      expect(getChordsForBrowser(option.id, 'family')).toHaveLength(7);
      expect(getChordsForBrowser(option.id, 'variants')).toHaveLength(6);
    }
  });

  it('contains the notes each chord name promises', () => {
    const intervalsBySuffix: Record<string, number[]> = {
      '': [0, 4, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], 6: [0, 4, 7, 9], sus2: [0, 2, 7], sus4: [0, 5, 7],
      m: [0, 3, 7], m7: [0, 3, 7, 10], m6: [0, 3, 7, 9], m9: [0, 2, 3, 7, 10], 'm(add9)': [0, 2, 3, 7], dim: [0, 3, 6],
    };
    const pitchNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
    const openStrings = [40, 45, 50, 55, 59, 64];
    const diagrams = CHORD_KEY_OPTIONS.flatMap((option) => [
      ...getChordsForBrowser(option.id, 'family'),
      ...getChordsForBrowser(option.id, 'variants'),
    ]);

    diagrams.forEach((diagram) => {
      const [, root, suffix] = /^([A-G]♯?)(\S*)/.exec(diagram.name) ?? [];
      const expected = intervalsBySuffix[suffix];
      const played = new Set(diagram.frets.flatMap((fret, string) => (
        fret === null ? [] : [(openStrings[string] + fret - pitchNames.indexOf(root) + 12) % 12]
      )));
      expect([...played].filter((interval) => !expected.includes(interval)), `${diagram.name} extra notes`).toEqual([]);
      // Guitar voicings commonly leave out the fifth of a four-note chord.
      const optional = expected.length > 3 ? 7 : null;
      expect(
        expected.filter((interval) => interval !== optional && !played.has(interval)),
        `${diagram.name} missing notes`,
      ).toEqual([]);
    });
  });

  it('uses readable sharp and diminished chord names', () => {
    expect(getChordsForBrowser('D', 'family').map((diagram) => diagram.name)).toEqual([
      'D', 'Em', 'F♯m', 'G', 'A', 'Bm', 'C♯dim',
    ]);
  });
});
