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

  it('uses readable sharp and diminished chord names', () => {
    expect(getChordsForBrowser('D', 'family').map((diagram) => diagram.name)).toEqual([
      'D', 'Em', 'F♯m', 'G', 'A', 'Bm', 'C♯dim',
    ]);
  });
});
