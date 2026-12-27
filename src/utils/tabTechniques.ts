import { getNotePitchName } from '../audio/guitarTuning';
import type { TabNoteEvent, TabTechnique } from '../types/tab';

const TECHNIQUE_LABELS: Record<TabTechnique['type'], string> = {
  'hammer-on': 'Hammer-on',
  'pull-off': 'Pull-off',
  'slide-up': 'Slide up',
  'slide-down': 'Slide down',
  bend: 'Bend',
  mute: 'Muted note',
  'ghost-note': 'Ghost note',
  vibrato: 'Vibrato',
  'wide-vibrato': 'Wide vibrato',
  'natural-harmonic': 'Natural harmonic',
  'artificial-harmonic': 'Artificial harmonic',
  'pinch-harmonic': 'Pinch harmonic',
  'tap-harmonic': 'Tap harmonic',
  'semi-harmonic': 'Semi harmonic',
  'feedback-harmonic': 'Feedback harmonic',
  tapping: 'Tapping',
  'palm-mute': 'Palm mute',
  trill: 'Trill',
  'tremolo-bar': 'Tremolo bar',
  'grace-note': 'Grace note',
};

const TECHNIQUE_MARKERS: Partial<Record<TabTechnique['type'], string>> = {
  mute: 'X',
};

export function getTechniqueHints(activeNotes: TabNoteEvent[]): string[] {
  const hints: string[] = [];

  for (const note of activeNotes) {
    for (const technique of note.techniques ?? []) {
      const hint = getTechniqueHint(technique);
      if (!hints.includes(hint)) hints.push(hint);
    }
  }

  return hints;
}

export function getTechniqueMarker(
  note: TabNoteEvent,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): string {
  const primaryTechnique = note.techniques?.[0];
  if (!primaryTechnique) {
    return getNotePitchName(note.string, note.fret, tuningMidi, pitchShiftSemitones);
  }

  return TECHNIQUE_MARKERS[primaryTechnique.type]
    ?? getNotePitchName(note.string, note.fret, tuningMidi, pitchShiftSemitones);
}

/** Quarter-tone bends end between two frets. */
export function formatBendFret(fret: number): string {
  return Number.isInteger(fret) ? String(fret) : `${Math.floor(fret)}½`;
}

/** A bend and every point where it turns around, such as "b9r7b9" for a bend that is released and bent again. */
export function formatBend(fret: number, semitones: readonly number[]): string {
  const moves = getMoves([0, ...semitones]);
  return moves.map((value, index) => (
    index > 0 && isTurn(moves, index)
      ? `${value > moves[index - 1] ? 'b' : 'r'}${formatBendFret(fret + value)}`
      : ''
  )).join('');
}

/** Every point where the tremolo bar turns around or stops, such as "bar -2 0" for a dip. */
export function formatTremoloBar(semitones: readonly number[]): string {
  const moves = getMoves(semitones);
  // The bar starts at rest, so that needs no mark.
  const turns = moves.filter((value, index) => (
    index === 0 ? value !== 0 || moves.length === 1 : isTurn(moves, index)
  ));
  return ['bar', ...turns.map(formatSemitones)].join(' ');
}

function getMoves(semitones: readonly number[]): number[] {
  return semitones.filter((value, index) => value !== semitones[index - 1]);
}

/** Whether a move after the first one ends or changes direction. */
function isTurn(moves: readonly number[], index: number): boolean {
  const after = moves[index + 1];
  return after === undefined || (moves[index] > moves[index - 1]) !== (after > moves[index]);
}

function formatSemitones(semitones: number): string {
  const size = Math.abs(semitones);
  const whole = Math.floor(size);
  const digits = size === whole ? String(whole) : `${whole || ''}½`;
  return `${semitones > 0 ? '+' : semitones < 0 ? '-' : ''}${digits}`;
}

function getTechniqueHint(technique: TabTechnique): string {
  if (technique.type === 'hammer-on' && technique.fromFret !== undefined) {
    return `${TECHNIQUE_LABELS[technique.type]} from ${technique.fromFret}`;
  }

  if (technique.type === 'pull-off' && technique.fromFret !== undefined) {
    return `${TECHNIQUE_LABELS[technique.type]} from ${technique.fromFret}`;
  }

  if ((technique.type === 'slide-up' || technique.type === 'slide-down') && technique.fromFret !== undefined) {
    return `${TECHNIQUE_LABELS[technique.type]} from ${technique.fromFret}`;
  }

  if (technique.type === 'bend' && technique.fromFret !== undefined) {
    return `${TECHNIQUE_LABELS[technique.type]} from ${technique.fromFret}`;
  }

  if (technique.type === 'bend' && technique.targetFret !== undefined) {
    return `${TECHNIQUE_LABELS[technique.type]} toward ${formatBendFret(technique.targetFret)}`;
  }

  if (technique.type === 'tremolo-bar' && technique.semitones !== undefined) {
    return `${TECHNIQUE_LABELS[technique.type]} ${formatSemitones(technique.semitones)}`;
  }

  if (technique.type === 'trill' && technique.targetFret !== undefined) {
    return `${TECHNIQUE_LABELS[technique.type]} with ${technique.targetFret}`;
  }

  return TECHNIQUE_LABELS[technique.type];
}
