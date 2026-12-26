import { getOpenStringMidi, getTuningDisplayLabels } from '../audio/guitarTuning';
import type { StringNumber } from '../types/tab';

export type NeckFretPage = 'low' | 'high';

export interface NeckFretWindow {
  boundaryStart: number;
  endFret: number;
  label: string;
  page: NeckFretPage;
  startFret: number;
}

export interface NeckStringRow {
  label: string;
  string: StringNumber;
}

export interface DoubleFretInlay {
  fret: number;
  upperString: StringNumber;
  lowerString: StringNumber;
}

export type ScaleRoot = 'C' | 'C#' | 'D' | 'Eb' | 'E' | 'F' | 'F#' | 'G' | 'Ab' | 'A' | 'Bb' | 'B';

export type ScaleType =
  | 'off'
  | 'major'
  | 'minor'
  | 'ionian'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'aeolian'
  | 'locrian'
  | 'major-pentatonic'
  | 'minor-pentatonic'
  | 'major-blues'
  | 'minor-blues';

export interface ScaleOption {
  id: ScaleType;
  label: string;
  intervals: number[];
  degrees: string[];
}

export interface ScaleMarker {
  string: StringNumber;
  fret: number;
  note: string;
  isRoot: boolean;
}

const CHROMATIC_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const ROOT_PITCH_CLASS: Record<ScaleRoot, number> = {
  C: 0,
  'C#': 1,
  D: 2,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  Ab: 8,
  A: 9,
  Bb: 10,
  B: 11,
};

const OPEN_STRING_PITCH_CLASS: Record<StringNumber, number> = {
  1: 4,
  2: 11,
  3: 7,
  4: 2,
  5: 9,
  6: 4,
};

const NECK_FRET_WINDOWS: Record<NeckFretPage, NeckFretWindow> = {
  low: {
    boundaryStart: 0,
    endFret: 12,
    label: '0–12',
    page: 'low',
    startFret: 0,
  },
  high: {
    boundaryStart: 12,
    endFret: 24,
    label: '13–24',
    page: 'high',
    startFret: 13,
  },
};

export const SCALE_ROOTS: ScaleRoot[] = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export const SCALE_OPTIONS: ScaleOption[] = [
  { id: 'off', label: 'Off', intervals: [], degrees: [] },
  { id: 'major', label: 'Major Scale', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: ['1', '2', '3', '4', '5', '6', '7'] },
  { id: 'minor', label: 'Minor Scale', intervals: [0, 2, 3, 5, 7, 8, 10], degrees: ['1', '2', 'b3', '4', '5', 'b6', 'b7'] },
  { id: 'ionian', label: 'Ionian', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: ['1', '2', '3', '4', '5', '6', '7'] },
  { id: 'dorian', label: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10], degrees: ['1', '2', 'b3', '4', '5', '6', 'b7'] },
  { id: 'phrygian', label: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10], degrees: ['1', 'b2', 'b3', '4', '5', 'b6', 'b7'] },
  { id: 'lydian', label: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11], degrees: ['1', '2', '3', '#4', '5', '6', '7'] },
  { id: 'mixolydian', label: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10], degrees: ['1', '2', '3', '4', '5', '6', 'b7'] },
  { id: 'aeolian', label: 'Aeolian', intervals: [0, 2, 3, 5, 7, 8, 10], degrees: ['1', '2', 'b3', '4', '5', 'b6', 'b7'] },
  { id: 'locrian', label: 'Locrian', intervals: [0, 1, 3, 5, 6, 8, 10], degrees: ['1', 'b2', 'b3', '4', 'b5', 'b6', 'b7'] },
  { id: 'major-pentatonic', label: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9], degrees: ['1', '2', '3', '5', '6'] },
  { id: 'minor-pentatonic', label: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10], degrees: ['1', 'b3', '4', '5', 'b7'] },
  { id: 'major-blues', label: 'Major Blues', intervals: [0, 2, 3, 4, 7, 9], degrees: ['1', '2', '#2', '3', '5', '6'] },
  { id: 'minor-blues', label: 'Minor Blues', intervals: [0, 3, 5, 6, 7, 10], degrees: ['1', 'b3', '4', 'b5', '5', 'b7'] },
];

export function getNeckStringRows(tuning?: readonly string[]): NeckStringRow[] {
  const labels = getTuningDisplayLabels(tuning);
  return [
    { label: labels[5], string: 6 },
    { label: labels[4], string: 5 },
    { label: labels[3], string: 4 },
    { label: labels[2], string: 3 },
    { label: labels[1], string: 2 },
    { label: labels[0], string: 1 },
  ];
}

export function getNeckFretWindow(page: NeckFretPage): NeckFretWindow {
  return NECK_FRET_WINDOWS[page];
}

export function getAutoFretPage(
  notes: Array<{ fret: number }>,
  currentPage: NeckFretPage,
): NeckFretPage {
  const pages = new Set(
    notes
      .map((note) => getFretPage(note.fret))
      .filter((page): page is NeckFretPage => page !== null),
  );
  return pages.size === 1 ? Array.from(pages)[0] : currentPage;
}

export function getFretPage(fret: number): NeckFretPage | null {
  if (fret >= 0 && fret <= 12) return 'low';
  if (fret >= 13 && fret <= 24) return 'high';
  return null;
}

export function isFretInWindow(fret: number, page: NeckFretPage): boolean {
  if (fret < 0) return true;
  const window = getNeckFretWindow(page);
  return fret >= window.startFret && fret <= window.endFret;
}

export function getFretPositionInWindow(fret: number, page: NeckFretPage): number | null {
  if (!isFretInWindow(fret, page) || fret < 0) return null;
  const window = getNeckFretWindow(page);
  if (page === 'low' && fret === 0) return 0;
  return fret - window.boundaryStart - 0.5;
}

export function getFretBoundaryValues(page: NeckFretPage): number[] {
  const { boundaryStart } = getNeckFretWindow(page);
  return Array.from({ length: 13 }, (_, index) => boundaryStart + index);
}

export function getFretInlayPositions(page: NeckFretPage = 'low'): number[] {
  return page === 'low' ? [3, 5, 7, 9] : [15, 17, 19, 21];
}

export function getDoubleFretInlays(page: NeckFretPage = 'low'): DoubleFretInlay[] {
  const fret = page === 'low' ? 12 : 24;
  return [
    { fret, upperString: 2, lowerString: 3 },
    { fret, upperString: 4, lowerString: 5 },
  ];
}

export function getScaleToneNames(root: ScaleRoot, scaleType: ScaleType): string[] {
  const option = getScaleOption(scaleType);
  if (!option || option.id === 'off') return [];

  return option.intervals.map((interval, index) => {
    const pitchClass = normalizePitchClass(ROOT_PITCH_CLASS[root] + interval);
    return spellScaleTone(root, option.degrees[index], pitchClass);
  });
}

export function getScaleMarkers(root: ScaleRoot, scaleType: ScaleType, fretCount = 12): ScaleMarker[] {
  return getScaleMarkersForRange(root, scaleType, 0, fretCount);
}

export function getScaleMarkersForRange(
  root: ScaleRoot,
  scaleType: ScaleType,
  startFret: number,
  endFret: number,
  tuningMidi?: readonly number[],
): ScaleMarker[] {
  const option = getScaleOption(scaleType);
  if (!option || option.id === 'off') return [];

  const rootPitchClass = ROOT_PITCH_CLASS[root];
  const noteByPitchClass = new Map(
    option.intervals.map((interval, index) => {
      const pitchClass = normalizePitchClass(rootPitchClass + interval);
      return [pitchClass, spellScaleTone(root, option.degrees[index], pitchClass)] as const;
    }),
  );

  return getNeckStringRows().flatMap((row) => {
    const openPitchClass = tuningMidi
      ? normalizePitchClass(getOpenStringMidi(row.string, tuningMidi))
      : OPEN_STRING_PITCH_CLASS[row.string];
    return Array.from({ length: Math.max(0, endFret - startFret + 1) }, (_, index) => {
      const fret = startFret + index;
      const pitchClass = normalizePitchClass(openPitchClass + fret);
      const note = noteByPitchClass.get(pitchClass);
      if (!note) return null;
      return {
        string: row.string,
        fret,
        note,
        isRoot: pitchClass === rootPitchClass,
      };
    }).filter((marker): marker is ScaleMarker => marker !== null);
  });
}

function getScaleOption(scaleType: ScaleType) {
  return SCALE_OPTIONS.find((option) => option.id === scaleType);
}

function normalizePitchClass(value: number) {
  return ((value % 12) + 12) % 12;
}

function spellScaleTone(root: ScaleRoot, degree: string, pitchClass: number) {
  const naturalLetter = getDegreeLetter(root[0], degree);
  if (!naturalLetter) return CHROMATIC_SHARP[pitchClass];

  const naturalPitchClass = ROOT_PITCH_CLASS[naturalLetter as ScaleRoot];
  const accidental = normalizePitchClass(pitchClass - naturalPitchClass);
  if (accidental === 0) return naturalLetter;
  if (accidental === 1) return `${naturalLetter}#`;
  if (accidental === 11) return `${naturalLetter}b`;
  return CHROMATIC_SHARP[pitchClass];
}

function getDegreeLetter(rootLetter: string, degree: string) {
  const degreeNumber = Number(degree.replace(/[^1-7]/g, ''));
  if (!degreeNumber) return null;

  const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const rootIndex = letters.indexOf(rootLetter);
  if (rootIndex === -1) return null;

  return letters[(rootIndex + degreeNumber - 1) % letters.length];
}
