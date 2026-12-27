import { flipAsciiTabBlocks } from '../../parsing/asciiTab';
import type {
  ImportedTab,
  StringNumber,
  TabBlock,
  TabNoteEvent,
  TabPlayOrder,
  TabTempoChange,
  TabTimeSignature,
  TabTrack,
} from '../../types/tab';
import { NO_COMPATIBLE_GUITAR_TRACK_WARNING } from '../importValidation';
import { getLegacyAlternateEndings, getPlayedBars, getRepeatMarks, NO_BAR_MARKS, type GpBarMarks } from './barOrder';
import { BinaryReader } from './binaryReader';
import {
  addNoteEffects,
  getHarmonicInterval,
  getNaturalHarmonic,
  getNoteTechniques,
  getWidestVibrato,
  linkNextNotes,
  NO_NOTE_EFFECTS,
  type GpHarmonic,
  type GpHarmonicType,
  type GpNote,
  type GpNoteEffects,
  type GpTrill,
  type GpVibrato,
} from './noteTechniques';
import {
  addGraceEffects,
  getStoredGrace,
  placeGraceNotes,
  type GpGrace,
  type StoredGrace,
} from './graceNotes';
import { loadScore, type StoredValues } from './scoreLoader';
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
  capo: number;
  instrumentProgram: number;
  notes: GpNote[];
}

interface GpTempoChange {
  tick: number;
  bpm: number;
}

interface GpTempoSegment extends GpTempoChange {
  startMs: number;
}

interface GpSong {
  title: string;
  artist?: string;
  comments: string;
  tempo: number;
  tempoChanges: GpTempoChange[];
  tracks: GpTrack[];
  measureCount: number;
  bars: GpBarMarks[];
  /** Start of each bar, followed by the end of the last one. */
  barStartTicks: number[];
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
const QUARTER_TICKS = 960;
const MIN_NOTE_DURATION_MS = 60;
const DEAD_NOTE_FRET = -1;
type SlideDirection = 'up' | 'down';
// Slide codes used by GP3 and GP4 files. 1 and 2 slide to the next note.
const LEGACY_SLIDES_IN: Record<number, SlideDirection | undefined> = { [-1]: 'up', [-2]: 'down' };
const LEGACY_SLIDES_OUT: Record<number, SlideDirection | undefined> = { 3: 'down', 4: 'up' };
// The same slides as alphaTab numbers them in SlideInType and SlideOutType.
const SLIDES_IN: Record<number, SlideDirection | undefined> = { 1: 'up', 2: 'down' };
const SLIDES_OUT: Record<number, SlideDirection | undefined> = { 3: 'up', 4: 'down' };
// Harmonic codes used by GP4 files, with the distance from the fretted to the touched fret.
// 1 is a natural harmonic.
const LEGACY_HARMONICS: Record<number, { type: GpHarmonicType; touchedFret: number } | undefined> = {
  3: { type: 'tap-harmonic', touchedFret: 12 },
  4: { type: 'pinch-harmonic', touchedFret: 12 },
  5: { type: 'semi-harmonic', touchedFret: 12 },
  15: { type: 'artificial-harmonic', touchedFret: 5 },
  17: { type: 'artificial-harmonic', touchedFret: 7 },
  22: { type: 'artificial-harmonic', touchedFret: 12 },
};
// Trill speeds used by GP4 files, as note values.
const LEGACY_TRILL_SPEEDS: Record<number, number | undefined> = { 1: 16, 2: 32, 3: 64 };
const DEFAULT_TRILL_SPEED = 32;
const ALPHATAB_GRACE_ON_BEAT = 1;
const TAPPING_CODE = 1;
// How a GP3 or GP4 grace note is connected to its main note. A bend is part of the stored grace note.
const LEGACY_GRACE_LEADS: Record<number, GpNoteEffects['leadsTo']> = { 1: 'slide', 3: 'hammer-pull' };
// alphaTab's VibratoType.
const VIBRATOS: Record<number, GpVibrato | undefined> = { 1: 'slight', 2: 'wide' };
// alphaTab's HarmonicType.
const HARMONICS: Record<number, GpHarmonicType | undefined> = {
  1: 'natural-harmonic',
  2: 'artificial-harmonic',
  3: 'pinch-harmonic',
  4: 'tap-harmonic',
  5: 'semi-harmonic',
  6: 'feedback-harmonic',
};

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
  let stored: StoredValues;
  try {
    const alphaTab = await import('@coderline/alphatab');
    const loaded = loadScore(alphaTab, new Uint8Array(buffer));
    score = loaded.score as AlphaTabScore;
    stored = loaded.stored;
  } catch (error) {
    throw new Error(`Unsupported Guitar Pro version. AlphaTab could not parse this ${extension.toUpperCase()} file.`, {
      cause: error,
    });
  }

  const tempo = clampTempo(score.tempo);
  const song = readAlphaTabSong(score, tempo, stored);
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

async function buildTrackChoices(context: TrackChoiceContext): Promise<GuitarProTrackChoice[]> {
  const compatibleTracks = context.song.tracks.filter(isCompatibleGuitarTrack);
  const skippedTrackCount = context.song.tracks.length - compatibleTracks.length;
  const warnings = [...context.song.warnings];
  if (skippedTrackCount > 0) {
    warnings.push(
      `Skipped ${skippedTrackCount} incompatible track(s); tracks must use a General MIDI guitar instrument, six strings, and contain notes.`,
    );
  }
  const importedAt = new Date().toISOString();
  const tempoMap = buildTempoMap(context.song);
  const tempoChanges: TabTempoChange[] = tempoMap.map(({ startMs, bpm }) => ({ startMs, bpm }));
  const playedBars = await getPlayedBars(context.song.bars);
  const repeatMarks = getRepeatMarks(context.song.bars);
  const playOrder: TabPlayOrder | null = playedBars && {
    measures: playedBars,
    measureStartsMs: context.song.barStartTicks.map((tick) => tickToMs(tick, tempoMap)),
  };

  return compatibleTracks.map((sourceTrack) => {
    const rendered = renderTab(sourceTrack, context.song.bars, tempoMap);
    const tuning = sourceTrack.tuningValues.map(noteNameFromMidi);
    const name = sanitizeImportedTrackName(sourceTrack.name, sourceTrack.sourceTrackNumber);
    const track: TabTrack = {
      id: sourceTrack.id,
      name,
      tuning,
      tuningMidi: [...sourceTrack.tuningValues],
      ...(sourceTrack.capo > 0 ? { capo: sourceTrack.capo } : {}),
      stringCount: 6,
      notes: rendered.notes,
    };
    const tab: ImportedTab = {
      id: createId('gp', `${context.idSeed}:${sourceTrack.id}`),
      title: context.title,
      artist: context.artist,
      sourceFileName: context.fileName,
      sourceFormat: 'guitar-pro',
      tabText: rendered.text,
      flippedTabText: flipAsciiTabBlocks(rendered.text),
      supplementalText: context.supplementalText,
      tempo: { bpm: tempoMap[0].bpm, source: 'imported' },
      ...(tempoChanges.length > 1 ? { tempoChanges } : {}),
      timeSignatures: context.song.timeSignatures,
      ...(playOrder ? { playOrder } : {}),
      ...(repeatMarks.length > 0 ? { repeatMarks } : {}),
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
  start: number;
  tempoAutomations: Array<{ value: number; ratioPosition: number }>;
  calculateDuration(): number;
  isRepeatStart: boolean;
  repeatCount: number;
  alternateEndings: number;
  directions: Set<number> | null;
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
  capo: number;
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
  /** Where the beat is written, before grace notes take time from it. */
  absoluteDisplayStart: number;
  /** 0 for grace notes. */
  displayDuration: number;
  playbackDuration: number;
  /** 0 for a normal beat and 1 for a grace note on the beat. */
  graceType: number;
  vibrato: number;
  tap: boolean;
  hasWhammyBar: boolean;
  whammyBarPoints: AlphaTabBendPoint[] | null;
  notes: AlphaTabNote[];
}

interface AlphaTabBendPoint {
  /** From 0 to 60. */
  offset: number;
  /** In quarter tones. */
  value: number;
}

interface AlphaTabNote {
  string: number;
  fret: number;
  isDead: boolean;
  isTieDestination: boolean;
  tieOrigin: AlphaTabNote | null;
  hasBend: boolean;
  bendPoints: AlphaTabBendPoint[] | null;
  hammerPullDestination: AlphaTabNote | null;
  slideInType: number;
  slideOutType: number;
  slideTarget: AlphaTabNote | null;
  vibrato: number;
  harmonicType: number;
  /** 0 when alphaTab does not know how the harmonic sounds. */
  harmonicPitch: number;
  realValue: number;
  realValueWithoutHarmonic: number;
  isPalmMute: boolean;
  isLeftHandTapped: boolean;
  isTrill: boolean;
  trillFret: number;
  /** The note value of each note in the trill, such as 16. Always 16 for GPX and GP files. */
  trillSpeed: number;
}

function readAlphaTabSong(score: AlphaTabScore, tempo: number, stored: StoredValues): GpSong {
  const warnings: string[] = [];
  const tracks = score.tracks.map((track) => readAlphaTabTrack(track, warnings, stored));
  const lastBar = score.masterBars[score.masterBars.length - 1];

  return {
    title: score.title,
    artist: score.artist || undefined,
    comments: [score.notices, score.tab ? `Tab: ${score.tab}` : ''].filter(Boolean).join('\n'),
    tempo,
    tempoChanges: score.masterBars.flatMap((bar) => bar.tempoAutomations.map((automation) => ({
      tick: Math.round(bar.start + bar.calculateDuration() * automation.ratioPosition),
      bpm: automation.value,
    }))),
    tracks,
    measureCount: score.masterBars.length,
    bars: score.masterBars.map((bar) => ({
      isRepeatStart: bar.isRepeatStart,
      repeatCount: bar.repeatCount,
      alternateEndings: bar.alternateEndings,
      directions: bar.directions ?? NO_BAR_MARKS.directions,
    })),
    barStartTicks: [
      ...score.masterBars.map((bar) => bar.start),
      ...(lastBar ? [lastBar.start + lastBar.calculateDuration()] : []),
    ],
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

function readAlphaTabTrack(
  track: AlphaTabTrack,
  warnings: string[],
  stored: StoredValues,
): GpTrack {
  const staff = track.staves.find((candidate) => candidate.tuning.length >= 4) ?? track.staves[0];
  const tuningValues = staff?.tuning.slice(0, 7) ?? standardTuningValues();
  const notesByVoice: GpNote[][] = [];
  const notesBySource = new Map<AlphaTabNote, GpNote>();

  staff?.bars.forEach((bar) => {
    bar.voices.forEach((voice, voiceIndex) => {
      const notes = (notesByVoice[voiceIndex] ??= []);
      let beatNumber = 0;
      let graceOffsetTicks = 0;
      voice.beats.forEach((beat) => {
        const isGrace = beat.graceType !== 0;
        // GP5 grace notes belong to one note each, so those of a chord sound together.
        const storedGrace = stored.storedGraces.get(beat);
        const isWithPreviousGrace = storedGrace !== undefined && graceOffsetTicks > 0;
        if (!isWithPreviousGrace) beatNumber += 1;
        const graceTicks = stored.graceTicks.get(beat) ?? beat.playbackDuration;
        const grace: GpGrace | undefined = isGrace
          ? {
            ticks: graceTicks,
            ...storedGrace,
            offsetTicks: storedGrace ? 0 : graceOffsetTicks,
            isOnBeat: beat.graceType === ALPHATAB_GRACE_ON_BEAT,
          }
          : undefined;
        graceOffsetTicks = isGrace ? graceOffsetTicks + graceTicks : 0;
        const startTick = beat.absoluteDisplayStart;
        const endTick = startTick + beat.displayDuration;
        beat.notes.forEach((note) => {
          if (tuningValues.length !== 6) return;
          const string = alphaTabStringToTabRebelString(note.string, tuningValues.length);
          if (!string || (!note.isDead && (note.fret < 0 || note.fret >= 100))) return;

          const tiedNote = note.isTieDestination && note.tieOrigin
            ? notesBySource.get(note.tieOrigin)
            : undefined;
          const effects = readAlphaTabNoteEffects(note, beat, stored);
          if (tiedNote) {
            tiedNote.endTick = Math.max(tiedNote.endTick, endTick);
            addNoteEffects(tiedNote, effects, startTick, endTick);
            notesBySource.set(note, tiedNote);
            return;
          }

          const importedNote: GpNote = {
            string,
            fret: note.isDead ? DEAD_NOTE_FRET : note.fret,
            startTick,
            endTick,
            measure: bar.index + 1,
            beat: beatNumber,
            ...(grace ? { grace } : {}),
          };
          if (grace) addGraceEffects(importedNote, grace, effects);
          else addNoteEffects(importedNote, effects, startTick, endTick);
          notes.push(importedNote);
          notesBySource.set(note, importedNote);
        });
      });
    });
  });

  notesBySource.forEach((importedNote, note) => {
    const target = note.hammerPullDestination ?? note.slideTarget;
    const next = target ? notesBySource.get(target) : undefined;
    if (next && next !== importedNote && next.string === importedNote.string) {
      next.reachedFrom = { fret: importedNote.fret, by: note.slideTarget === target ? 'slide' : 'hammer-pull' };
    }
  });

  notesByVoice.forEach(placeGraceNotes);

  if (track.staves.length > 1) {
    addWarning(warnings, 'Only the first compatible staff from multi-staff Guitar Pro tracks is imported.');
  }

  return {
    id: `track-guitar-pro-${track.index + 1}`,
    sourceTrackNumber: track.index + 1,
    name: track.name || `Track ${track.index + 1}`,
    tuningValues,
    capo: Math.max(0, staff?.capo ?? 0),
    instrumentProgram: track.playbackInfo.program,
    notes: notesByVoice.flat(),
  };
}

function readAlphaTabNoteEffects(note: AlphaTabNote, beat: AlphaTabBeat, stored: StoredValues): GpNoteEffects {
  const harmonicType = HARMONICS[note.harmonicType];
  return {
    bend: note.hasBend ? toGpPoints(stored.bendPoints.get(note) ?? note.bendPoints) : [],
    bar: beat.hasWhammyBar ? toGpPoints(stored.barPoints.get(beat) ?? beat.whammyBarPoints) : undefined,
    slideIn: SLIDES_IN[note.slideInType],
    slideOut: SLIDES_OUT[note.slideOutType],
    vibrato: getWidestVibrato(VIBRATOS[note.vibrato], VIBRATOS[beat.vibrato]),
    harmonic: harmonicType && {
      type: harmonicType,
      semitones: note.harmonicPitch === 0 ? 0 : note.realValue - note.realValueWithoutHarmonic,
    },
    isPalmMuted: note.isPalmMute,
    isTapped: beat.tap || note.isLeftHandTapped,
    trill: note.isTrill ? getTrill(note.trillFret, stored.trillTicks.get(note) ?? getTicks(note.trillSpeed)) : undefined,
  };
}

function toGpPoints(points: AlphaTabBendPoint[] | null): GpNoteEffects['bend'] {
  return (points ?? []).map(({ offset, value }) => ({ position: offset / 60, semitones: value / 2 }));
}

function getTicks(noteValue: number): number {
  return (QUARTER_TICKS * 4) / noteValue;
}

function getTrill(fret: number, noteTicks: number): GpTrill | undefined {
  return fret >= 0 && fret < 100 ? { fret, noteTicks } : undefined;
}

function alphaTabStringToTabRebelString(alphaTabString: number, stringCount: number): StringNumber | null {
  const string = stringCount - alphaTabString + 1;
  return string >= 1 && string <= 6 ? (string as StringNumber) : null;
}

function buildTempoMap(song: Pick<GpSong, 'tempo' | 'tempoChanges'>): GpTempoSegment[] {
  const segments: GpTempoSegment[] = [{ tick: 0, startMs: 0, bpm: clampTempo(song.tempo) }];
  [...song.tempoChanges].sort((a, b) => a.tick - b.tick).forEach((change) => {
    const previous = segments[segments.length - 1];
    const bpm = clampTempo(change.bpm);
    if (change.tick <= previous.tick) {
      previous.bpm = bpm;
    } else if (bpm !== previous.bpm) {
      segments.push({ tick: change.tick, startMs: tickToMs(change.tick, segments), bpm });
    }
  });
  return segments;
}

function tickToMs(tick: number, tempoMap: GpTempoSegment[]): number {
  let segment = tempoMap[0];
  for (const candidate of tempoMap) {
    if (candidate.tick > tick) break;
    segment = candidate;
  }
  return Math.max(0, Math.round(segment.startMs + ((tick - segment.tick) * 60_000) / (segment.bpm * QUARTER_TICKS)));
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
  const measureTicks: number[] = [];
  const bars: GpBarMarks[] = [];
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
    measureTicks.push((numerator * QUARTER_TICKS * 4) / denominator);
    bars.push({
      ...NO_BAR_MARKS,
      isRepeatStart: header.isRepeatStart,
      repeatCount: header.repeatCount,
      alternateEndings: header.lastEndingPass === undefined
        ? 0
        : getLegacyAlternateEndings(header.lastEndingPass, bars),
    });
  }

  const tracks = Array.from({ length: trackCount }, (_, index) => readTrack(reader, index + 1, channelPrograms));

  const tempoChanges: GpTempoChange[] = [];
  const barStartTicks = [0];
  let measureStartTick = 0;
  for (let measure = 0; measure < measureCount; measure += 1) {
    // Tracks without content store one placeholder beat, so the written beats decide how
    // long the measure is. That also keeps pickup measures short.
    let writtenTicks = 0;
    for (const track of tracks) {
      writtenTicks = Math.max(writtenTicks, readMeasure({
        reader,
        track,
        tempoChanges,
        measure: measure + 1,
        measureStartTick,
        warnings,
        extension: version.extension,
      }));
    }
    measureStartTick += writtenTicks || measureTicks[measure];
    barStartTicks.push(measureStartTick);
  }
  tracks.forEach((track) => {
    linkNextNotes(track.notes);
    placeGraceNotes(track.notes);
  });

  return {
    title: info.title,
    artist: info.artist,
    comments: info.comments,
    tempo,
    tempoChanges,
    tracks,
    measureCount,
    bars,
    barStartTicks,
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

interface MeasureHeader {
  numerator?: number;
  denominator?: number;
  isRepeatStart: boolean;
  repeatCount: number;
  lastEndingPass?: number;
}

function readMeasureHeader(reader: BinaryReader): MeasureHeader {
  const flags = reader.readUnsignedByte();
  const numerator = (flags & 0x01) !== 0 ? reader.readByte() : undefined;
  const denominator = (flags & 0x02) !== 0 ? reader.readByte() : undefined;
  const isRepeatStart = (flags & 0x04) !== 0;
  // The file counts the extra passes, not the first one.
  const repeatCount = (flags & 0x08) !== 0 ? Math.max(0, reader.readByte()) + 1 : 0;
  const lastEndingPass = (flags & 0x10) !== 0 ? reader.readUnsignedByte() : undefined;
  if ((flags & 0x20) !== 0) {
    reader.readStringByteSizeOfInteger();
    reader.skip(4);
  }
  if ((flags & 0x40) !== 0) {
    reader.readByte();
    reader.skip(1);
  }
  return { numerator, denominator, isRepeatStart, repeatCount, lastEndingPass };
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
  const capo = Math.max(0, reader.readInt());
  reader.skip(4);

  return {
    id: `track-guitar-pro-${number}`,
    sourceTrackNumber: number,
    name: name || `Track ${number}`,
    tuningValues,
    capo,
    instrumentProgram: channelPrograms[primaryChannel - 1] ?? -1,
    notes: [],
  };
}

interface MeasureContext {
  reader: BinaryReader;
  track: GpTrack;
  tempoChanges: GpTempoChange[];
  measure: number;
  measureStartTick: number;
  warnings: string[];
  extension: GuitarProExtension;
}

/** Returns the length of the written beats, or 0 when the measure only holds a placeholder. */
function readMeasure(context: MeasureContext): number {
  const beatCount = Math.max(0, context.reader.readInt());
  let tick = context.measureStartTick;
  let hasWrittenBeat = false;
  let beatNumber = 1;
  for (let beat = 0; beat < beatCount; beat += 1) {
    const { durationTicks, isPlaceholder, hasGraceNotes } = readBeat(context, tick, beatNumber);
    tick += durationTicks;
    // Grace notes count as a beat of their own.
    beatNumber += hasGraceNotes ? 2 : 1;
    if (!isPlaceholder) hasWrittenBeat = true;
  }
  return hasWrittenBeat ? tick - context.measureStartTick : 0;
}

function readBeat(
  { reader, track, tempoChanges, measure, warnings, extension }: MeasureContext,
  startTick: number,
  beat: number,
): { durationTicks: number; isPlaceholder: boolean; hasGraceNotes: boolean } {
  const flags = reader.readUnsignedByte();
  const isPlaceholder = (flags & 0x40) !== 0 && reader.readUnsignedByte() === 0;
  const durationTicks = readDurationTicks(reader, flags);

  if ((flags & 0x02) !== 0) {
    readChord(reader, extension);
    addWarning(warnings, 'Chord diagrams are imported as played notes only.');
  }

  if ((flags & 0x04) !== 0) reader.readStringByteSizeOfInteger();
  const beatEffects = (flags & 0x08) !== 0 ? readBeatEffects(reader, extension) : null;
  if ((flags & 0x10) !== 0) {
    const bpm = readMixChange(reader, extension);
    if (bpm > 0) tempoChanges.push({ tick: startTick, bpm });
  }

  let hasGraceNotes = false;
  const beatNotes: GpNote[] = [];
  const stringFlags = reader.readUnsignedByte();
  for (let bit = 6; bit >= 0; bit -= 1) {
    const fileStringNumber = 6 - bit + 1;
    if ((stringFlags & (1 << bit)) === 0 || fileStringNumber > track.tuningValues.length) continue;

    const { fret, isTied, effects: noteEffects, grace } = readNote(reader, extension);
    if (track.tuningValues.length !== 6) continue;

    const effects: GpNoteEffects = {
      ...noteEffects,
      vibrato: getWidestVibrato(noteEffects.vibrato, beatEffects?.vibrato),
      harmonic: noteEffects.harmonic ?? beatEffects?.getHarmonic?.(fret),
      isTapped: beatEffects?.isTapped,
      bar: beatEffects?.bar,
    };
    const string = fileStringNumber as StringNumber;
    const endTick = startTick + durationTicks;
    if (grace) {
      const graceNote: GpNote = {
        string,
        fret: grace.fret,
        startTick,
        endTick: startTick,
        measure,
        beat,
        grace: { offsetTicks: 0, isOnBeat: false, ...grace.stored },
      };
      addNoteEffects(graceNote, { bend: [], leadsTo: grace.leadsTo }, startTick, startTick);
      hasGraceNotes = true;
      track.notes.push(graceNote);
    }
    if (isTied) {
      const tiedNote = findPreviousNote(track, string);
      if (tiedNote) {
        tiedNote.endTick = endTick;
        addNoteEffects(tiedNote, effects, startTick, endTick);
      }
      continue;
    }
    const note: GpNote = { string, fret, startTick, endTick, measure, beat };
    addNoteEffects(note, effects, startTick, endTick);
    beatNotes.push(note);
    track.notes.push(note);
  }
  if (hasGraceNotes) beatNotes.forEach((note) => { note.beat += 1; });

  return { durationTicks, isPlaceholder, hasGraceNotes };
}

function readDurationTicks(reader: BinaryReader, flags: number): number {
  const durationByte = reader.readByte();
  let ticks = QUARTER_TICKS / Math.pow(2, durationByte);
  if ((flags & 0x01) !== 0) ticks *= 1.5;

  if ((flags & 0x20) !== 0) {
    const division = divisionForType(reader.readInt());
    ticks *= division.times / division.enters;
  }

  return ticks;
}

function readNote(
  reader: BinaryReader,
  extension: GuitarProExtension,
): { fret: number; isTied: boolean; effects: GpNoteEffects; grace?: LegacyGrace } {
  const flags = reader.readUnsignedByte();
  const noteType = (flags & 0x20) !== 0 ? reader.readUnsignedByte() : 0;
  if ((flags & 0x01) !== 0) reader.skip(2);
  if ((flags & 0x10) !== 0) reader.readByte();
  const fret = (flags & 0x20) !== 0 ? reader.readByte() : 0;
  if ((flags & 0x80) !== 0) reader.skip(2);
  const { grace, ...effects }: LegacyNoteEffects = (flags & 0x08) !== 0
    ? readNoteEffects(reader, extension, fret)
    : NO_NOTE_EFFECTS;

  if (noteType === 0x03) return { fret: DEAD_NOTE_FRET, isTied: false, effects, grace };
  return { fret: fret >= 0 && fret < 100 ? fret : 0, isTied: noteType === 0x02, effects, grace };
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

interface LegacyGrace {
  fret: number;
  leadsTo: GpNoteEffects['leadsTo'];
  stored: StoredGrace;
}

interface LegacyNoteEffects extends GpNoteEffects {
  grace?: LegacyGrace;
}

interface BeatEffects {
  vibrato?: GpVibrato;
  isTapped: boolean;
  bar?: GpNoteEffects['bend'];
  /** GP3 marks harmonics on the whole beat. */
  getHarmonic?: (fret: number) => GpHarmonic;
}

function readBeatEffects(reader: BinaryReader, extension: GuitarProExtension): BeatEffects {
  const flags1 = reader.readUnsignedByte();
  if (extension === 'gp3') {
    const hasBarOrTapping = (flags1 & 0x20) !== 0;
    const code = hasBarOrTapping ? reader.readUnsignedByte() : 0;
    const barDepth = hasBarOrTapping ? reader.readInt() : 0;
    if ((flags1 & 0x40) !== 0) reader.skip(2);
    return {
      vibrato: getBeatVibrato(flags1) ?? ((flags1 & 0x01) !== 0 ? 'slight' : undefined),
      isTapped: code === TAPPING_CODE,
      bar: hasBarOrTapping && code === 0 ? getGp3Dip(barDepth) : undefined,
      getHarmonic: (flags1 & 0x04) !== 0
        ? getNaturalHarmonic
        // The file does not say where the string is touched. An octave up is the usual place.
        : (flags1 & 0x08) !== 0 ? () => getFrettedHarmonic('artificial-harmonic', 12) : undefined,
    };
  }

  const flags2 = reader.readUnsignedByte();
  const code = (flags1 & 0x20) !== 0 ? reader.readUnsignedByte() : 0;
  const bar = (flags2 & 0x04) !== 0 ? readBendLikeEffect(reader) : undefined;
  if ((flags1 & 0x40) !== 0) reader.skip(2);
  if ((flags2 & 0x02) !== 0) reader.readByte();
  return { vibrato: getBeatVibrato(flags1), isTapped: code === TAPPING_CODE, bar };
}

/** The vibrato made with the tremolo bar, which these files call wide. */
function getBeatVibrato(flags: number): GpVibrato | undefined {
  return (flags & 0x02) !== 0 ? 'wide' : undefined;
}

function getFrettedHarmonic(type: GpHarmonicType, touchedFret: number): GpHarmonic {
  return { type, semitones: getHarmonicInterval(touchedFret) };
}

function readLegacyHarmonic(code: number, fret: number): GpHarmonic | undefined {
  if (code === 1) return getNaturalHarmonic(fret);
  const harmonic = LEGACY_HARMONICS[code];
  return harmonic && getFrettedHarmonic(harmonic.type, harmonic.touchedFret);
}

function readNoteEffects(reader: BinaryReader, extension: GuitarProExtension, fret: number): LegacyNoteEffects {
  const flags1 = reader.readUnsignedByte();
  const flags2 = extension === 'gp4' ? reader.readUnsignedByte() : 0;
  const bend = (flags1 & 0x01) !== 0 ? readBendLikeEffect(reader) : [];
  const grace = (flags1 & 0x10) !== 0 ? readGrace(reader) : undefined;
  if ((flags2 & 0x04) !== 0) reader.readUnsignedByte();
  const slide = (flags2 & 0x08) !== 0 ? reader.readByte() : 0;
  const harmonicCode = (flags2 & 0x10) !== 0 ? reader.readByte() : 0;
  const trill = (flags2 & 0x20) !== 0
    ? getTrill(reader.readByte(), getTicks(LEGACY_TRILL_SPEEDS[reader.readByte()] ?? DEFAULT_TRILL_SPEED))
    : undefined;

  const hasGp3Slide = extension === 'gp3' && (flags1 & 0x04) !== 0;
  return {
    bend,
    slideIn: LEGACY_SLIDES_IN[slide],
    slideOut: LEGACY_SLIDES_OUT[slide],
    leadsTo: hasGp3Slide || slide === 1 || slide === 2
      ? 'slide'
      : (flags1 & 0x02) !== 0 ? 'hammer-pull' : undefined,
    vibrato: (flags2 & 0x40) !== 0 ? 'slight' : undefined,
    harmonic: readLegacyHarmonic(harmonicCode, fret),
    isPalmMuted: (flags2 & 0x02) !== 0,
    trill,
    grace,
  };
}

function readGrace(reader: BinaryReader): LegacyGrace {
  const fret = reader.readByte();
  reader.readByte(); // loudness
  const transition = reader.readUnsignedByte();
  const stored = getStoredGrace(transition, reader.readUnsignedByte());
  return { fret: fret >= 0 && fret < 100 ? fret : DEAD_NOTE_FRET, leadsTo: LEGACY_GRACE_LEADS[transition], stored };
}

function readBendLikeEffect(reader: BinaryReader): GpNoteEffects['bend'] {
  reader.skip(5);
  const pointCount = Math.max(0, reader.readInt());
  const points: GpNoteEffects['bend'] = [];
  for (let index = 0; index < pointCount; index += 1) {
    const position = reader.readInt() / 60;
    const semitones = toSemitones(reader.readInt());
    reader.readByte();
    points.push({ position, semitones });
  }
  return points;
}

/** The file counts 100 for a whole step and only means multiples of a quarter tone. */
function toSemitones(value: number): number {
  return Math.trunc(value / 25) / 2;
}

/** GP3 only knows one tremolo bar move, down and back up, and stores its depth. */
function getGp3Dip(depth: number): GpNoteEffects['bend'] {
  return [
    { position: 0, semitones: 0 },
    { position: 0.5, semitones: toSemitones(-depth) },
    { position: 1, semitones: 0 },
  ];
}

function addWarning(warnings: string[], warning: string): void {
  if (!warnings.includes(warning)) warnings.push(warning);
}

/** Returns the new tempo, or a negative number when the change leaves it alone. */
function readMixChange(reader: BinaryReader, extension: GuitarProExtension): number {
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
  return tempo;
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
    && track.notes.some((note) => note.fret >= 0)
    && track.instrumentProgram >= 24
    && track.instrumentProgram <= 31
  );
}

const MEASURE_LEAD_COLUMNS = 3;
const MIN_NOTE_COLUMNS = 4;
// Repeat dots go on the two middle strings, as in printed tabs: |*--5--*|
const REPEAT_SIGN_LINES = new Set([2, 3]);

function renderTab(
  track: GpTrack,
  bars: readonly GpBarMarks[],
  tempoMap: GpTempoSegment[],
): { text: string; block: TabBlock; notes: TabNoteEvent[] } {
  const sortedNotes = [...track.notes].sort((a, b) => a.startTick - b.startTick || a.string - b.string);
  const playedNotes = sortedNotes.map((note) => {
    const startMs = tickToMs(note.startTick, tempoMap);
    const durationMs = Math.max(MIN_NOTE_DURATION_MS, tickToMs(note.endTick, tempoMap) - startMs);
    const isDead = note.fret === DEAD_NOTE_FRET;
    const played = isDead
      ? { techniques: [{ type: 'mute' as const, symbol: 'x' }], prefix: '', suffix: '', lead: 0 }
      : getNoteTechniques(note);
    return { note, startMs, durationMs, fretText: isDead ? 'x' : String(note.fret), ...played };
  });
  const leadByStart = new Map<number, number>();
  const widthsByMeasure = new Map<number, Map<number, number>>();
  playedNotes.forEach(({ note, fretText, suffix, lead, techniques }) => {
    leadByStart.set(note.startTick, Math.max(leadByStart.get(note.startTick) ?? 0, lead));
    const widths = widthsByMeasure.get(note.measure) ?? new Map<number, number>();
    // Tremolo bar marks are printed above the strings and must not run into each other.
    const markLength = techniques.find(({ type }) => type === 'tremolo-bar')?.symbol.length ?? 0;
    // Grace notes stand close to their main note, as in 5h7.
    const width = Math.max(note.grace && !note.grace.isHeld ? 0 : MIN_NOTE_COLUMNS, fretText.length + suffix.length + 1, markLength + 1);
    widths.set(note.startTick, Math.max(widths.get(note.startTick) ?? 0, width));
    widthsByMeasure.set(note.measure, widths);
  });

  const columnsByStart = new Map<number, number>();
  const barColumns: number[] = [];
  const repeatColumns: number[] = [];
  let column = 0;
  for (let measure = 1; measure <= bars.length; measure += 1) {
    if (bars[measure - 1].isRepeatStart) repeatColumns.push(column);
    column += MEASURE_LEAD_COLUMNS;
    widthsByMeasure.get(measure)?.forEach((width, startTick) => {
      column += leadByStart.get(startTick) ?? 0;
      columnsByStart.set(startTick, column);
      column += width;
    });
    if (bars[measure - 1].repeatCount > 1) repeatColumns.push(column - 1);
    barColumns.push(column);
    column += 1;
  }

  const rawLabels = track.tuningValues.map(noteNameFromMidi);
  const labelWidth = Math.max(1, ...rawLabels.map((label) => label.length));
  const bodies = Array.from({ length: 6 }, (_, line) => {
    const body = Array.from({ length: column }, () => '-');
    barColumns.forEach((barColumn) => { body[barColumn] = '|'; });
    if (REPEAT_SIGN_LINES.has(line)) {
      repeatColumns.forEach((repeatColumn) => { body[repeatColumn] = '*'; });
    }
    return body;
  });

  const notes: TabNoteEvent[] = playedNotes.map((played, index) => {
    const { note, startMs, durationMs, fretText, techniques, pitchCurve, prefix, suffix } = played;
    const line = note.string - 1;
    const noteColumn = columnsByStart.get(note.startTick) ?? MEASURE_LEAD_COLUMNS;
    Array.from(prefix + fretText + suffix).forEach((character, offset) => {
      bodies[line][noteColumn - prefix.length + offset] = character;
    });
    return {
      id: `${track.id}-note-${index}`,
      trackId: track.id,
      measure: note.measure,
      beat: note.beat,
      string: note.string,
      fret: note.fret,
      startMs,
      durationMs,
      sourceLine: line,
      sourceColumn: labelWidth + 1 + noteColumn,
      ...(techniques.length > 0 ? { techniques } : {}),
      ...(pitchCurve ? { pitchCurve } : {}),
    };
  });

  const lines = bodies.map((body, index) => `${rawLabels[index].padEnd(labelWidth, ' ')}|${body.join('')}`);
  return {
    text: lines.join('\n'),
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

function findPreviousNote(track: GpTrack, string: StringNumber): GpNote | undefined {
  for (let index = track.notes.length - 1; index >= 0; index -= 1) {
    const note = track.notes[index];
    if (note.string === string && note.fret !== DEAD_NOTE_FRET) return note;
  }
  return undefined;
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
