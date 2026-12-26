import type { TabNoteEvent, TabRepeatMark, TabTechnique } from '../types/tab';
import { getTabBars, getTabBlockNumberRows, TAB_BLOCK_LINE_COUNT, type TabBar } from './tabGuides';

const PALM_MUTE_LABEL = 'P.M.';
/** For notes so close together that the usual label would reach the next open one. */
const SHORT_PALM_MUTE_LABEL = 'PM';
const START_LABEL = /^(?:Segno|Double Segno|Coda|Double Coda)$/;

/** Rows to print above each tab block for its repeats, tremolo bar, and palm muting, by the block's first row. */
export function getTabMarksByRow(
  text: string,
  notes: TabNoteEvent[],
  repeatMarks: readonly TabRepeatMark[] = [],
): Map<number, string[]> {
  const marksByRow = new Map<number, string[]>();
  const hasNoteMarks = notes.some((note) => findTechnique(note, 'palm-mute') || findTechnique(note, 'tremolo-bar'));
  if (!hasNoteMarks && repeatMarks.length === 0) return marksByRow;
  const markByBar = new Map(repeatMarks.map((mark) => [mark.bar, mark]));
  const bars = getTabBars(text);
  const markedBars = bars.flatMap((bar): MarkedBar[] => {
    const mark = markByBar.get(bar.number);
    return mark ? [{ ...bar, mark }] : [];
  });

  getTabBlockNumberRows(text).forEach((_blockNumber, row) => {
    // Muted notes make no pitch either way, so they do not end a palm mute mark.
    const beats = new Map<number, TabNoteEvent[]>();
    notes.forEach((note) => {
      if (note.fret < 0 || note.sourceLine < row || note.sourceLine >= row + TAB_BLOCK_LINE_COUNT) return;
      beats.set(note.sourceColumn, [...(beats.get(note.sourceColumn) ?? []), note]);
    });
    const sortedBeats = [...beats].sort(([first], [second]) => first - second);
    const blockBars = markedBars.filter((bar) => bar.row === row);
    const rows = [
      ...getLabelRows(blockBars, (bars.find((bar) => bar.row === row)?.startColumn ?? 0) + 1),
      getEndingRow(blockBars),
      getRepeatRow(blockBars),
      getTremoloBarRow(sortedBeats),
      getPalmMuteRow(sortedBeats),
    ].filter(Boolean);
    if (rows.length > 0) marksByRow.set(row, rows);
  });

  return marksByRow;
}

type TabBeat = [column: number, notes: TabNoteEvent[]];
type MarkedBar = TabBar & { mark: TabRepeatMark };

/** Adds text at a column, or one space after the text before it. */
function addAt(row: string, column: number, text: string): string {
  return (row && row.length >= column ? `${row} ` : row.padEnd(column)) + text;
}

function getEndingRow(bars: MarkedBar[]): string {
  return bars.reduce((row, { mark: { passes }, startColumn }) => (
    passes?.length ? addAt(row, startColumn + 1, `|${formatPasses(passes)}.`) : row
  ), '');
}

function formatPasses(passes: number[]): string {
  const isRange = passes.length > 2 && passes.every((pass, index) => pass === passes[0] + index);
  return isRange ? `${passes[0]}-${passes[passes.length - 1]}` : passes.join(',');
}

/** Segno and Coda stand at the start of their bar and the other marks at its end. */
function getLabelRows(markedBars: MarkedBar[], lineStart: number): string[] {
  const rows: string[] = [];
  markedBars.forEach(({ mark, startColumn, endColumn }) => mark.labels?.forEach((label) => {
    const column = START_LABEL.test(label)
      ? startColumn + 1
      : Math.max(lineStart, endColumn - label.length);
    const freeRow = rows.findIndex((row) => row.length < column);
    const rowIndex = freeRow < 0 ? rows.length : freeRow;
    rows[rowIndex] = (rows[rowIndex] ?? '').padEnd(column) + label;
  }));
  return rows;
}

function getRepeatRow(bars: MarkedBar[]): string {
  return bars.reduce((row, { mark, startColumn, endColumn }) => {
    const count = mark.count ? `x${mark.count}` : '';
    let nextRow = mark.isStart ? addAt(row, startColumn + 1, '|:') : row;
    if (mark.isEnd) nextRow = addAt(nextRow, endColumn - 1, `:| ${count}`.trimEnd());
    else if (count) nextRow = addAt(nextRow, endColumn - count.length, count);
    return nextRow;
  }, '');
}

function getTremoloBarRow(beats: TabBeat[]): string {
  return beats.reduce((row, [column, notes]) => {
    const mark = notes.map((note) => findTechnique(note, 'tremolo-bar')?.symbol).find(Boolean);
    return mark ? row.padEnd(column) + mark : row;
  }, '');
}

/** One mark covers neighboring palm-muted beats, such as "P.M.----|". */
function getPalmMuteRow(beats: TabBeat[]): string {
  let row = '';
  let start: number | null = null;
  let end = 0;
  const closeMark = (nextColumn = Infinity) => {
    if (start === null) return;
    const label = nextColumn < start + PALM_MUTE_LABEL.length ? SHORT_PALM_MUTE_LABEL : PALM_MUTE_LABEL;
    const mark = end - start < PALM_MUTE_LABEL.length ? label : `${label.padEnd(end - start, '-')}|`;
    row = row.padEnd(start) + mark;
    start = null;
  };
  beats.forEach(([column, notes]) => {
    if (!notes.some((note) => findTechnique(note, 'palm-mute'))) {
      closeMark(column);
      return;
    }
    start ??= column;
    end = column;
  });
  closeMark();
  return row;
}

function findTechnique(note: TabNoteEvent, type: TabTechnique['type']): TabTechnique | undefined {
  return note.techniques?.find((technique) => technique.type === type);
}
