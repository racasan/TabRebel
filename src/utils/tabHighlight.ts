import type { TabNoteEvent } from '../types/tab';
import type { ViewMode } from '../types/tab';
import type { PlaybackLoopRange, PlaybackStep } from '../playback/playbackEngine';

const TAB_BLOCK_LINE_COUNT = 6;
const TAB_BLOCK_STRIDE = 7;
export const MAX_ONION_SKIN_DEPTH = 4;

export function getActiveTabCells(activeNotes: TabNoteEvent[]): Set<string> {
  const cells = new Set<string>();

  activeNotes.forEach((note) => {
    getTabNoteCellKeys(note).forEach((cell) => cells.add(cell));
  });

  return cells;
}

export interface OnionSkinNoteDepth {
  depth: number;
  notes: TabNoteEvent[];
}

export interface OnionSkinLookAheadInput {
  steps: PlaybackStep[];
  currentStepIndex: number;
  depth: number;
  range?: PlaybackLoopRange | null;
}

export function getUpcomingOnionSkinNotes({
  steps,
  currentStepIndex,
  depth,
  range,
}: OnionSkinLookAheadInput): OnionSkinNoteDepth[] {
  if (steps.length === 0) return [];

  const requestedDepth = Number.isFinite(depth) ? Math.trunc(depth) : 1;
  const clampedDepth = Math.min(MAX_ONION_SKIN_DEPTH, Math.max(1, requestedDepth));
  const rangeStart = range
    ? Math.min(steps.length - 1, Math.max(0, range.startStepIndex))
    : 0;
  const rangeEnd = range
    ? Math.min(steps.length - 1, Math.max(0, range.endStepIndex))
    : steps.length - 1;
  const firstUpcomingStep = Math.max(currentStepIndex + 1, rangeStart);

  if (rangeStart > rangeEnd || firstUpcomingStep > rangeEnd) return [];

  return steps
    .slice(firstUpcomingStep, Math.min(rangeEnd + 1, firstUpcomingStep + clampedDepth))
    .map((step, index) => ({ depth: index + 1, notes: step.notes }));
}

export function getOnionSkinTabCells(upcomingNotes: OnionSkinNoteDepth[]): Map<string, number> {
  const cells = new Map<string, number>();

  upcomingNotes.forEach(({ depth, notes }) => {
    notes.forEach((note) => {
      getTabNoteCellKeys(note).forEach((cell) => {
        const existingDepth = cells.get(cell);
        if (existingDepth === undefined || depth < existingDepth) {
          cells.set(cell, depth);
        }
      });
    });
  });

  return cells;
}

export function getDisplayNotesForTabView(activeNotes: TabNoteEvent[], viewMode: ViewMode): TabNoteEvent[] {
  if (viewMode === 'normal') return activeNotes;

  return activeNotes.map((note) => ({
    ...note,
    sourceLine: getTabRebelSourceLine(note.sourceLine),
  }));
}

export function getTabNoteCellKeys(note: TabNoteEvent): string[] {
  if (note.techniques?.some((technique) => technique.type === 'mute')) {
    return [`${note.sourceLine}:${note.sourceColumn}`];
  }

  if (note.fret === 0) {
    return [`${note.sourceLine}:${note.sourceColumn}`];
  }

  const fretText = String(note.fret);
  return Array.from({ length: fretText.length }, (_, offset) => `${note.sourceLine}:${note.sourceColumn + offset}`);
}

function getTabRebelSourceLine(sourceLine: number): number {
  const blockStart = Math.floor(sourceLine / TAB_BLOCK_STRIDE) * TAB_BLOCK_STRIDE;
  const lineOffset = sourceLine - blockStart;

  if (lineOffset < 0 || lineOffset >= TAB_BLOCK_LINE_COUNT) return sourceLine;
  return blockStart + (TAB_BLOCK_LINE_COUNT - 1 - lineOffset);
}
