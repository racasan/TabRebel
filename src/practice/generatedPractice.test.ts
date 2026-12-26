import { describe, expect, it } from 'vitest';
import { clampBars, generatePracticeExercise } from './generatedPractice';
import { SCALE_OPTIONS, SCALE_ROOTS } from '../components/guitarNeckModel';
import type { StringNumber, TabNoteEvent } from '../types/tab';

const OPEN_STRING_MIDI: Record<StringNumber, number> = {
  1: 64,
  2: 59,
  3: 55,
  4: 50,
  5: 45,
  6: 40,
};

function toMidi(note: TabNoteEvent) {
  return OPEN_STRING_MIDI[note.string] + note.fret;
}

describe('generatePracticeExercise', () => {
  it('generates eight playable notes for each selected bar', () => {
    const exercise = generatePracticeExercise({
      bars: 2,
      mode: 'scale-run',
      root: 'C',
      scaleType: 'major',
      tempo: 120,
    });

    expect(exercise.title).toBe('2 bars scale run');
    expect(exercise.notes).toHaveLength(16);
    expect(exercise.notes[0]).toMatchObject({ measure: 1, beat: 1, durationMs: 250 });
    expect(exercise.notes[8]).toMatchObject({ measure: 2, beat: 1, startMs: 2000 });
    expect(exercise.notes.every((note) => note.fret >= 0)).toBe(true);
  });

  it('plays scale runs ascending for the first half and descending for the second half', () => {
    const exercise = generatePracticeExercise({
      bars: 4,
      mode: 'scale-run',
      root: 'C',
      scaleType: 'major',
      tempo: 120,
    });
    const midiNotes = exercise.notes.map(toMidi);

    expect(exercise.title).toBe('4 bars scale run');
    expect(exercise.notes).toHaveLength(32);
    expect(
      midiNotes.slice(0, 16).every((midi, index, notes) => index === 0 || midi >= notes[index - 1]),
      midiNotes.join(','),
    ).toBe(true);
    expect(
      midiNotes.slice(16).every((midi, index, notes) => index === 0 || midi <= notes[index - 1]),
      midiNotes.join(','),
    ).toBe(true);
  });

  it('generates scale practice in thirds as degree pairs', () => {
    const exercise = generatePracticeExercise({
      bars: 1,
      mode: 'interval-thirds',
      root: 'C',
      scaleType: 'major',
      tempo: 120,
    });
    const midiNotes = exercise.notes.map(toMidi);

    expect(exercise.title).toBe('1 bar thirds');
    expect(exercise.notes).toHaveLength(8);
    expect(midiNotes[1]).toBeGreaterThan(midiNotes[0]);
    expect(midiNotes[2]).toBeLessThan(midiNotes[1]);
    expect(midiNotes[3]).toBeGreaterThan(midiNotes[2]);
  });

  it('generates four-note scale sequences that step forward by two degrees', () => {
    const exercise = generatePracticeExercise({
      bars: 1,
      mode: 'four-note-sequence',
      root: 'C',
      scaleType: 'major',
      tempo: 120,
    });
    const midiNotes = exercise.notes.map(toMidi);

    expect(exercise.title).toBe('1 bar sequence');
    expect(exercise.notes).toHaveLength(8);
    expect(midiNotes.slice(0, 4).every((midi, index, notes) => index === 0 || midi > notes[index - 1])).toBe(true);
    expect(midiNotes[4]).toBe(midiNotes[2]);
    expect(midiNotes.slice(4, 8).every((midi, index, notes) => index === 0 || midi > notes[index - 1])).toBe(true);
  });

  it('keeps every third and four-note group rising in all keys and scales', () => {
    for (const root of SCALE_ROOTS) {
      for (const { id: scaleType } of SCALE_OPTIONS) {
        for (const [mode, groupSize] of [['interval-thirds', 2], ['four-note-sequence', 4]] as const) {
          const midi = generatePracticeExercise({ bars: 4, mode, root, scaleType, tempo: 120 }).notes.map(toMidi);
          expect(midi).toHaveLength(32);
          const isRising = midi.every((note, index) => index % groupSize === 0 || note > midi[index - 1]);
          expect(isRising, `${root} ${scaleType} ${mode}: ${midi.join(',')}`).toBe(true);
        }
      }
    }
  });

  it('uses major scale notes when scale viewing is off', () => {
    const exercise = generatePracticeExercise({
      bars: 1,
      mode: 'scale-run',
      root: 'A',
      scaleType: 'off',
      tempo: 60,
    });

    expect(exercise.notes).toHaveLength(8);
    expect(exercise.notes[0].durationMs).toBe(500);
  });

  it('clamps generated bar counts to one through four', () => {
    expect(clampBars(0)).toBe(1);
    expect(clampBars(3)).toBe(3);
    expect(clampBars(8)).toBe(4);
  });
});
