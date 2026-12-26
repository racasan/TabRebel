import { describe, expect, it } from 'vitest';
import type { TabNoteEvent } from '../types/tab';
import {
  createSoundFontStep,
  FREEPATS_BANK,
  FREEPATS_LEGATO_PROGRAM,
  FREEPATS_ORIGINAL_SOUND_FONT_SHA256,
  FREEPATS_PROGRAM,
  FREEPATS_SOUND_FONT_SHA256,
  getNoteMidiKey,
  getNoteVelocity,
  getSoundFontMasterVolume,
} from './freePatsPlayer';

function note(overrides: Partial<TabNoteEvent> = {}): TabNoteEvent {
  return {
    id: 'note',
    trackId: 'track',
    string: 6,
    fret: 0,
    startMs: 0,
    durationMs: 500,
    sourceLine: 0,
    sourceColumn: 0,
    ...overrides,
  };
}

describe('FreePats SoundFont playback', () => {
  it('maps guitar strings and frets to MIDI keys', () => {
    expect(getNoteMidiKey(note({ string: 6, fret: 0 }))).toBe(40);
    expect(getNoteMidiKey(note({ string: 5, fret: 3 }))).toBe(48);
    expect(getNoteMidiKey(note({ string: 1, fret: 12 }))).toBe(76);
  });

  it('builds a bank-zero, program-zero chord with staggered attacks and note durations', () => {
    const step = createSoundFontStep([
      note({ id: 'low-e', string: 6, fret: 0, durationMs: 1000 }),
      note({ id: 'a', string: 5, fret: 3, durationMs: 500 }),
    ]);

    expect(step.bank).toBe(FREEPATS_BANK);
    expect(step.notes).toEqual([
      { channel: 5, durationTicks: 1920, key: 40, pitch: [{ semitones: 0, ticks: 0 }], program: FREEPATS_PROGRAM, startTicks: 29, velocity: 108 },
      { channel: 4, durationTicks: 960, key: 48, pitch: [{ semitones: 0, ticks: 0 }], program: FREEPATS_PROGRAM, startTicks: 23, velocity: 107 },
    ]);
    expect(step.totalTicks).toBe(1949);
  });

  it('steps through a bend finely and stays put while the pitch holds', () => {
    const [bent] = createSoundFontStep([
      note({ durationMs: 1000, pitchCurve: [[0, 0], [0.25, 2], [1, 2]] }),
    ]).notes;
    const semitones = bent.pitch.map((point) => point.semitones);
    const jumps = semitones.slice(1).map((value, index) => value - semitones[index]);

    expect(bent.pitch[0]).toEqual({ semitones: 0, ticks: 0 });
    expect(Math.max(...jumps)).toBeLessThan(0.05);
    expect(semitones[semitones.length - 1]).toBeCloseTo(2, 1);
    expect(bent.pitch[bent.pitch.length - 1].ticks).toBeLessThanOrEqual(483);
  });

  it('uses the unpicked sound only for notes that are not picked', () => {
    const { notes } = createSoundFontStep([
      note({ string: 1, techniques: [{ type: 'hammer-on', symbol: 'h', fromFret: 5 }] }),
      note({ string: 2, techniques: [{ type: 'pull-off', symbol: 'p', fromFret: 9 }] }),
      note({ string: 3, techniques: [{ type: 'tapping', symbol: 't' }] }),
      note({ string: 4, techniques: [{ type: 'vibrato', symbol: '~' }] }),
      note({ string: 5 }),
    ]);
    const [plain, legato] = [FREEPATS_PROGRAM, FREEPATS_LEGATO_PROGRAM];

    expect(notes.map((entry) => entry.program)).toEqual([legato, legato, legato, plain, plain]);
  });

  it('omits muted notes and keeps playable notes', () => {
    const step = createSoundFontStep([
      note({
        id: 'muted',
        fret: -1,
        techniques: [{ type: 'mute', symbol: 'x' }],
      }),
      note({ id: 'open', string: 1, fret: 0 }),
    ]);

    expect(step.notes.map((entry) => entry.key)).toEqual([64]);
  });

  it('clamps the SoundFont master volume', () => {
    expect(getSoundFontMasterVolume(-10)).toBe(0);
    expect(getSoundFontMasterVolume(70)).toBe(0.7);
    expect(getSoundFontMasterVolume(150)).toBe(1);
    expect(getSoundFontMasterVolume(Number.NaN)).toBe(0);
  });

  it('adds modest, deterministic velocity variation', () => {
    const first = note({ startMs: 0 });
    const repeat = note({ startMs: 500 });

    expect(getNoteVelocity(first)).toBe(getNoteVelocity(first));
    expect(getNoteVelocity(first)).toBeGreaterThanOrEqual(92);
    expect(getNoteVelocity(first)).toBeLessThanOrEqual(108);
    expect(getNoteVelocity(repeat)).toBeGreaterThanOrEqual(92);
    expect(getNoteVelocity(repeat)).toBeLessThanOrEqual(108);
    expect(getNoteVelocity(repeat)).not.toBe(getNoteVelocity(first));
  });

  it('records the original and revised CC0 SoundFont digests', () => {
    expect(FREEPATS_ORIGINAL_SOUND_FONT_SHA256).toBe(
      '7CB7D7BD109E618050D5622469723B192AD4B2587601CE7F7C98220017E984B8',
    );
    expect(FREEPATS_SOUND_FONT_SHA256).toBe(
      '3E39D100B1658AB2F6D8E2897072813C3972D5A5133EABEEC58E5A382C9DF95C',
    );
  });
});
