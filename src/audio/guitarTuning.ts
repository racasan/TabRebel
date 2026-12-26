import type { StringNumber } from '../types/tab';

export const STANDARD_TUNING_MIDI: readonly number[] = [64, 59, 55, 50, 45, 40];
export const STANDARD_TUNING_LABELS: readonly string[] = ['e', 'B', 'G', 'D', 'A', 'E'];

const PITCH_CLASS_BY_LETTER: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const CHROMATIC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function parsePitchClassLabel(label: string): number | null {
  const trimmed = label.trim();
  const match = trimmed.match(/^([A-Ga-g])(#|b|♯|♭)?$/);
  if (!match) return null;
  const base = PITCH_CLASS_BY_LETTER[match[1].toUpperCase()];
  if (base === undefined) return null;
  const accidental = match[2] === '#' || match[2] === '♯'
    ? 1
    : match[2] === 'b' || match[2] === '♭'
      ? -1
      : 0;
  return (base + accidental + 12) % 12;
}

export function resolveTuningOpenMidi(
  tuning?: readonly string[],
  tuningMidi?: readonly number[],
): readonly number[] {
  if (
    tuningMidi &&
    tuningMidi.length === 6 &&
    tuningMidi.every((value) => Number.isFinite(value) && value >= 12 && value <= 108)
  ) {
    return tuningMidi;
  }

  if (!tuning || tuning.length !== 6) {
    return STANDARD_TUNING_MIDI;
  }

  return STANDARD_TUNING_MIDI.map((standardMidi, index) => {
    const targetPitchClass = parsePitchClassLabel(tuning[index] ?? '');
    if (targetPitchClass === null) return standardMidi;
    const standardPitchClass = standardMidi % 12;
    let delta = targetPitchClass - standardPitchClass;
    if (delta > 6) delta -= 12;
    if (delta < -6) delta += 12;
    // Prefer tuning downward on tritone ties (e.g., lowered tunings)
    if (delta === 6) delta = -6;
    return standardMidi + delta;
  });
}

export function getOpenStringMidi(
  string: StringNumber,
  tuningMidi?: readonly number[],
): number {
  const index = string - 1;
  const candidate = tuningMidi?.[index];
  return candidate !== undefined && Number.isFinite(candidate)
    ? candidate
    : STANDARD_TUNING_MIDI[index];
}

export function clampCapo(capo: number): number {
  if (!Number.isFinite(capo)) return 0;
  return Math.min(12, Math.max(0, Math.round(capo)));
}

export function clampTranspose(transpose: number): number {
  if (!Number.isFinite(transpose)) return 0;
  return Math.min(6, Math.max(-6, Math.round(transpose)));
}

export function getEffectivePitchShift(capo = 0, transpose = 0): number {
  return clampCapo(capo) + clampTranspose(transpose);
}

export function getNotePitchName(
  string: StringNumber,
  fret: number,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): string {
  if (fret < 0) return 'X';
  const midi = getOpenStringMidi(string, tuningMidi) + fret + pitchShiftSemitones;
  return CHROMATIC_NAMES[((midi % 12) + 12) % 12];
}

export function getTuningDisplayLabels(tuning?: readonly string[]): string[] {
  if (!tuning || tuning.length !== 6) {
    return [...STANDARD_TUNING_LABELS];
  }
  return tuning.map((label, index) => {
    const trimmed = label.trim();
    if (!trimmed) return STANDARD_TUNING_LABELS[index];
    if (index === 0 && trimmed.toUpperCase() === 'E') return 'e';
    return trimmed;
  });
}
