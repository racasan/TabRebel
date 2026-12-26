import { flipAsciiTabBlocks } from '../../parsing/asciiTab';
import type {
  ImportedTab,
  StringNumber,
  TabBlock,
  TabNoteEvent,
  TabTimeSignature,
  TabTrack,
} from '../../types/tab';
import { NO_COMPATIBLE_GUITAR_TRACK_WARNING } from '../importValidation';
import { BinaryReader } from './binaryReader';
import { sanitizeImportedTrackName } from './trackName';

type GuitarProExtension = 'gp3' | 'gp4';
type AlphaTabGuitarProExtension = 'gp5' | 'gpx' | 'gp';

export interface GuitarProVersion {
  extension: GuitarProExtension;
  label: string;
  versionCode: number;
}

interface GpTrack {
  id: string;
  sourceTrackNumber: number;
  name: string;
  tuningValues: number[];
  instrumentProgram: number;
  notes: GpNote[];
  cursorMs: number;
}

interface GpNote {
  string: StringNumber;
  fret: number;
  startMs: number;
  durationMs: number;
  measure: number;
  beat: number;
}

interface GpSong {
  title: string;
  artist?: string;
  comments: string;
  tempo: number;
  tracks: GpTrack[];
  measureCount: number;
  timeSignatures: TabTimeSignature[];
  warnings: string[];
}

export interface GuitarProTrackChoice {
  sourceTrackNumber: number;
  id: string;
  name: string;
  tuning: string[];
  noteCount: number;
  tab: ImportedTab;
}

const SUPPORTED_VERSIONS: GuitarProVersion[] = [
  { extension: 'gp3', label: 'FICHIER GUITAR PRO v3.00', versionCode: 0 },
  { extension: 'gp4', label: 'FICHIER GUITAR PRO v4.00', versionCode: 0 },
  { extension: 'gp4', label: 'FICHIER GUITAR PRO v4.06', versionCode: 1 },
  { extension: 'gp4', label: 'FICHIER GUITAR PRO L4.06', versionCode: 2 },
];

const GP_EXTENSIONS = new Set(['gp3', 'gp4', 'gp5', 'gpx', 'gp']);
const ALPHATAB_EXTENSIONS = new Set<AlphaTabGuitarProExtension>(['gp5', 'gpx', 'gp']);
const MIN_BPM = 30;
const MAX_BPM = 260;
const ALPHATAB_QUARTER_TICKS = 960;

export function isSupportedGuitarProFile(fileName: string): boolean {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return GP_EXTENSIONS.has(extension);
}

export function detectGuitarProVersion(buffer: ArrayBuffer): GuitarProVersion | null {
  try {
    const reader = new BinaryReader(buffer);
    const length = reader.readUnsignedByte();
    const label = reader.readString(30, Math.min(length, 30));
    return SUPPORTED_VERSIONS.find((version) => version.label === label) ?? null;
  } catch {
    return null;
  }
}

export async function parseGuitarProTab(buffer: ArrayBuffer, fileName = 'Untitled Guitar Pro file'): Promise<ImportedTab> {
  const choices = await parseGuitarProTrackChoices(buffer, fileName);
  const firstChoice = choices[0];
  if (!firstChoice) {
    throw new Error(NO_COMPATIBLE_GUITAR_TRACK_WARNING);
  }
  return firstChoice.tab;
}

export async function parseGuitarProTrackChoices(
  buffer: ArrayBuffer,
  fileName = 'Untitled Guitar Pro file',
): Promise<GuitarProTrackChoice[]> {
  const extension = getFileExtension(fileName);
  if (isAlphaTabExtension(extension)) {
    return parseAlphaTabGuitarProTrackChoices(buffer, fileName, extension);
  }

  const version = detectGuitarProVersion(buffer);
  if (!version) {
    throw new Error('Unsupported Guitar Pro version. TabRebel currently supports GP3, GP4, GP5, GPX, and GP files.');
  }

  const song = readGuitarProSong(buffer, version);
  const title = song.title.trim() || fileName.replace(/\.[^.]+$/, '') || 'Untitled Guitar Pro file';
  return buildTrackChoices({
    song,
    fileName,
    title,
    artist: song.artist,
    idSeed: `${fileName}:${buffer.byteLength}:${version.label}`,
    supplementalText: buildSupplementalText(song, version),
  });
}

async function parseAlphaTabGuitarProTrackChoices(
  buffer: ArrayBuffer,
  fileName: string,
  extension: AlphaTabGuitarProExtension,
): Promise<GuitarProTrackChoice[]> {
  let score: AlphaTabScore;
  try {
    const alphaTab = await import('@coderline/alphatab');
    score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buffer)) as AlphaTabScore;
  } catch (error) {
    throw new Error(`Unsupported Guitar Pro version. AlphaTab could not parse this ${extension.toUpperCase()} file.`, {
      cause: error,
    });
  }

  const tempo = clampTempo(score.tempo);
  const song = readAlphaTabSong(score, tempo);
  const title = score.title?.trim() || fileName.replace(/\.[^.]+$/, '') || 'Untitled Guitar Pro file';
  return buildTrackChoices({
    song,
    fileName,
    title,
    artist: score.artist || undefined,
    idSeed: `${fileName}:${buffer.byteLength}:${extension}:${title}`,
    supplementalText: buildAlphaTabSupplementalText(score, extension, song.measureCount, song.tracks.length),
  });
}

interface TrackChoiceContext {
  song: GpSong;
  fileName: string;
  title: string;
  artist?: string;
  idSeed: string;
  supplementalText: string;
}

function buildTrackChoices(context: TrackChoiceContext): GuitarProTrackChoice[] {
  const compatibleTracks = context.song.tracks.filter(isCompatibleGuitarTrack);
  const skippedTrackCount = context.song.tracks.length - compatibleTracks.length;
  const warnings = [...context.song.warnings];
  if (skippedTrackCount > 0) {
    warnings.push(
      `Skipped ${skippedTrackCount} incompatible track(s); tracks must use a General MIDI guitar instrument, six strings, and contain notes.`,
    );
  }
  const importedAt = new Date().toISOString();

  return compatibleTracks.map((sourceTrack) => {
    const rendered = renderTab(sourceTrack);
    const tuning = sourceTrack.tuningValues.map(noteNameFromMidi);
    const name = sanitizeImportedTrackName(sourceTrack.name, sourceTrack.sourceTrackNumber);
    const track: TabTrack = {
      id: sourceTrack.id,
      name,
      tuning,
      tuningMidi: [...sourceTrack.tuningValues],
      stringCount: 6,
      notes: rendered.notes,
    };
    const tab: ImportedTab = {
      id: createId('gp', `${context.idSeed}:${sourceTrack.id}`),
      title: context.title,
      artist: context.artist,
      sourceFileName: context.fileName,
      sourceFormat: 'guitar-pro',
      originalText: rendered.text,
      flippedText: rendered.flippedText,
      tabText: rendered.text,
      flippedTabText: rendered.flippedText,
      supplementalText: context.supplementalText,
      tempo: { bpm: clampTempo(context.song.tempo), source: 'imported' },
      timeSignatures: context.song.timeSignatures,
      tracks: [track],
      blocks: [rendered.block],
      chordDiagrams: [],
      warnings: [...warnings],
      importedAt,
    };

    return {
      sourceTrackNumber: sourceTrack.sourceTrackNumber,
      id: sourceTrack.id,
      name,
      tuning,
      noteCount: track.notes.length,
      tab,
    };
  });
}

interface AlphaTabScore {
  title: string;
  artist: string;
  album: string;
  copyright: string;
  music: string;
  notices: string;
  subTitle: string;
  tab: string;
  words: string;
  tempo: number;
  masterBars: AlphaTabMasterBar[];
  tracks: AlphaTabTrack[];
}

interface AlphaTabMasterBar {
  index: number;
  timeSignatureNumerator: number;
  timeSignatureDenominator: number;
}

interface AlphaTabTrack {
  index: number;
  name: string;
  playbackInfo: {
    program: number;
  };
  staves: AlphaTabStaff[];
}

interface AlphaTabStaff {
  tuning: number[];
  bars: AlphaTabBar[];
}

interface AlphaTabBar {
  index: number;
  voices: AlphaTabVoice[];
}

interface AlphaTabVoice {
  beats: AlphaTabBeat[];
}

interface AlphaTabBeat {
  absolutePlaybackStart: number;
  playbackDuration: number;
  notes: AlphaTabNote[];
}

interface AlphaTabNote {
  string: number;
  fret: number;
}

function readAlphaTabSong(score: AlphaTabScore, tempo: number): GpSong {
  const warnings: string[] = [];
  const tracks = score.tracks.map((track) => readAlphaTabTrack(track, tempo, warnings));

  return {
    title: score.title,
    artist: score.artist || undefined,
    comments: [score.notices, score.tab ? `Tab: ${score.tab}` : ''].filter(Boolean).join('\n'),
    tempo,
    tracks,
    measureCount: score.masterBars.length,
    timeSignatures: getAlphaTabTimeSignatures(score.masterBars),
    warnings,
  };
}

function getAlphaTabTimeSignatures(masterBars: AlphaTabMasterBar[]): TabTimeSignature[] {
  const timeSignatures: TabTimeSignature[] = [];

  masterBars.forEach((bar, index) => {
    const numerator = normalizeTimeSignatureValue(bar.timeSignatureNumerator, 4);
    const denominator = normalizeTimeSignatureDenominator(bar.timeSignatureDenominator);
    const previous = timeSignatures[timeSignatures.length - 1];
    if (!previous || previous.numerator !== numerator || previous.denominator !== denominator) {
      timeSignatures.push({
        measure: Number.isFinite(bar.index) ? bar.index + 1 : index + 1,
        numerator,
        denominator,
      });
    }
  });

  return timeSignatures.length > 0
    ? timeSignatures
    : [{ measure: 1, numerator: 4, denominator: 4 }];
}

function readAlphaTabTrack(track: AlphaTabTrack, tempo: number, warnings: string[]): GpTrack {
  const staff = track.staves.find((candidate) => candidate.tuning.length >= 4) ?? track.staves[0];
  const tuningValues = staff?.tuning.slice(0, 7) ?? standardTuningValues();
  const notes: GpNote[] = [];

  if (!staff) {
    return {
      id: `track-guitar-pro-${track.index + 1}`,
      sourceTrackNumber: track.index + 1,
      name: track.name || `Track ${track.index + 1}`,
      tuningValues,
      instrumentProgram: track.playbackInfo.program,
      notes,
      cursorMs: 0,
    };
  }

  staff.bars.forEach((bar) => {
    bar.voices.forEach((voice) => {
      voice.beats.forEach((beat, beatIndex) => {
        beat.notes.forEach((note) => {
          if (tuningValues.length !== 6) return;
          const string = alphaTabStringToTabRebelString(note.string, tuningValues.length);
          if (!string || note.fret < 0 || note.fret >= 100) return;

          notes.push({
            string,
            fret: note.fret,
            startMs: ticksToMs(beat.absolutePlaybackStart, tempo),
            durationMs: Math.max(60, ticksToMs(beat.playbackDuration, tempo)),
            measure: bar.index + 1,
            beat: beatIndex + 1,
          });
        });
      });
    });
  });

  if (track.staves.length > 1) {
    addWarning(warnings, 'Only the first compatible staff from multi-staff Guitar Pro tracks is imported.');
  }

  return {
    id: `track-guitar-pro-${track.index + 1}`,
    sourceTrackNumber: track.index + 1,
    name: track.name || `Track ${track.index + 1}`,
    tuningValues,
    instrumentProgram: track.playbackInfo.program,
    notes,
    cursorMs: 0,
  };
}

function alphaTabStringToTabRebelString(alphaTabString: number, stringCount: number): StringNumber | null {
  const string = stringCount - alphaTabString + 1;
  return string >= 1 && string <= 6 ? (string as StringNumber) : null;
}

function ticksToMs(ticks: number, tempo: number): number {
  return Math.max(0, Math.round((ticks * 60000) / (clampTempo(tempo) * ALPHATAB_QUARTER_TICKS)));
}

function buildAlphaTabSupplementalText(
  score: AlphaTabScore,
  extension: AlphaTabGuitarProExtension,
  measureCount: number,
  trackCount: number,
): string {
  return [
    `Format: Guitar Pro ${extension.toUpperCase()}`,
    score.artist ? `Artist: ${score.artist}` : '',
    score.album ? `Album: ${score.album}` : '',
    score.music ? `Music: ${score.music}` : '',
    score.words ? `Words: ${score.words}` : '',
    score.copyright ? `Copyright: ${score.copyright}` : '',
    `Measures: ${measureCount}`,
    `Tracks: ${trackCount}`,
    score.notices ? `Notes:\n${score.notices}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function getFileExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() ?? '';
}

function isAlphaTabExtension(extension: string): extension is AlphaTabGuitarProExtension {
  return ALPHATAB_EXTENSIONS.has(extension as AlphaTabGuitarProExtension);
}

function readGuitarProSong(buffer: ArrayBuffer, version: GuitarProVersion): GpSong {
  const reader = new BinaryReader(buffer);
  reader.skip(31);
  const warnings: string[] = [];
  const info = readInfo(reader);
  reader.readBoolean();

  if (version.extension === 'gp4') {
    reader.readInt();
    readLyrics(reader);
  }

  const tempo = reader.readInt();
  reader.readByte();
  reader.skip(3);

  if (version.extension === 'gp4') {
    reader.readByte();
  }

  const channelPrograms = readChannels(reader);
  const measureCount = reader.readInt();
  const trackCount = reader.readInt();
  const timeSignatures: TabTimeSignature[] = [];
  let numerator = 4;
  let denominator = 4;

  for (let measure = 0; measure < measureCount; measure += 1) {
    const header = readMeasureHeader(reader);
    numerator = normalizeTimeSignatureValue(header.numerator, numerator);
    denominator = normalizeTimeSignatureDenominator(header.denominator, denominator);
    const previous = timeSignatures[timeSignatures.length - 1];
    if (!previous || previous.numerator !== numerator || previous.denominator !== denominator) {
      timeSignatures.push({ measure: measure + 1, numerator, denominator });
    }
  }

  const tracks = Array.from({ length: trackCount }, (_, index) => readTrack(reader, index + 1, channelPrograms));

  for (let measure = 0; measure < measureCount; measure += 1) {
    for (const track of tracks) {
      readMeasure(reader, track, tempo, measure + 1, warnings, version.extension);
    }
  }

  return {
    title: info.title,
    artist: info.artist,
    comments: info.comments,
    tempo,
    tracks,
    measureCount,
    timeSignatures,
    warnings,
  };
}

function readInfo(reader: BinaryReader): { title: string; artist?: string; comments: string } {
  const title = reader.readStringByteSizeOfInteger();
  reader.readStringByteSizeOfInteger();
  const artist = reader.readStringByteSizeOfInteger();
  reader.readStringByteSizeOfInteger();
  reader.readStringByteSizeOfInteger();
  reader.readStringByteSizeOfInteger();
  reader.readStringByteSizeOfInteger();
  reader.readStringByteSizeOfInteger();
  const commentCount = Math.max(0, reader.readInt());
  const comments: string[] = [];

  for (let index = 0; index < commentCount; index += 1) {
    comments.push(reader.readStringByteSizeOfInteger());
  }

  return { title, artist: artist || undefined, comments: comments.filter(Boolean).join('\n') };
}

function readLyrics(reader: BinaryReader): void {
  reader.readInt();
  reader.readStringInteger();
  for (let index = 0; index < 4; index += 1) {
    reader.readInt();
    reader.readStringInteger();
  }
}

function readChannels(reader: BinaryReader): number[] {
  const programs: number[] = [];
  for (let index = 0; index < 64; index += 1) {
    programs.push(reader.readInt());
    reader.skip(6);
    reader.skip(2);
  }
  return programs;
}

function readMeasureHeader(reader: BinaryReader): { numerator?: number; denominator?: number } {
  const flags = reader.readUnsignedByte();
  const numerator = (flags & 0x01) !== 0 ? reader.readByte() : undefined;
  const denominator = (flags & 0x02) !== 0 ? reader.readByte() : undefined;
  if ((flags & 0x08) !== 0) reader.readByte();
  if ((flags & 0x10) !== 0) reader.readUnsignedByte();
  if ((flags & 0x20) !== 0) {
    reader.readStringByteSizeOfInteger();
    reader.skip(4);
  }
  if ((flags & 0x40) !== 0) {
    reader.readByte();
    reader.skip(1);
  }
  return { numerator, denominator };
}

function normalizeTimeSignatureValue(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) && value !== undefined && value >= 1 && value <= 32
    ? Math.round(value)
    : fallback;
}

function normalizeTimeSignatureDenominator(value: number | undefined, fallback = 4): number {
  return value !== undefined && [1, 2, 4, 8, 16, 32].includes(value) ? value : fallback;
}

function readTrack(reader: BinaryReader, number: number, channelPrograms: number[]): GpTrack {
  reader.readUnsignedByte();
  const name = reader.readStringByte(40);
  const stringCount = Math.max(0, Math.min(reader.readInt(), 7));
  const tuningValues: number[] = [];

  for (let index = 0; index < 7; index += 1) {
    const tuning = reader.readInt();
    if (index < stringCount) tuningValues.push(tuning);
  }

  reader.readInt();
  const primaryChannel = reader.readInt();
  reader.readInt();
  reader.readInt();
  reader.readInt();
  reader.skip(4);

  return {
    id: `track-guitar-pro-${number}`,
    sourceTrackNumber: number,
    name: name || `Track ${number}`,
    tuningValues,
    instrumentProgram: channelPrograms[primaryChannel - 1] ?? -1,
    notes: [],
    cursorMs: 0,
  };
}

function readMeasure(
  reader: BinaryReader,
  track: GpTrack,
  tempo: number,
  measure: number,
  warnings: string[],
  extension: GuitarProExtension,
): void {
  const beatCount = Math.max(0, reader.readInt());
  for (let beat = 0; beat < beatCount; beat += 1) {
    const durationMs = readBeat(reader, track, tempo, measure, beat + 1, warnings, extension);
    track.cursorMs += durationMs;
  }
}

function readBeat(
  reader: BinaryReader,
  track: GpTrack,
  tempo: number,
  measure: number,
  beat: number,
  warnings: string[],
  extension: GuitarProExtension,
): number {
  const flags = reader.readUnsignedByte();
  if ((flags & 0x40) !== 0) reader.readUnsignedByte();
  const durationMs = readDurationMs(reader, flags, tempo);

  if ((flags & 0x02) !== 0) {
    readChord(reader, extension);
    addWarning(warnings, 'Chord diagrams are imported as played notes only.');
  }

  if ((flags & 0x04) !== 0) reader.readStringByteSizeOfInteger();
  if ((flags & 0x08) !== 0) readBeatEffects(reader, extension);
  if ((flags & 0x10) !== 0) readMixChange(reader, extension);

  const stringFlags = reader.readUnsignedByte();
  for (let bit = 6; bit >= 0; bit -= 1) {
    const fileStringNumber = 6 - bit + 1;
    if ((stringFlags & (1 << bit)) === 0 || fileStringNumber > track.tuningValues.length) continue;

    const note = readNote(reader, fileStringNumber as StringNumber, track, extension);
    if (track.tuningValues.length === 6 && note.fret >= 0) {
      track.notes.push({
        string: note.string,
        fret: note.fret,
        startMs: track.cursorMs,
        durationMs,
        measure,
        beat,
      });
    }
  }

  return durationMs;
}

function readDurationMs(reader: BinaryReader, flags: number, tempo: number): number {
  const durationByte = reader.readByte();
  const durationValue = Math.pow(2, durationByte + 4) / 4;
  let quarterMultiplier = 4 / durationValue;
  if ((flags & 0x01) !== 0) quarterMultiplier *= 1.5;

  if ((flags & 0x20) !== 0) {
    const divisionType = reader.readInt();
    const division = divisionForType(divisionType);
    quarterMultiplier *= division.times / division.enters;
  }

  return Math.max(60, Math.round((60000 / clampTempo(tempo)) * quarterMultiplier));
}

function readNote(
  reader: BinaryReader,
  string: StringNumber,
  track: GpTrack,
  extension: GuitarProExtension,
): { string: StringNumber; fret: number } {
  const flags = reader.readUnsignedByte();
  let tied = false;
  let dead = false;

  if ((flags & 0x20) !== 0) {
    const noteType = reader.readUnsignedByte();
    tied = noteType === 0x02;
    dead = noteType === 0x03;
  }
  if ((flags & 0x01) !== 0) reader.skip(2);
  if ((flags & 0x10) !== 0) reader.readByte();

  let fret = dead ? -1 : 0;
  if ((flags & 0x20) !== 0) {
    const readFret = reader.readByte();
    if (!dead) {
      fret = tied ? findPreviousFret(track, string) : readFret;
    }
  }
  if ((flags & 0x80) !== 0) reader.skip(2);
  if ((flags & 0x08) !== 0) readNoteEffects(reader, extension);

  if (dead) return { string, fret: -1 };
  return { string, fret: fret >= 0 && fret < 100 ? fret : 0 };
}

function readChord(reader: BinaryReader, extension: GuitarProExtension): void {
  const header = reader.readUnsignedByte();
  if ((header & 0x01) === 0) {
    reader.readStringByteSizeOfInteger();
    const firstFret = reader.readInt();
    if (firstFret !== 0) {
      for (let index = 0; index < 6; index += 1) reader.readInt();
    }
  } else {
    if (extension === 'gp4') {
      reader.skip(16);
      reader.readStringByte(21);
      reader.skip(4);
    } else {
      reader.skip(25);
      reader.readStringByte(34);
    }
    reader.readInt();
    const fretCount = extension === 'gp4' ? 7 : 6;
    for (let index = 0; index < fretCount; index += 1) reader.readInt();
    reader.skip(extension === 'gp4' ? 32 : 36);
  }
}

function readBeatEffects(reader: BinaryReader, extension: GuitarProExtension): void {
  const flags1 = reader.readUnsignedByte();
  if (extension === 'gp3') {
    if ((flags1 & 0x20) !== 0) {
      reader.readUnsignedByte();
      reader.readInt();
    }
    if ((flags1 & 0x40) !== 0) reader.skip(2);
    return;
  }

  const flags2 = reader.readUnsignedByte();
  if ((flags1 & 0x20) !== 0) reader.readUnsignedByte();
  if ((flags2 & 0x04) !== 0) readBendLikeEffect(reader);
  if ((flags1 & 0x40) !== 0) reader.skip(2);
  if ((flags2 & 0x02) !== 0) reader.readByte();
}

function readNoteEffects(reader: BinaryReader, extension: GuitarProExtension): void {
  const flags1 = reader.readUnsignedByte();
  const flags2 = extension === 'gp4' ? reader.readUnsignedByte() : 0;
  if ((flags1 & 0x01) !== 0) readBendLikeEffect(reader);
  if ((flags1 & 0x10) !== 0) reader.skip(4);
  if ((flags2 & 0x04) !== 0) reader.readUnsignedByte();
  if ((flags2 & 0x08) !== 0) reader.readUnsignedByte();
  if ((flags2 & 0x10) !== 0) reader.readByte();
  if ((flags2 & 0x20) !== 0) reader.skip(2);
}

function readBendLikeEffect(reader: BinaryReader): void {
  reader.skip(5);
  const pointCount = Math.max(0, reader.readInt());
  for (let index = 0; index < pointCount; index += 1) {
    reader.readInt();
    reader.readInt();
    reader.readByte();
  }
}

function addWarning(warnings: string[], warning: string): void {
  if (!warnings.includes(warning)) warnings.push(warning);
}

function readMixChange(reader: BinaryReader, extension: GuitarProExtension): void {
  reader.readByte();
  const volume = reader.readByte();
  const pan = reader.readByte();
  const chorus = reader.readByte();
  const reverb = reader.readByte();
  const phaser = reader.readByte();
  const tremolo = reader.readByte();
  const tempo = reader.readInt();
  [volume, pan, chorus, reverb, phaser, tremolo, tempo].forEach((value) => {
    if (value >= 0) reader.readByte();
  });
  if (extension === 'gp4') reader.readByte();
}

function divisionForType(type: number): { enters: number; times: number } {
  const divisions: Record<number, { enters: number; times: number }> = {
    3: { enters: 3, times: 2 },
    5: { enters: 5, times: 4 },
    6: { enters: 6, times: 4 },
    7: { enters: 7, times: 4 },
    9: { enters: 9, times: 8 },
    10: { enters: 10, times: 8 },
    11: { enters: 11, times: 8 },
    12: { enters: 12, times: 8 },
  };
  return divisions[type] ?? { enters: 1, times: 1 };
}

function isCompatibleGuitarTrack(track: GpTrack): boolean {
  return (
    track.tuningValues.length === 6
    && track.notes.length > 0
    && track.instrumentProgram >= 24
    && track.instrumentProgram <= 31
  );
}

function renderTab(track: GpTrack): { text: string; flippedText: string; block: TabBlock; notes: TabNoteEvent[] } {
  const sortedNotes = [...track.notes].sort((a, b) => a.startMs - b.startMs || a.string - b.string);
  const columnsByStart = new Map<number, number>();
  sortedNotes.forEach((note) => {
    if (!columnsByStart.has(note.startMs)) {
      columnsByStart.set(note.startMs, 3 + columnsByStart.size * 4);
    }
  });

  const width = Math.max(16, 8 + columnsByStart.size * 4);
  const rawLabels = track.tuningValues.map(noteNameFromMidi);
  const labelWidth = Math.max(1, ...rawLabels.map((label) => label.length));
  const labels = rawLabels.map((label) => label.padEnd(labelWidth, ' '));
  const bodies = Array.from({ length: 6 }, () => Array.from({ length: width }, () => '-'));
  const notePositions = new Map<GpNote, { line: number; column: number }>();

  sortedNotes.forEach((note) => {
    const line = note.string - 1;
    const column = columnsByStart.get(note.startMs) ?? 3;
    const fret = String(note.fret);
    for (let index = 0; index < fret.length; index += 1) {
      if (column + index < width) bodies[line][column + index] = fret[index];
    }
    notePositions.set(note, { line, column: labels[line].length + 1 + column });
  });

  const lines = bodies.map((body, index) => `${labels[index]}|${body.join('')}|`);
  const notes: TabNoteEvent[] = sortedNotes.map((note, index) => {
    const position = notePositions.get(note) ?? { line: note.string - 1, column: 2 };
    return {
      id: `${track.id}-note-${index}`,
      trackId: track.id,
      measure: note.measure,
      beat: note.beat,
      string: note.string,
      fret: note.fret,
      startMs: note.startMs,
      durationMs: note.durationMs,
      sourceLine: position.line,
      sourceColumn: position.column,
    };
  });

  const text = lines.join('\n');
  return {
    text,
    flippedText: flipAsciiTabBlocks(text),
    notes,
    block: {
      id: 'block-guitar-pro-1',
      startLine: 0,
      endLine: 5,
      lines,
      stringOrder: [1, 2, 3, 4, 5, 6],
    },
  };
}

function buildSupplementalText(song: GpSong, version: GuitarProVersion): string {
  return [
    `Format: ${version.label}`,
    song.artist ? `Artist: ${song.artist}` : '',
    `Measures: ${song.measureCount}`,
    `Tracks: ${song.tracks.length}`,
    song.comments ? `Comments:\n${song.comments}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function findPreviousFret(track: GpTrack, string: StringNumber): number {
  for (let index = track.notes.length - 1; index >= 0; index -= 1) {
    if (track.notes[index].string === string) return track.notes[index].fret;
  }
  return 0;
}

function noteNameFromMidi(value: number): string {
  const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  const name = names[((value % 12) + 12) % 12] ?? 'E';
  return name === 'E' && value >= 60 ? 'e' : name;
}

function standardTuningValues(): number[] {
  return [64, 59, 55, 50, 45, 40];
}

function clampTempo(value: number): number {
  if (!Number.isFinite(value)) return 120;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(value)));
}

function createId(prefix: string, seed: string): string {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return `${prefix}-${hash.toString(36)}`;
}
