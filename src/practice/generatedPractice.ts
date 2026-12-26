import { getStringOpenMidi } from '../audio/noteAudio';
import {
  getScaleMarkers,
  getScaleToneNames,
  type ScaleRoot,
  type ScaleType,
} from '../components/guitarNeckModel';
import type { StringNumber, TabNoteEvent } from '../types/tab';

export type GeneratedExerciseMode = 'scale-run' | 'interval-thirds' | 'four-note-sequence';

export interface GeneratedPracticeInput {
  bars: number;
  mode: GeneratedExerciseMode;
  root: ScaleRoot;
  scaleType: ScaleType;
  tempo: number;
}

export interface GeneratedPracticeExercise {
  title: string;
  notes: TabNoteEvent[];
}

export interface GeneratedPracticeTab {
  notes: TabNoteEvent[];
  tabText: string;
  flippedTabText: string;
}

const NOTES_PER_BAR = 8;

interface ExerciseScaleMarker {
  string: StringNumber;
  fret: number;
  note: string;
  degreeIndex: number;
  midi: number;
}

export function generatePracticeExercise({
  bars,
  mode,
  root,
  scaleType,
  tempo,
}: GeneratedPracticeInput): GeneratedPracticeExercise {
  const barCount = clampBars(bars);
  const exerciseScaleType = scaleType === 'off' ? 'major' : scaleType;
  const noteCount = barCount * NOTES_PER_BAR;
  const durationMs = getEighthNoteDurationMs(tempo);
  const scaleNotes = getExerciseScaleNotes(root, exerciseScaleType);
  const markers = mode === 'scale-run'
    ? resolvePatternMarkers(
        getScaleRunIndexes(noteCount, getScaleToneNames(root, exerciseScaleType).length),
        scaleNotes,
      )
    : getSequenceMarkers(mode, noteCount, scaleNotes);

  return {
    title: `${barCount} ${barCount === 1 ? 'bar' : 'bars'} ${getExerciseModeLabel(mode)}`,
    notes: markers.map((marker, noteIndex) => {
      return {
        id: `generated-${mode}-${noteIndex}`,
        trackId: 'generated-practice',
        measure: Math.floor(noteIndex / NOTES_PER_BAR) + 1,
        beat: (noteIndex % NOTES_PER_BAR) / 2 + 1,
        string: marker.string,
        fret: marker.fret,
        startMs: noteIndex * durationMs,
        durationMs,
        sourceLine: 0,
        sourceColumn: noteIndex,
      };
    }),
  };
}

export function formatGeneratedPracticeTab(exercise: GeneratedPracticeExercise): GeneratedPracticeTab {
  const stringRows: Array<{ label: string; string: StringNumber }> = [
    { label: 'e', string: 1 },
    { label: 'B', string: 2 },
    { label: 'G', string: 3 },
    { label: 'D', string: 4 },
    { label: 'A', string: 5 },
    { label: 'E', string: 6 },
  ];
  const slotWidth = 3;
  const prefixLength = 2;
  const sortedNotes = [...exercise.notes].sort((a, b) => a.startMs - b.startMs || a.string - b.string);
  const noteColumns = new Map<string, number>();
  const rowBodies = new Map<StringNumber, string[]>(
    stringRows.map((row) => [row.string, Array.from({ length: Math.max(1, sortedNotes.length * slotWidth) }, () => '-')]),
  );

  sortedNotes.forEach((note, noteIndex) => {
    const column = noteIndex * slotWidth;
    const body = rowBodies.get(note.string);
    if (!body) return;

    String(note.fret)
      .split('')
      .forEach((char, offset) => {
        body[column + offset] = char;
      });
    noteColumns.set(note.id, prefixLength + column);
  });

  const tabLines = stringRows.map((row) => `${row.label}|${rowBodies.get(row.string)?.join('') ?? '-'}`);
  const lineByString = new Map<StringNumber, number>(stringRows.map((row, index) => [row.string, index]));
  const notes = sortedNotes.map((note) => ({
    ...note,
    sourceLine: lineByString.get(note.string) ?? note.sourceLine,
    sourceColumn: noteColumns.get(note.id) ?? note.sourceColumn,
  }));

  return {
    notes,
    tabText: tabLines.join('\n'),
    flippedTabText: [...tabLines].reverse().join('\n'),
  };
}

export function clampBars(bars: number): number {
  return Math.min(4, Math.max(1, Math.round(Number.isFinite(bars) ? bars : 1)));
}

function getEighthNoteDurationMs(tempo: number): number {
  const safeTempo = Math.min(260, Math.max(30, Math.round(Number.isFinite(tempo) ? tempo : 120)));
  return Math.round((30_000 / safeTempo) * 1000) / 1000;
}

function getExerciseScaleNotes(root: ScaleRoot, scaleType: Exclude<ScaleType, 'off'>): ExerciseScaleMarker[] {
  const scaleToneNames = getScaleToneNames(root, scaleType);
  const degreeByNote = new Map(scaleToneNames.map((note, index) => [note, index]));
  const notes = getScaleMarkers(root, scaleType, 12)
    .map((marker) => ({
      ...marker,
      degreeIndex: degreeByNote.get(marker.note) ?? 0,
      midi: getStringOpenMidi(marker.string) + marker.fret,
    }))
    .filter((marker) => marker.midi >= 48 && marker.midi <= 76)
    .sort((a, b) => a.midi - b.midi || b.string - a.string || a.fret - b.fret);

  return notes.length > 0
    ? notes
    : getScaleMarkers(root, scaleType, 12).map((marker) => ({
        ...marker,
        degreeIndex: degreeByNote.get(marker.note) ?? 0,
        midi: getStringOpenMidi(marker.string) + marker.fret,
      }));
}

function getExerciseModeLabel(mode: GeneratedExerciseMode) {
  if (mode === 'interval-thirds') return 'thirds';
  if (mode === 'four-note-sequence') return 'sequence';
  return 'scale run';
}

const SEQUENCES: Record<Exclude<GeneratedExerciseMode, 'scale-run'>, { offsets: number[]; stride: number }> = {
  'interval-thirds': { offsets: [0, 2], stride: 1 },
  'four-note-sequence': { offsets: [0, 1, 2, 3], stride: 2 },
};

/**
 * Repeats a small shape up the scale from the lowest root, then back down when it runs out
 * of notes, so every repeat keeps the same intervals.
 */
function getSequenceMarkers(
  mode: Exclude<GeneratedExerciseMode, 'scale-run'>,
  noteCount: number,
  scaleNotes: ExerciseScaleMarker[],
): ExerciseScaleMarker[] {
  const { offsets, stride } = SEQUENCES[mode];
  const ladder = getScaleLadder(scaleNotes);
  const lastRepeat = Math.max(0, Math.floor((ladder.length - 1 - offsets[offsets.length - 1]) / stride));

  return Array.from({ length: noteCount }, (_, index) => {
    const repeat = getBouncedIndex(Math.floor(index / offsets.length), lastRepeat);
    return ladder[repeat * stride + offsets[index % offsets.length]];
  });
}

/** One marker per pitch, from the lowest root up, at the lowest fret that plays it. */
function getScaleLadder(scaleNotes: ExerciseScaleMarker[]): ExerciseScaleMarker[] {
  const lowestRoot = scaleNotes.find((marker) => marker.degreeIndex === 0) ?? scaleNotes[0];
  const markerByMidi = new Map<number, ExerciseScaleMarker>();
  scaleNotes.forEach((marker) => {
    const current = markerByMidi.get(marker.midi);
    if (marker.midi >= lowestRoot.midi && (!current || marker.fret < current.fret)) {
      markerByMidi.set(marker.midi, marker);
    }
  });
  return [...markerByMidi.values()].sort((a, b) => a.midi - b.midi);
}

/** Counts 0, 1, ... last, ... 1, 0, 1, ... */
function getBouncedIndex(index: number, last: number): number {
  if (last === 0) return 0;
  const position = index % (last * 2);
  return position <= last ? position : last * 2 - position;
}

function resolvePatternMarkers(patternIndexes: number[], scaleNotes: ExerciseScaleMarker[]) {
  let currentMidi: number | null = null;
  const scaleLength = Math.max(1, Math.max(...scaleNotes.map((marker) => marker.degreeIndex)) + 1);

  return patternIndexes.map((degreeIndex, index) => {
    const previousDegree = index > 0 ? patternIndexes[index - 1] : null;
    const direction = previousDegree === null || degreeIndex >= previousDegree ? 'ascending' : 'descending';
    const marker = getClosestMarkerForDegree(scaleNotes, degreeIndex % scaleLength, currentMidi, direction);
    currentMidi = marker.midi;
    return marker;
  });
}

function getClosestMarkerForDegree(
  scaleNotes: ExerciseScaleMarker[],
  degreeIndex: number,
  currentMidi: number | null,
  direction: 'ascending' | 'descending',
) {
  const candidates = scaleNotes.filter((marker) => marker.degreeIndex === degreeIndex);
  const sortedCandidates = candidates.length > 0 ? candidates : scaleNotes;
  if (currentMidi === null) return sortedCandidates[0];

  const directionalCandidates = sortedCandidates.filter((marker) =>
    direction === 'ascending' ? marker.midi >= currentMidi : marker.midi <= currentMidi,
  );
  const searchCandidates = directionalCandidates.length > 0 ? directionalCandidates : sortedCandidates;

  return [...searchCandidates].sort((a, b) => {
    const distance = Math.abs(a.midi - currentMidi) - Math.abs(b.midi - currentMidi);
    if (distance !== 0) return distance;
    return a.fret - b.fret || a.string - b.string;
  })[0];
}

function getScaleRunIndexes(noteCount: number, scaleLength: number): number[] {
  if (scaleLength <= 1) return Array.from({ length: noteCount }, () => 0);
  const octaveScaleLength = scaleLength + 1;
  const firstHalfCount = Math.ceil(noteCount / 2);

  return Array.from({ length: noteCount }, (_, index) => {
    if (index < firstHalfCount) return index % octaveScaleLength;
    const position = (index - firstHalfCount) % octaveScaleLength;
    return position === 0 ? scaleLength : scaleLength - position;
  });
}
