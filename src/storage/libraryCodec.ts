import { createAsciiTabId, createLegacyAsciiTabId, flipAsciiTabBlocks } from '../parsing/asciiTab';
import type {
  ChordDiagram,
  ImportedTab,
  StringNumber,
  TabBlock,
  TabNoteEvent,
  TabPitchPoint,
  TabPlayOrder,
  TabRepeatMark,
  TabTechnique,
  TabTempoChange,
  TabTimeSignature,
  TabTrack,
} from '../types/tab';

// Notes dominate a saved tab, so they are stored as tuples rather than objects.
// Unpacking also accepts the object form used by older libraries and by backups.
type PackedNote = [
  string: number,
  fret: number,
  startMs: number,
  durationMs: number,
  sourceLine: number,
  sourceColumn: number,
  measure: number | null,
  beat: number | null,
  techniques?: TabTechnique[],
  pitchCurve?: TabPitchPoint[],
];

type UnknownRecord = Record<string, unknown>;

export function packImportedTab(tab: ImportedTab): UnknownRecord {
  // The flipped text and block lines can be rebuilt from tabText.
  const { flippedTabText: _flippedTabText, blocks, tracks, ...rest } = tab;
  return {
    ...rest,
    blocks: blocks.map(({ lines: _lines, ...block }) => block),
    tracks: tracks.map((track) => ({ ...track, notes: track.notes.map(packNote) })),
  };
}

export function unpackImportedTab(value: unknown): ImportedTab | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || typeof value.tabText !== 'string' || !Array.isArray(value.tracks)) {
    return null;
  }

  const {
    originalText,
    flippedText: _flippedText,
    notes: _notes,
    playOrder,
    repeatMarks: storedRepeatMarks,
    ...rest
  } = value;
  const tabText = value.tabText;
  const sourceFormat = value.sourceFormat === 'guitar-pro' ? 'guitar-pro' : 'ascii';
  const title = typeof value.title === 'string' ? value.title : 'Untitled tab';
  const sourceFileName = typeof value.sourceFileName === 'string' ? value.sourceFileName : title;
  const timeSignatures = filterRecords<TabTimeSignature>(value.timeSignatures, isTimeSignature);
  const tempoChanges = filterRecords<TabTempoChange>(value.tempoChanges, isTempoChange);
  const repeatMarks = filterRecords<TabRepeatMark>(storedRepeatMarks, isRepeatMark);

  return {
    ...rest,
    id: migrateTabId(value.id, sourceFormat, sourceFileName, originalText),
    title,
    artist: typeof value.artist === 'string' ? value.artist : undefined,
    sourceFileName,
    sourceFormat,
    tabText,
    flippedTabText: flipAsciiTabBlocks(tabText),
    supplementalText: typeof value.supplementalText === 'string' ? value.supplementalText : '',
    tempo: unpackTempo(value.tempo),
    ...(timeSignatures.length > 0 ? { timeSignatures } : {}),
    ...(tempoChanges.length > 0 ? { tempoChanges } : {}),
    ...(isPlayOrder(playOrder) ? { playOrder } : {}),
    ...(repeatMarks.length > 0 ? { repeatMarks } : {}),
    tracks: value.tracks.map(unpackTrack).filter((track): track is TabTrack => track !== null),
    blocks: unpackBlocks(value.blocks, tabText),
    chordDiagrams: filterRecords(value.chordDiagrams, isChordDiagram),
    warnings: Array.isArray(value.warnings)
      ? value.warnings.filter((warning): warning is string => typeof warning === 'string')
      : [],
    importedAt: typeof value.importedAt === 'string' ? value.importedAt : new Date(0).toISOString(),
  };
}

// Older ids came from the text length, so different tabs could share one. The stored
// source text gives those entries the id that re-importing the same file produces now.
function migrateTabId(
  id: string,
  sourceFormat: ImportedTab['sourceFormat'],
  sourceFileName: string,
  originalText: unknown,
): string {
  if (sourceFormat !== 'ascii' || typeof originalText !== 'string') return id;
  return id === createLegacyAsciiTabId(sourceFileName, originalText)
    ? createAsciiTabId(sourceFileName, originalText)
    : id;
}

function packNote(note: TabNoteEvent): PackedNote {
  const packed: PackedNote = [
    note.string,
    note.fret,
    note.startMs,
    note.durationMs,
    note.sourceLine,
    note.sourceColumn,
    note.measure ?? null,
    note.beat ?? null,
  ];
  if (note.techniques?.length || note.pitchCurve) packed.push(note.techniques ?? []);
  if (note.pitchCurve) packed.push(note.pitchCurve);
  return packed;
}

function unpackTrack(value: unknown, trackIndex: number): TabTrack | null {
  if (!isRecord(value) || !Array.isArray(value.notes)) return null;
  const id = typeof value.id === 'string' ? value.id : `track-${trackIndex + 1}`;
  return {
    id,
    name: typeof value.name === 'string' ? value.name : 'Six-string guitar',
    tuning: Array.isArray(value.tuning)
      ? value.tuning.filter((label): label is string => typeof label === 'string')
      : [],
    ...(Array.isArray(value.tuningMidi) && value.tuningMidi.every(isFiniteNumber)
      ? { tuningMidi: value.tuningMidi }
      : {}),
    ...(isFiniteNumber(value.capo) && value.capo > 0 ? { capo: value.capo } : {}),
    stringCount: 6,
    notes: value.notes
      .map((note, noteIndex) => unpackNote(note, id, noteIndex))
      .filter((note): note is TabNoteEvent => note !== null),
  };
}

function unpackNote(value: unknown, trackId: string, noteIndex: number): TabNoteEvent | null {
  const fields: UnknownRecord | null = Array.isArray(value)
    ? {
        string: value[0],
        fret: value[1],
        startMs: value[2],
        durationMs: value[3],
        sourceLine: value[4],
        sourceColumn: value[5],
        measure: value[6],
        beat: value[7],
        techniques: value[8],
        pitchCurve: value[9],
      }
    : isRecord(value) ? value : null;
  if (!fields) return null;

  const { string, fret, startMs, durationMs, sourceLine, sourceColumn, measure, beat, techniques, pitchCurve } = fields;
  if (
    !isStringNumber(string) ||
    !isFiniteNumber(fret) ||
    !isFiniteNumber(startMs) ||
    !isFiniteNumber(durationMs) ||
    !isFiniteNumber(sourceLine) ||
    !isFiniteNumber(sourceColumn)
  ) {
    return null;
  }

  const validTechniques = filterRecords<TabTechnique>(techniques, isTechnique);
  return {
    id: typeof fields.id === 'string' ? fields.id : `${trackId}-note-${noteIndex}`,
    trackId,
    ...(isFiniteNumber(measure) ? { measure } : {}),
    ...(isFiniteNumber(beat) ? { beat } : {}),
    string,
    fret,
    startMs,
    durationMs,
    sourceLine,
    sourceColumn,
    ...(validTechniques.length > 0 ? { techniques: validTechniques } : {}),
    ...(isPitchCurve(pitchCurve) ? { pitchCurve } : {}),
  };
}

function unpackBlocks(value: unknown, tabText: string): TabBlock[] {
  const lines = tabText.split('\n');
  return filterRecords<TabBlock>(value, isBlock).map((block, index) => ({
    ...block,
    lines: lines.slice(index * 7, index * 7 + 6),
  }));
}

function unpackTempo(value: unknown): ImportedTab['tempo'] {
  if (!isRecord(value) || !isFiniteNumber(value.bpm) || value.bpm <= 0) {
    return { bpm: 120, source: 'default' };
  }
  return {
    bpm: value.bpm,
    source: value.source === 'detected' || value.source === 'imported' ? value.source : 'default',
  };
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringNumber(value: unknown): value is StringNumber {
  return isFiniteNumber(value) && Number.isInteger(value) && value >= 1 && value <= 6;
}

function filterRecords<T>(value: unknown, isValid: (entry: UnknownRecord) => boolean): T[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) => isRecord(entry) && isValid(entry)) as T[];
}

function isTimeSignature(value: UnknownRecord): boolean {
  const signature = value as Partial<TabTimeSignature>;
  return isFiniteNumber(signature.measure)
    && isFiniteNumber(signature.numerator)
    && isFiniteNumber(signature.denominator);
}

function isTempoChange(value: UnknownRecord): boolean {
  const change = value as Partial<TabTempoChange>;
  return isFiniteNumber(change.startMs) && isFiniteNumber(change.bpm) && change.bpm > 0;
}

function isPlayOrder(value: unknown): value is TabPlayOrder {
  if (!isRecord(value)) return false;
  const { measures, measureStartsMs } = value;
  return Array.isArray(measures)
    && (measureStartsMs === undefined || (Array.isArray(measureStartsMs) && measureStartsMs.every(isFiniteNumber)))
    && measures.every((measure) => (
      Number.isInteger(measure) && measure >= 1 && measure < (measureStartsMs?.length ?? Infinity)
    ));
}

function isRepeatMark(value: unknown): value is TabRepeatMark {
  return isRecord(value)
    && Number.isInteger(value.bar)
    && (value.count === undefined || Number.isInteger(value.count))
    && (value.passes === undefined || (Array.isArray(value.passes) && value.passes.every(Number.isInteger)))
    && (value.labels === undefined || (Array.isArray(value.labels) && value.labels.every((label) => typeof label === 'string')));
}

function isPitchCurve(value: unknown): value is TabPitchPoint[] {
  return Array.isArray(value)
    && value.length > 0
    && value.every((point) => Array.isArray(point) && point.length === 2 && point.every(isFiniteNumber));
}

function isTechnique(value: UnknownRecord): boolean {
  return typeof value.type === 'string'
    && typeof value.symbol === 'string'
    && (value.semitones === undefined || isFiniteNumber(value.semitones));
}

function isBlock(value: UnknownRecord): boolean {
  return typeof value.id === 'string' && Array.isArray(value.stringOrder);
}

function isChordDiagram(value: UnknownRecord): boolean {
  const diagram = value as Partial<ChordDiagram>;
  return typeof diagram.name === 'string'
    && Array.isArray(diagram.frets)
    && diagram.frets.every((fret) => fret === null || isFiniteNumber(fret));
}
