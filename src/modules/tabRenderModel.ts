import type { TabNoteEvent, ViewMode } from '../types/tab';
import {
  getTabBarNumberCells,
  getTabBarNumberColumns,
  getTabBlockNumberRows,
  getTabGuideCells,
} from '../utils/tabGuides';
import {
  getActiveTabCells,
  getDisplayNotesForTabView,
  getTabNoteCellKeys,
} from '../utils/tabHighlight';
import { getStickyStringLabelRows } from '../utils/tabStringLabels';

export interface TabRenderLoopSelection {
  key?: string;
  selectedNotes: TabNoteEvent[];
  startNotes: TabNoteEvent[];
  endNotes: TabNoteEvent[];
}

export interface TabRenderCell {
  readonly cellKey: string;
  readonly char: string;
  readonly className: string;
  readonly isLoopEnd: boolean;
  readonly isLoopSelected: boolean;
  readonly isLoopStart: boolean;
  readonly playableNoteId?: string;
  readonly sourceColumnIndex: number;
  readonly tabNoteId?: string;
}

export interface TabRenderLine {
  readonly barNumberCells: ReadonlyMap<number, number>;
  readonly blockNumber?: number;
  readonly cells: readonly TabRenderCell[];
  readonly key: string;
  readonly label: string;
  readonly lineIndex: number;
  readonly prefixLength: number;
  readonly shouldShowStickyLabel: boolean;
  readonly timelineColumnCount: number;
}

export interface TabRenderModel {
  readonly lines: readonly TabRenderLine[];
  readonly noteById: ReadonlyMap<string, TabNoteEvent>;
  readonly timelineColumnCount: number;
}

export function buildTabRenderModel({
  loopSelection,
  notes,
  text,
  viewMode,
}: {
  loopSelection?: TabRenderLoopSelection;
  notes: TabNoteEvent[];
  text: string;
  viewMode: ViewMode;
}): TabRenderModel {
  const displayNotes = getDisplayNotesForTabView(notes, viewMode);
  const noteById = new Map<string, TabNoteEvent>();
  const tabNoteCells = new Map<string, TabNoteEvent>();
  const playableNoteCells = new Map<string, TabNoteEvent>();

  displayNotes.forEach((note) => {
    noteById.set(note.id, note);
    getTabNoteCellKeys(note).forEach((cellKey) => {
      tabNoteCells.set(cellKey, note);
      if (note.fret >= 0 && !note.techniques?.some((technique) => technique.type === 'mute')) {
        playableNoteCells.set(cellKey, note);
      }
    });
  });

  const guideCells = getTabGuideCells(text);
  const barNumberColumns = getTabBarNumberColumns(text);
  const blockNumberRows = getTabBlockNumberRows(text);
  const stickyStringLabelRows = getStickyStringLabelRows(text);
  const loopSelectedCells = getActiveTabCells(
    getDisplayNotesForTabView(loopSelection?.selectedNotes ?? [], viewMode),
  );
  const loopStartCells = getActiveTabCells(
    getDisplayNotesForTabView(loopSelection?.startNotes ?? [], viewMode),
  );
  const loopEndCells = getActiveTabCells(
    getDisplayNotesForTabView(loopSelection?.endNotes ?? [], viewMode),
  );

  let timelineColumnCount = 1;
  const lines = text.split('\n').map((line, lineIndex): TabRenderLine => {
    const row = stickyStringLabelRows[lineIndex] ?? {
      body: line,
      label: '',
      prefixLength: 0,
    };
    const shouldShowStickyLabel = row.label.length > 0;
    const visibleLine = shouldShowStickyLabel ? row.body : line;
    const columnOffset = shouldShowStickyLabel ? row.prefixLength : 0;
    const blockNumber = blockNumberRows.get(lineIndex);
    const barNumberOffset = blockNumber ? (blockNumber - 1) * barNumberColumns.length : 0;
    const barNumberCells = getTabBarNumberCells({
      barNumberColumns,
      barNumberOffset,
      columnOffset,
      visibleLength: visibleLine.length,
    });
    timelineColumnCount = Math.max(timelineColumnCount, visibleLine.length);

    const cells = visibleLine.split('').map((char, visibleColumnIndex): TabRenderCell => {
      const sourceColumnIndex = visibleColumnIndex + columnOffset;
      const cellKey = `${lineIndex}:${sourceColumnIndex}`;
      const tabNote = tabNoteCells.get(cellKey);
      const playableNote = playableNoteCells.get(cellKey);
      const isLoopSelected = loopSelectedCells.has(cellKey);
      const isLoopStart = loopStartCells.has(cellKey);
      const isLoopEnd = loopEndCells.has(cellKey);
      const className = [
        'tab-character',
        char === '-' && shouldShowStickyLabel ? 'tab-string-dash' : '',
        guideCells.has(cellKey) ? 'tab-guide-column' : '',
        isLoopSelected ? 'loop-selected-note' : '',
        isLoopStart ? 'loop-start-note' : '',
        isLoopEnd ? 'loop-end-note' : '',
      ].filter(Boolean).join(' ');

      return {
        cellKey,
        char,
        className,
        isLoopEnd,
        isLoopSelected,
        isLoopStart,
        playableNoteId: playableNote?.id,
        sourceColumnIndex,
        tabNoteId: tabNote?.id,
      };
    });

    return {
      barNumberCells,
      blockNumber,
      cells,
      key: `line-${lineIndex}`,
      label: row.label,
      lineIndex,
      prefixLength: row.prefixLength,
      shouldShowStickyLabel,
      timelineColumnCount: Math.max(1, visibleLine.length),
    };
  });

  return {
    lines,
    noteById,
    timelineColumnCount,
  };
}
