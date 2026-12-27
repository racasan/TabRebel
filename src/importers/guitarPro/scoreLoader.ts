import type * as AlphaTab from '@coderline/alphatab';
import { getStoredGrace, GRACE_LENGTH_OFFSET, GRACE_TRANSITION_OFFSET, type StoredGrace } from './graceNotes';

type Score = AlphaTab.model.Score;

/** Values in a file that alphaTab replaces with its own. Lengths are in ticks of 960 per quarter note. */
export interface StoredValues {
  /** By beat, for GP5 files. Each belongs to one note. */
  storedGraces: Map<object, StoredGrace>;
  /** By grace beat, for GPX and GP files. */
  graceTicks: Map<object, number>;
  /** By note, for GPX and GP files: the length of each note in its trill. */
  trillTicks: Map<object, number>;
  /** By beat: every point of its tremolo bar move. alphaTab drops stops on the way. */
  barPoints: Map<object, AlphaTab.model.BendPoint[]>;
  /** By note, for bends that are released and bent again. alphaTab drops the release. */
  bendPoints: Map<object, AlphaTab.model.BendPoint[]>;
}

interface AlphaTabGp5Reader {
  data: { position: number };
  readBeatEffects(beat: AlphaTab.model.Beat): unknown;
  readGrace(voice: { beats: Array<{ graceType: number }> }, note: unknown): void;
}

/** In the first byte of the effects of a beat. */
const WIDE_VIBRATO_FLAG = 0x02;
const WHOLE_NOTE_TICKS = 3840;
// GPX and GP files keep the speed of a trill in this property, as 480 for quarter notes.
const TRILL_SPEED = /<XProperty\s+id="688062467"\s*>\s*<Int>\s*(\d+)\s*<\/Int>/;
const TRILL_TICKS_PER_UNIT = 2;
/** The fastest speed Guitar Pro offers, a 64th note. */
const MIN_TRILL_UNITS = 30;
const MAX_TRILL_UNITS = 1920;
// alphaTab skips the middle point of a bend or tremolo bar move in a property when its value is 0.
const MIDDLE_AT_REST = /(<Property\s+name="(?:WhammyBar|Bend)MiddleValue"\s*>\s*<Float>)\s*-?0+(?:\.0+)?\s*(?=<\/Float>)/g;
/** Stands for 0 until alphaTab adds the point. Files count 25 for each of its quarter tones. */
const REST_VALUE = 1000;
const FILE_UNITS_PER_VALUE = 25;
/** Higher than any pitch, so a pitch and a speed fit in one number. */
const TRILL_SPEED_FACTOR = 1000;

/** Loads a file with alphaTab, and notes the values that alphaTab would lose on the way. */
export function loadScore(alphaTab: typeof AlphaTab, bytes: Uint8Array): { score: Score; stored: StoredValues } {
  const stored: StoredValues = {
    storedGraces: new Map(), graceTicks: new Map(), trillTicks: new Map(), barPoints: new Map(), bendPoints: new Map(),
  };
  const restore = [
    watchGp5Effects(alphaTab, bytes, stored.storedGraces),
    watchBeats(alphaTab, stored),
    watchBends(alphaTab, stored.bendPoints),
    keepMiddlePoints(alphaTab),
    editScoreText(),
  ];
  try {
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);
    takeTrillSpeeds(score, stored.trillTicks);
    return { score, stored };
  } finally {
    restore.forEach((undo) => undo());
  }
}

/** alphaTab skips the length and the bend of a grace note in a GP5 file, and reads wide vibrato as slight. */
function watchGp5Effects(alphaTab: typeof AlphaTab, bytes: Uint8Array, storedGraces: Map<object, StoredGrace>): () => void {
  const importer = alphaTab.Environment.buildImporters().find((candidate) => 'readGrace' in candidate);
  if (!importer) return () => undefined;

  const reader = Object.getPrototypeOf(importer) as AlphaTabGp5Reader;
  const { readBeatEffects, readGrace } = reader;
  reader.readBeatEffects = function readWideVibrato(beat) {
    const flags = bytes[this.data.position];
    const result = readBeatEffects.call(this, beat);
    if ((flags & WIDE_VIBRATO_FLAG) !== 0) beat.vibrato = alphaTab.model.VibratoType.Wide;
    return result;
  };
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
  return () => { Object.assign(reader, { readBeatEffects, readGrace }); };
}

/**
 * GPX and GP files write on each grace beat how long all grace notes before its main note take
 * together. alphaTab replaces that when it finishes the beat, and shortens tremolo bar moves.
 */
function watchBeats(alphaTab: typeof AlphaTab, { graceTicks, barPoints }: StoredValues): () => void {
  const beatPrototype = alphaTab.model.Beat.prototype;
  const { finish } = beatPrototype;
  beatPrototype.finish = function storeAndFinish(...args) {
    if (this.graceType !== 0 && !graceTicks.has(this)) {
      const groupTicks = getWrittenTicks(this);
      if (groupTicks > 0) graceTicks.set(this, groupTicks / Math.max(1, this.graceGroup?.beats.length ?? 1));
    }
    if (this.whammyBarPoints && !barPoints.has(this)) barPoints.set(this, [...this.whammyBarPoints]);
    finish.apply(this, args);
  };
  return () => { beatPrototype.finish = finish; };
}

function watchBends(alphaTab: typeof AlphaTab, bendPoints: StoredValues['bendPoints']): () => void {
  const notePrototype = alphaTab.model.Note.prototype;
  const { finish } = notePrototype;
  notePrototype.finish = function storeAndFinish(...args) {
    const points = this.bendPoints ?? [];
    const lowest = Math.min(...points.map(({ value }) => value));
    if (points.length > 2 && lowest < Math.min(points[0].value, points[points.length - 1].value) && !bendPoints.has(this)) {
      bendPoints.set(this, [...points]);
    }
    finish.apply(this, args);
  };
  return () => { notePrototype.finish = finish; };
}

function getWrittenTicks(beat: AlphaTab.model.Beat): number {
  const plainTicks = beat.duration > 0 ? WHOLE_NOTE_TICKS / beat.duration : 0;
  const dottedTicks = plainTicks * (2 - 0.5 ** beat.dots);
  return beat.tupletNumerator > 0 && beat.tupletDenominator > 0
    ? (dottedTicks * beat.tupletDenominator) / beat.tupletNumerator
    : dottedTicks;
}

/** Turns the stand-in values from `editScoreText` back into 0. */
function keepMiddlePoints({ model }: typeof AlphaTab): () => void {
  const { addWhammyBarPoint } = model.Beat.prototype;
  const { addBendPoint } = model.Note.prototype;
  const readRest = (point: AlphaTab.model.BendPoint) => {
    if (point.value === REST_VALUE) point.value = 0;
    return point;
  };
  model.Beat.prototype.addWhammyBarPoint = function addBarPoint(point) {
    addWhammyBarPoint.call(this, readRest(point));
  };
  model.Note.prototype.addBendPoint = function addNotePoint(point) {
    addBendPoint.call(this, readRest(point));
  };
  return () => {
    model.Beat.prototype.addWhammyBarPoint = addWhammyBarPoint;
    model.Note.prototype.addBendPoint = addBendPoint;
  };
}

/**
 * Changes the text of a GPX or GP score before alphaTab reads it. alphaTab reads the pitch of a
 * trill, but not its speed, so the speed goes into the pitch for `takeTrillSpeeds` to take out again.
 */
function editScoreText(): () => void {
  const decoderPrototype = TextDecoder.prototype;
  const { decode } = decoderPrototype;
  decoderPrototype.decode = function decodeAndEdit(...args) {
    const text = decode.apply(this, args);
    if (!text.includes('<GPIF')) return text;
    return text
      .replace(MIDDLE_AT_REST, `$1${REST_VALUE * FILE_UNITS_PER_VALUE}`)
      .replace(/<Note\s[^>]*>[\s\S]*?<\/Note>/g, addTrillSpeed);
  };
  return () => { decoderPrototype.decode = decode; };
}

function addTrillSpeed(note: string): string {
  const speed = Number(TRILL_SPEED.exec(note)?.[1] ?? 0);
  if (speed <= 0) return note;
  const units = Math.min(MAX_TRILL_UNITS, Math.max(MIN_TRILL_UNITS, speed));
  return note.replace(/<Trill>\s*(\d{1,3})\s*<\/Trill>/, (_, pitch: string) => (
    `<Trill>${units * TRILL_SPEED_FACTOR + Number(pitch)}</Trill>`
  ));
}

function takeTrillSpeeds(score: Score, trillTicks: Map<object, number>): void {
  score.tracks.forEach((track) => track.staves.forEach((staff) => staff.bars.forEach((bar) => (
    bar.voices.forEach((voice) => voice.beats.forEach((beat) => beat.notes.forEach((note) => {
      if (note.trillValue < TRILL_SPEED_FACTOR) return;
      trillTicks.set(note, Math.floor(note.trillValue / TRILL_SPEED_FACTOR) * TRILL_TICKS_PER_UNIT);
      note.trillValue %= TRILL_SPEED_FACTOR;
    })))
  ))));
}
