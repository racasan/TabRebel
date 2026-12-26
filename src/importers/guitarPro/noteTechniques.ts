import type { StringNumber, TabPitchPoint, TabTechnique } from '../../types/tab';
import { formatBendFret } from '../../utils/tabTechniques';

export type GpHarmonicType = Extract<TabTechnique['type'], `${string}-harmonic`>;

export interface GpHarmonic {
  type: GpHarmonicType;
  /** How far above its written fret the harmonic sounds. */
  semitones: number;
}

/** Effects written on one note in the file. */
export interface GpNoteEffects {
  /** Position from 0 to 1 within the written note, and semitones above its fret. */
  bend: Array<{ position: number; semitones: number }>;
  slideIn?: 'up' | 'down';
  slideOut?: 'up' | 'down';
  /** How GP3 and GP4 mark a note that is connected to the next one on its string. */
  leadsTo?: 'slide' | 'hammer-pull';
  hasVibrato?: boolean;
  harmonic?: GpHarmonic;
}

// Positions stay in ticks until the whole file is read, because a tempo change in one
// track applies to every track.
export interface GpNote {
  string: StringNumber;
  fret: number;
  startTick: number;
  endTick: number;
  measure: number;
  beat: number;
  bend?: Array<{ tick: number; semitones: number }>;
  slideIn?: 'up' | 'down';
  slideOut?: 'up' | 'down';
  leadsTo?: 'slide' | 'hammer-pull';
  hasVibrato?: boolean;
  harmonic?: GpHarmonic;
  /** The note this one is hammered, pulled, or slid from. */
  reachedFrom?: { fret: number; isSlide: boolean };
}

export const NO_NOTE_EFFECTS: GpNoteEffects = { bend: [] };

// How far a connected note may be, as in alphaTab.
const MAX_BARS_TO_NEXT_NOTE = 3;
// A slide out has no target fret. alphaTab moves six frets in the last quarter of the note.
const SLIDE_OUT_START = 0.75;
const SLIDE_OUT_FRETS = 6;
const HIGHEST_FRET = 24;
const OCTAVE = 12;
// Semitones a string rings above its open pitch when touched at a fret, as in alphaTab.
const HARMONIC_INTERVALS: Record<number, number | undefined> = {
  2: 36, 3: 31, 4: 28, 5: 24, 7: 19, 8: 36, 9: 28, 10: 34, 12: 12,
  14: 34, 15: 34, 16: 28, 17: 36, 19: 19, 21: 36, 22: 36, 24: 24,
};

export function getHarmonicInterval(touchedFret: number): number {
  return HARMONIC_INTERVALS[touchedFret] ?? OCTAVE;
}

/** Natural harmonics ring from the open string, so their fret only says where to touch it. */
export function getNaturalHarmonic(fret: number): GpHarmonic {
  return { type: 'natural-harmonic', semitones: getHarmonicInterval(fret) - fret };
}

/** Adds the effects of a written note, which may be a tied continuation of `note`. */
export function addNoteEffects(note: GpNote, effects: GpNoteEffects, startTick: number, endTick: number): void {
  if (effects.bend.length > 0) {
    note.bend = [
      ...(note.bend ?? []),
      ...effects.bend.map(({ position, semitones }) => ({
        tick: startTick + position * (endTick - startTick),
        semitones,
      })),
    ];
  }
  note.slideIn ??= effects.slideIn;
  note.hasVibrato ||= effects.hasVibrato;
  if (startTick === note.startTick) note.harmonic = effects.harmonic;
  // Only the last of several tied notes can lead anywhere.
  note.slideOut = effects.slideOut;
  note.leadsTo = effects.leadsTo;
}

/** Connects the notes of one GP3 or GP4 track, which only mark where a slide or legato starts. */
export function linkNextNotes(notes: GpNote[]): void {
  const lastByString = new Map<StringNumber, GpNote>();
  notes.forEach((note) => {
    const previous = lastByString.get(note.string);
    if (previous?.leadsTo && note.measure - previous.measure <= MAX_BARS_TO_NEXT_NOTE) {
      note.reachedFrom = { fret: previous.fret, isSlide: previous.leadsTo === 'slide' };
    }
    lastByString.set(note.string, note);
  });
}

export interface NoteTechniques {
  techniques: TabTechnique[];
  pitchCurve?: TabPitchPoint[];
  /** Symbols drawn before and after the fret, such as the h in 5h7, the b9 in 7b9, and the brackets in <12>. */
  prefix: string;
  suffix: string;
  /** Columns needed before the fret on top of the usual gap, which fits an h, p, or slide. */
  lead: number;
}

export function getNoteTechniques(note: GpNote): NoteTechniques {
  const techniques: TabTechnique[] = [];
  let pitchCurve: TabPitchPoint[] | undefined;
  let prefix = '';
  let suffix = '';
  let lead = 0;

  const arrival = getArrival(note);
  if (arrival) {
    techniques.push(arrival);
    prefix = arrival.symbol;
  }

  if (note.harmonic) {
    const [open, close] = note.harmonic.type === 'natural-harmonic' ? '<>' : '[]';
    techniques.push({ ...note.harmonic, symbol: open + close });
    prefix += open;
    suffix = close;
    lead = open.length;
  }

  const bend = note.bend ?? [];
  const highest = Math.max(0, ...bend.map((point) => point.semitones));
  if (highest > 0) {
    const length = Math.max(1, note.endTick - note.startTick);
    pitchCurve = bend.map(({ tick, semitones }) => [roundPosition((tick - note.startTick) / length), semitones]);
    techniques.push({ type: 'bend', symbol: 'b', targetFret: note.fret + highest });
    suffix += `b${formatBendFret(note.fret + highest)}`;
    const last = bend[bend.length - 1].semitones;
    if (last < highest) suffix += `r${formatBendFret(note.fret + last)}`;
  }

  if (note.hasVibrato) {
    techniques.push({ type: 'vibrato', symbol: '~' });
    suffix += '~';
  }

  const slideOutFrets = note.slideOut === 'up'
    ? Math.min(SLIDE_OUT_FRETS, HIGHEST_FRET - note.fret)
    : note.slideOut === 'down' ? -Math.min(SLIDE_OUT_FRETS, note.fret) : 0;
  if (slideOutFrets !== 0) {
    const slide = getSlide(note.slideOut === 'up');
    techniques.push(slide);
    suffix += slide.symbol;
    pitchCurve ??= [[SLIDE_OUT_START, 0], [1, slideOutFrets]];
  }

  return { techniques, ...(pitchCurve ? { pitchCurve } : {}), prefix, suffix, lead };
}

function getArrival(note: GpNote): TabTechnique | null {
  const from = note.reachedFrom;
  if (from && from.fret >= 0 && from.fret !== note.fret) {
    const isUp = note.fret > from.fret;
    if (from.isSlide) return { ...getSlide(isUp), fromFret: from.fret };
    return isUp
      ? { type: 'hammer-on', symbol: 'h', fromFret: from.fret }
      : { type: 'pull-off', symbol: 'p', fromFret: from.fret };
  }
  return note.slideIn ? getSlide(note.slideIn === 'up') : null;
}

function getSlide(isUp: boolean): TabTechnique {
  return isUp ? { type: 'slide-up', symbol: '/' } : { type: 'slide-down', symbol: '\\' };
}

function roundPosition(position: number): number {
  return Math.round(position * 1000) / 1000;
}
