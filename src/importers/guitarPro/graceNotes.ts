import type * as AlphaTab from '@coderline/alphatab';
import { addNoteEffects, type GpNote, type GpNoteEffects } from './noteTechniques';

/** Where a grace note sits among the grace notes of its beat. */
export interface GpGrace {
  /** Ticks after the first of them. */
  offsetTicks: number;
  ticks: number;
  /** Starts with the beat and delays its notes, instead of sounding just before it. */
  isOnBeat: boolean;
  /** The string is bent until it sounds like the main note. */
  bendsIntoNote?: boolean;
  /** Tied to the main note, so both are one note. */
  isHeld?: boolean;
}

// How GP3, GP4, and GP5 files store the length: a 32nd, a 24th, or a 16th note.
const GRACE_TICKS_BY_CODE: Record<number, number> = { 1: 120, 2: 160, 3: 240 };
const DEFAULT_GRACE_TICKS = 120;
// Fret and loudness come first.
const GRACE_TRANSITION_OFFSET = 2;
const GRACE_LENGTH_OFFSET = 3;
/** Transition that bends the grace note into its main note. */
const GRACE_BEND_CODE = 2;

export type StoredGrace = Pick<GpGrace, 'ticks' | 'bendsIntoNote'>;

export function getStoredGrace(transitionCode: number, lengthCode: number): StoredGrace {
  return {
    ticks: GRACE_TICKS_BY_CODE[lengthCode] ?? DEFAULT_GRACE_TICKS,
    ...(transitionCode === GRACE_BEND_CODE ? { bendsIntoNote: true } : {}),
  };
}

/** Adds the effects of a grace note. Its bends lie before the beat until `placeGraceNotes` moves them. */
export function addGraceEffects(note: GpNote, grace: GpGrace, effects: GpNoteEffects): void {
  addNoteEffects(note, effects, note.startTick, note.startTick + grace.ticks);
  [note.bend, note.bar].forEach((points) => points?.forEach((point) => { point.tick -= grace.ticks; }));
}

interface AlphaTabGraceReader {
  data: { position: number };
  readGrace(voice: { beats: Array<{ graceType: number }> }, note: unknown): void;
}

/**
 * Loads a file with alphaTab. It skips the length and the bend of the grace notes in GP5 files,
 * so those are noted for each grace beat while alphaTab reads the file.
 */
export function loadScoreWithGraces(
  alphaTab: typeof AlphaTab,
  bytes: Uint8Array,
): { score: AlphaTab.model.Score; storedGraces: Map<object, StoredGrace> } {
  const storedGraces = new Map<object, StoredGrace>();
  const load = () => alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);
  const importer = alphaTab.Environment.buildImporters().find((candidate) => 'readGrace' in candidate);
  if (!importer) return { score: load(), storedGraces };

  const reader = Object.getPrototypeOf(importer) as AlphaTabGraceReader;
  const readGrace = reader.readGrace;
  reader.readGrace = function readAndStoreGrace(voice, note) {
    const start = this.data.position;
    readGrace.call(this, voice, note);
    const graceBeat = voice.beats.filter((beat) => beat.graceType !== 0).pop();
    if (graceBeat) {
      storedGraces.set(graceBeat, getStoredGrace(
        bytes[start + GRACE_TRANSITION_OFFSET],
        bytes[start + GRACE_LENGTH_OFFSET],
      ));
    }
  };
  try {
    return { score: load(), storedGraces };
  } finally {
    reader.readGrace = readGrace;
  }
}

/**
 * Makes room for the grace notes of one voice, which are read with the start of their beat.
 * They shorten the notes before that beat, or the beat's own notes when nothing comes before.
 */
export function placeGraceNotes(notes: GpNote[]): void {
  const gracesByBeat = new Map<number, GpNote[]>();
  notes.forEach((note) => {
    if (note.grace) gracesByBeat.set(note.startTick, [...(gracesByBeat.get(note.startTick) ?? []), note]);
  });
  if (gracesByBeat.size === 0) return;

  const written = notes.filter((note) => !note.grace);
  gracesByBeat.forEach((graces, beatTick) => {
    const lastOffsetTicks = Math.max(...graces.map(({ grace }) => grace?.offsetTicks ?? 0));
    const wantedTicks = Math.max(...graces.map(({ grace }) => (grace ? grace.offsetTicks + grace.ticks : 0)));
    const delaysBeat = beatTick === 0 || graces.some(({ grace }) => grace?.isOnBeat);
    const beatNotes = written.filter((note) => note.startTick === beatTick);
    const previousTick = written.reduce(
      (latest, note) => (note.startTick < beatTick ? Math.max(latest, note.startTick) : latest),
      0,
    );
    // Very short neighbors keep half of their length.
    const roomTicks = (delaysBeat
      ? Math.min(...beatNotes.map((note) => note.endTick), beatTick + wantedTicks * 2) - beatTick
      : beatTick - previousTick) / 2;
    const ticks = Math.min(wantedTicks, roomTicks);
    const firstTick = delaysBeat ? beatTick : beatTick - ticks;

    if (delaysBeat) {
      beatNotes.forEach((note) => retimeNote(note, beatTick + ticks, note.endTick));
    } else {
      written.forEach((note) => {
        if (note.startTick < firstTick && note.endTick > firstTick && note.endTick <= beatTick) {
          retimeNote(note, note.startTick, firstTick);
        }
      });
    }
    graces.forEach((note) => {
      const { grace } = note;
      if (!grace) return;
      const scale = ticks / wantedTicks;
      grace.isHeld = note.endTick > beatTick;
      const startTick = firstTick + grace.offsetTicks * scale;
      // The last ones ring until the main note, also when another in their chord is longer.
      const endTick = grace.offsetTicks === lastOffsetTicks
        ? firstTick + ticks
        : startTick + grace.ticks * scale;
      moveGracePoints(note, grace.ticks, beatTick, startTick, endTick);
      note.startTick = startTick;
      if (!grace.isHeld) note.endTick = endTick;

      const main = beatNotes.find(({ string }) => string === note.string);
      // A string can only be bent up.
      if (grace.bendsIntoNote && note.fret >= 0 && main && main.fret > note.fret) {
        note.bendsInto = main.fret;
        main.reachedFrom = { fret: note.fret, by: 'bend' };
      }
    });
  });
}

/** Moves the bends of a grace note to where it plays. Those of a main note tied to it come after the beat. */
function moveGracePoints(note: GpNote, graceTicks: number, beatTick: number, startTick: number, endTick: number): void {
  [note.bend, note.bar].forEach((points) => points?.forEach((point) => {
    point.tick = point.tick <= beatTick
      ? startTick + ((point.tick - beatTick) / graceTicks + 1) * (endTick - startTick)
      : Math.max(point.tick, endTick);
  }));
}

/** Moves the ends of a note, along with its bend and tremolo bar. */
function retimeNote(note: GpNote, startTick: number, endTick: number): void {
  const scale = (endTick - startTick) / Math.max(1, note.endTick - note.startTick);
  [note.bend, note.bar].forEach((points) => points?.forEach((point) => {
    point.tick = startTick + (point.tick - note.startTick) * scale;
  }));
  note.startTick = startTick;
  note.endTick = endTick;
}
