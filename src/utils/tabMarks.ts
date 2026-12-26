import type { TabNoteEvent, TabTechnique } from '../types/tab';
import { getTabBlockNumberRows, TAB_BLOCK_LINE_COUNT } from './tabGuides';

const PALM_MUTE_LABEL = 'P.M.';

/** Rows to print above each tab block for its tremolo bar and palm muting, by the block's first row. */
export function getTabMarksByRow(text: string, notes: TabNoteEvent[]): Map<number, string[]> {
  const marksByRow = new Map<number, string[]>();
  if (!notes.some((note) => findTechnique(note, 'palm-mute') || findTechnique(note, 'tremolo-bar'))) return marksByRow;

  getTabBlockNumberRows(text).forEach((_blockNumber, row) => {
    // Muted notes make no pitch either way, so they do not end a palm mute mark.
    const beats = new Map<number, TabNoteEvent[]>();
    notes.forEach((note) => {
      if (note.fret < 0 || note.sourceLine < row || note.sourceLine >= row + TAB_BLOCK_LINE_COUNT) return;
      beats.set(note.sourceColumn, [...(beats.get(note.sourceColumn) ?? []), note]);
    });
    const sortedBeats = [...beats].sort(([first], [second]) => first - second);
    const rows = [getTremoloBarRow(sortedBeats), getPalmMuteRow(sortedBeats)].filter(Boolean);
    if (rows.length > 0) marksByRow.set(row, rows);
  });

  return marksByRow;
}

type TabBeat = [column: number, notes: TabNoteEvent[]];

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
  const closeMark = () => {
    if (start === null) return;
    const mark = end - start < PALM_MUTE_LABEL.length ? PALM_MUTE_LABEL : `${PALM_MUTE_LABEL.padEnd(end - start, '-')}|`;
    row = row.padEnd(start) + mark;
    start = null;
  };
  beats.forEach(([column, notes]) => {
    if (!notes.some((note) => findTechnique(note, 'palm-mute'))) {
      closeMark();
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
