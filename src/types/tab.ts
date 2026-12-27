export type StringNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type SourceFormat = 'ascii' | 'guitar-pro';

export type TempoSource = 'detected' | 'default' | 'imported';

export type ViewMode = 'normal' | 'tabrebel';

export type NeckOrientation = 'player' | 'audience';

export type TabTechniqueType =
  | 'hammer-on'
  | 'pull-off'
  | 'slide-up'
  | 'slide-down'
  | 'bend'
  | 'mute'
  | 'ghost-note'
  | 'vibrato'
  | 'wide-vibrato'
  | 'natural-harmonic'
  | 'artificial-harmonic'
  | 'pinch-harmonic'
  | 'tap-harmonic'
  | 'semi-harmonic'
  | 'feedback-harmonic'
  | 'tapping'
  | 'palm-mute'
  | 'trill'
  | 'tremolo-bar'
  | 'grace-note';

export interface TabTechnique {
  type: TabTechniqueType;
  symbol: string;
  fromFret?: number;
  targetFret?: number;
  /** How far above its written fret a harmonic sounds, or the furthest a tremolo bar moves the pitch. */
  semitones?: number;
}

/** A pitch reached during a note: position from 0 (start) to 1 (end), and semitones above the fret. */
export type TabPitchPoint = [position: number, semitones: number];

export interface TempoInfo {
  bpm: number;
  source: TempoSource;
}

export interface TabTimeSignature {
  measure: number;
  numerator: number;
  denominator: number;
}

/** A mid-song tempo, applying from startMs until the next change. */
export interface TabTempoChange {
  startMs: number;
  bpm: number;
}

/** Playback order for a song with repeats, endings, or jumps such as D.C. al Fine. */
export interface TabPlayOrder {
  /** Bar numbers in the order they are played. */
  measures: number[];
  /**
   * Start time of each printed bar, followed by the end time of the last one. Left out for
   * ASCII tabs, which have no rhythm.
   */
  measureStartsMs?: number[];
}

/** Repeat marks to print above one bar, when the strings do not show them. */
export interface TabRepeatMark {
  /** Bar number, counted from 1. */
  bar: number;
  isStart?: boolean;
  isEnd?: boolean;
  /** Times to play the section that ends at this bar. */
  count?: number;
  /** The passes of the ending that starts at this bar. */
  passes?: number[];
  /** Jump marks: "Segno" and "Coda" start the bar, and others such as "D.C. al Fine" end it. */
  labels?: string[];
}

export interface TabNoteEvent {
  id: string;
  trackId: string;
  measure?: number;
  beat?: number;
  string: StringNumber;
  fret: number;
  startMs: number;
  durationMs: number;
  sourceLine: number;
  sourceColumn: number;
  techniques?: TabTechnique[];
  /** Exact pitch movement of a bend, a slide out, a trill, or the tremolo bar, when the source file has it. */
  pitchCurve?: TabPitchPoint[];
}

export interface TabTrack {
  id: string;
  name: string;
  tuning: string[];
  tuningMidi?: number[];
  /** Capo fret from the source file; note frets are relative to it. */
  capo?: number;
  stringCount: 6;
  notes: TabNoteEvent[];
}

export interface TabBlock {
  id: string;
  startLine: number;
  endLine: number;
  lines: string[];
  stringOrder: StringNumber[];
}

export interface ChordDiagram {
  name: string;
  frets: Array<number | null>;
  fingers?: Array<number | null>;
  baseFret?: number;
  barres?: ChordBarre[];
}

export interface ChordBarre {
  fret: number;
  fromString: number;
  toString: number;
  finger?: number;
}

export interface ImportedTab {
  id: string;
  title: string;
  artist?: string;
  sourceFileName: string;
  sourceFormat: SourceFormat;
  tabText: string;
  flippedTabText: string;
  supplementalText: string;
  tempo: TempoInfo;
  timeSignatures?: TabTimeSignature[];
  tempoChanges?: TabTempoChange[];
  /** Left out when the bars are played once each, in order. */
  playOrder?: TabPlayOrder;
  repeatMarks?: TabRepeatMark[];
  tracks: TabTrack[];
  blocks: TabBlock[];
  chordDiagrams: ChordDiagram[];
  warnings: string[];
  importedAt: string;
}

export interface SavedLoop {
  id: string;
  name: string;
  startStepIndex: number;
  endStepIndex: number;
  createdAt: string;
}

export interface PracticeHistoryEntry {
  date: string;
  bpm: number;
  durationMs: number;
}

export interface PracticeStats {
  totalPracticeMs: number;
  bestBpm: number;
  sessionsCount: number;
  lastPracticedAt?: string;
  history: PracticeHistoryEntry[];
}

export interface LibraryItem {
  id: string;
  title: string;
  artist?: string;
  isFavorite: boolean;
  sourceFileName: string;
  sourceLocation?: string;
  sourceFormat: SourceFormat;
  originalTempo: number;
  lastUsedTempo: number;
  lastPlaybackPosition: number;
  lastViewMode: ViewMode;
  lastNeckOrientation: NeckOrientation;
  dateImported: string;
  dateLastOpened: string;
  savedLoops?: SavedLoop[];
  practiceStats?: PracticeStats;
  tab: ImportedTab;
}
