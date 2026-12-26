import type { TabNoteEvent, TabRepeatMark, ViewMode } from '../types/tab';
import {
  getTabBarNumbersByRow,
  getTabBlockNumberRows,
  getTabGuideCells,
} from '../utils/tabGuides';
import { getTabMarksByRow } from '../utils/tabMarks';
import { getDisplayNotesForTabView, getTabNoteCellKeys } from '../utils/tabHighlight';
import { getStickyStringLabelRows } from '../utils/tabStringLabels';

/** One note character, or a run of identical filler characters that render the same way. */
export interface TabRenderCell {
  readonly cellKey: string;
  readonly className: string;
  readonly playableNoteId?: string;
  readonly sourceColumnIndex: number;
  readonly tabNoteId?: string;
  readonly text: string;
}

export interface TabRenderLine {
  readonly barNumberCells: ReadonlyMap<number, number>;
  readonly blockNumber?: number;
  readonly cells: readonly TabRenderCell[];
  readonly key: string;
  readonly label: string;
  readonly lineIndex: number;
  /** Rows printed above the block, such as "P.M.----|". */
  readonly marks: readonly string[];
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
  notes,
  repeatMarks,
  text,
  viewMode,
}: {
  notes: TabNoteEvent[];
  repeatMarks?: readonly TabRepeatMark[];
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
  const barNumbersByRow = getTabBarNumbersByRow(text);
  const marksByRow = getTabMarksByRow(text, displayNotes, repeatMarks);
  const blockNumberRows = getTabBlockNumberRows(text);
  const stickyStringLabelRows = getStickyStringLabelRows(text);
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
    const barNumberCells = new Map(
      [...(barNumbersByRow.get(lineIndex) ?? [])]
        .map(([column, barNumber]): [number, number] => [column - columnOffset, barNumber]),
    );
    timelineColumnCount = Math.max(timelineColumnCount, visibleLine.length);

    const cells: TabRenderCell[] = [];
    let runStart = 0;
    while (runStart < visibleLine.length) {
      const char = visibleLine[runStart];
      const sourceColumnIndex = runStart + columnOffset;
      const cellKey = `${lineIndex}:${sourceColumnIndex}`;
      const isFiller = (column: number) => {
        const key = `${lineIndex}:${column + columnOffset}`;
        return visibleLine[column] === char && !tabNoteCells.has(key) && !guideCells.has(key);
      };

      // Filler is most of a tab, so giving each dash its own element makes long tabs slow.
      let runEnd = runStart + 1;
      if ((char === '-' || char === ' ') && isFiller(runStart)) {
        while (runEnd < visibleLine.length && isFiller(runEnd)) runEnd += 1;
      }

      cells.push({
        cellKey,
        className: [
          'tab-character',
          char === '-' && shouldShowStickyLabel ? 'tab-string-dash' : '',
          guideCells.has(cellKey) ? 'tab-guide-column' : '',
          runEnd - runStart > 1 ? 'tab-character-run' : '',
        ].filter(Boolean).join(' '),
        playableNoteId: playableNoteCells.get(cellKey)?.id,
        sourceColumnIndex,
        tabNoteId: tabNoteCells.get(cellKey)?.id,
        text: visibleLine.slice(runStart, runEnd),
      });
      runStart = runEnd;
    }

    return {
      barNumberCells,
      blockNumber,
      cells,
      key: `line-${lineIndex}`,
      label: row.label,
      lineIndex,
      marks: (marksByRow.get(lineIndex) ?? []).map((marks) => marks.slice(columnOffset)),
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
