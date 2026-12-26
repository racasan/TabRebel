import type * as AlphaTab from '@coderline/alphatab';
import type { GpNote } from './noteTechniques';

/** Where a grace note sits among the grace notes of its beat. */
export interface GpGrace {
  /** Ticks after the first of them. */
  offsetTicks: number;
  ticks: number;
  /** Starts with the beat and delays its notes, instead of sounding just before it. */
  isOnBeat: boolean;
}

// How GP3, GP4, and GP5 files store the length: a 32nd, a 24th, or a 16th note.
const GRACE_TICKS_BY_CODE: Record<number, number> = { 1: 120, 2: 160, 3: 240 };
const DEFAULT_GRACE_TICKS = 120;
/** Fret, loudness, and transition come before the length. */
const GRACE_LENGTH_OFFSET = 3;

export function getGraceTicks(lengthCode: number): number {
  return GRACE_TICKS_BY_CODE[lengthCode] ?? DEFAULT_GRACE_TICKS;
}

interface AlphaTabGraceReader {
  data: { position: number };
  readGrace(voice: { beats: Array<{ graceType: number }> }, note: unknown): void;
}

/**
 * Loads a file with alphaTab. It skips the length of the grace notes in GP5 files, so that is
 * noted for each grace beat while alphaTab reads the file.
 */
export function loadScoreWithGraceTicks(
  alphaTab: typeof AlphaTab,
  bytes: Uint8Array,
): { score: AlphaTab.model.Score; graceTicks: Map<object, number> } {
  const graceTicks = new Map<object, number>();
  const load = () => alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);
  const importer = alphaTab.Environment.buildImporters().find((candidate) => 'readGrace' in candidate);
  if (!importer) return { score: load(), graceTicks };

  const reader = Object.getPrototypeOf(importer) as AlphaTabGraceReader;
  const readGrace = reader.readGrace;
  reader.readGrace = function readGraceWithLength(voice, note) {
    const lengthCode = bytes[this.data.position + GRACE_LENGTH_OFFSET];
    readGrace.call(this, voice, note);
    const graceBeat = voice.beats.filter((beat) => beat.graceType !== 0).pop();
    if (graceBeat) graceTicks.set(graceBeat, getGraceTicks(lengthCode));
  };
  try {
    return { score: load(), graceTicks };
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
      if (!note.grace) return;
      const scale = ticks / wantedTicks;
      const isTiedOn = note.endTick > beatTick;
      note.startTick = firstTick + note.grace.offsetTicks * scale;
      if (isTiedOn) return;
      // The last ones ring until the main note, also when another in their chord is longer.
      note.endTick = note.grace.offsetTicks === lastOffsetTicks
        ? firstTick + ticks
        : note.startTick + note.grace.ticks * scale;
    });
  });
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
