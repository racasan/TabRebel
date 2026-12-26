export type StringNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type SourceFormat = 'ascii' | 'guitar-pro';

export type TempoSource = 'detected' | 'default' | 'imported' | 'manual';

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
  | 'natural-harmonic'
  | 'tapping';

export interface TabTechnique {
  type: TabTechniqueType;
  symbol: string;
  fromFret?: number;
  targetFret?: number;
}

export interface TempoInfo {
  bpm: number;
  source: TempoSource;
}

export interface TabTimeSignature {
  measure: number;
  numerator: number;
  denominator: number;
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
}

export interface TabTrack {
  id: string;
  name: string;
  tuning: string[];
  tuningMidi?: number[];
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
  originalText: string;
  flippedText: string;
  tabText: string;
  flippedTabText: string;
  supplementalText: string;
  tempo: TempoInfo;
  timeSignatures?: TabTimeSignature[];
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
  marqueeNoteIds?: string[];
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
