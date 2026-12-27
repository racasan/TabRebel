import type { StringNumber, TabPitchPoint, TabTechnique } from '../../types/tab';
import { formatBendFret, formatTremoloBar } from '../../utils/tabTechniques';
import type { GpGrace } from './graceNotes';
import { addPitchCurves, getTrillCurve } from '../../utils/pitchCurves';

export type GpHarmonicType = Extract<TabTechnique['type'], `${string}-harmonic`>;

export type GpVibrato = 'slight' | 'wide';

export interface GpHarmonic {
  type: GpHarmonicType;
  /** How far above its written fret the harmonic sounds. */
  semitones: number;
}

export interface GpTrill {
  /** The fret that alternates with the written one. */
  fret: number;
  /** Length of each note in the trill. */
  noteTicks: number;
}

/** Effects written on one note in the file. */
export interface GpNoteEffects {
  /** Position from 0 to 1 within the written note, and semitones above its fret. */
  bend: Array<{ position: number; semitones: number }>;
  slideIn?: 'up' | 'down';
  slideOut?: 'up' | 'down';
  /** How GP3 and GP4 mark a note that is connected to the next one on its string. */
  leadsTo?: 'slide' | 'hammer-pull';
  vibrato?: GpVibrato;
  harmonic?: GpHarmonic;
  isPalmMuted?: boolean;
  isTapped?: boolean;
  trill?: GpTrill;
  /** Tremolo bar movement, in the same form as a bend. */
  bar?: GpNoteEffects['bend'];
}

interface GpPitchPoint {
  tick: number;
  semitones: number;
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
  bend?: GpPitchPoint[];
  bar?: GpPitchPoint[];
  slideIn?: 'up' | 'down';
  slideOut?: 'up' | 'down';
  leadsTo?: 'slide' | 'hammer-pull';
  vibrato?: GpVibrato;
  harmonic?: GpHarmonic;
  isPalmMuted?: boolean;
  isTapped?: boolean;
  trill?: GpTrill;
  grace?: GpGrace;
  /** The fret of the main note that this grace note is bent up to. */
  bendsInto?: number;
  /** The note this one is hammered, pulled, slid, or bent from. */
  reachedFrom?: { fret: number; by: 'slide' | 'hammer-pull' | 'bend' };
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

export function getWidestVibrato(...vibratos: Array<GpVibrato | undefined>): GpVibrato | undefined {
  return vibratos.find((vibrato) => vibrato === 'wide') ?? vibratos.find(Boolean);
}

/** Adds the effects of a written note, which may be a tied continuation of `note`. */
export function addNoteEffects(note: GpNote, effects: GpNoteEffects, startTick: number, endTick: number): void {
  const toTicks = (points: GpNoteEffects['bend']) => points.map(({ position, semitones }) => ({
    tick: startTick + position * (endTick - startTick),
    semitones,
  }));
  if (effects.bend.length > 0) note.bend = [...(note.bend ?? []), ...toTicks(effects.bend)];
  if (effects.bar?.length) {
    // The bar is at rest until the tied beat that moves it.
    const atRest = startTick > note.startTick ? [{ tick: startTick, semitones: 0 }] : [];
    note.bar = [...(note.bar ?? atRest), ...toTicks(effects.bar)];
  }
  note.slideIn ??= effects.slideIn;
  note.vibrato = getWidestVibrato(note.vibrato, effects.vibrato);
  note.trill ??= effects.trill;
  // These belong to the attack, so a tied continuation does not change them.
  if (startTick === note.startTick) {
    note.harmonic = effects.harmonic;
    note.isPalmMuted = effects.isPalmMuted;
    note.isTapped = effects.isTapped;
  }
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
      note.reachedFrom = { fret: previous.fret, by: previous.leadsTo };
    }
    lastByString.set(note.string, note);
  });
}

export interface NoteTechniques {
  techniques: TabTechnique[];
  pitchCurve?: TabPitchPoint[];
  /** Symbols drawn before and after the fret, such as the h in 5h7, the tr7 in 5tr7, and the brackets in <12>. */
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

  if (note.isTapped) {
    techniques.push({ type: 'tapping', symbol: 'T' });
    lead += prefix.length;
    prefix += 'T';
  }

  if (note.isPalmMuted) techniques.push({ type: 'palm-mute', symbol: 'P.M.' });

  if (note.harmonic) {
    const [open, close] = note.harmonic.type === 'natural-harmonic' ? '<>' : '[]';
    techniques.push({ ...note.harmonic, symbol: open + close });
    prefix += open;
    suffix = close;
    lead += open.length;
  }

  const bend = note.bend ?? [];
  const highest = Math.max(0, ...bend.map((point) => point.semitones));
  if (highest > 0) {
    pitchCurve = toPitchCurve(note, bend);
    techniques.push({ type: 'bend', symbol: 'b', targetFret: note.fret + highest });
    suffix += `b${formatBendFret(note.fret + highest)}`;
    const last = bend[bend.length - 1].semitones;
    if (last < highest) suffix += `r${formatBendFret(note.fret + last)}`;
  }

  // The main note after it shows the target, as in 5b7.
  if (note.bendsInto !== undefined) {
    techniques.push({ type: 'bend', symbol: 'b', targetFret: note.bendsInto });
    pitchCurve ??= [[0, 0], [1, note.bendsInto - note.fret]];
  }

  if (note.trill && note.trill.fret !== note.fret) {
    const { fret, noteTicks } = note.trill;
    techniques.push({ type: 'trill', symbol: 'tr', targetFret: fret });
    suffix += `tr${fret}`;
    pitchCurve ??= getTrillCurve(note.endTick - note.startTick, noteTicks, fret - note.fret);
  }

  if (note.vibrato) {
    const vibrato: TabTechnique = note.vibrato === 'wide'
      ? { type: 'wide-vibrato', symbol: '~~' }
      : { type: 'vibrato', symbol: '~' };
    techniques.push(vibrato);
    suffix += vibrato.symbol;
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

  if (note.grace) techniques.push({ type: 'grace-note', symbol: 'g' });

  const bar = note.bar ?? [];
  const furthest = bar.reduce((found, { semitones }) => (Math.abs(semitones) > Math.abs(found) ? semitones : found), 0);
  if (furthest !== 0) {
    techniques.push({
      type: 'tremolo-bar',
      symbol: formatTremoloBar(bar.map(({ semitones }) => semitones)),
      semitones: furthest,
    });
    const barCurve = toPitchCurve(note, bar);
    pitchCurve = pitchCurve ? addPitchCurves(pitchCurve, barCurve) : barCurve;
  }

  return { techniques, ...(pitchCurve ? { pitchCurve } : {}), prefix, suffix, lead };
}

function getArrival(note: GpNote): TabTechnique | null {
  const from = note.reachedFrom;
  if (from && from.fret >= 0 && from.fret !== note.fret) {
    const isUp = note.fret > from.fret;
    if (from.by === 'bend') return { type: 'bend', symbol: 'b', fromFret: from.fret };
    if (from.by === 'slide') return { ...getSlide(isUp), fromFret: from.fret };
    // The picking hand taps the note, so the fretting hand does not hammer or pull it.
    if (note.isTapped) return null;
    return isUp
      ? { type: 'hammer-on', symbol: 'h', fromFret: from.fret }
      : { type: 'pull-off', symbol: 'p', fromFret: from.fret };
  }
  return note.slideIn ? getSlide(note.slideIn === 'up') : null;
}

function getSlide(isUp: boolean): TabTechnique {
  return isUp ? { type: 'slide-up', symbol: '/' } : { type: 'slide-down', symbol: '\\' };
}

function toPitchCurve(note: GpNote, points: GpPitchPoint[]): TabPitchPoint[] {
  const length = Math.max(1, note.endTick - note.startTick);
  return points.map(({ tick, semitones }) => [roundPosition((tick - note.startTick) / length), semitones]);
}

function roundPosition(position: number): number {
  return Math.round(position * 1000) / 1000;
}
