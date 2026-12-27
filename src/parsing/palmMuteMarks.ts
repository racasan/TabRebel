import type { TabNoteEvent } from '../types/tab';
import { findMarkLines } from './markLines';

/** First and last column a mark covers. */
type ColumnSpan = [first: number, last: number];

// "P.M." or "PM", then dashes, dots, or underscores that may have gaps and may cross a barline.
// A time such as "8 PM" is not a mark, but a chord name such as G5 may come before one.
const PALM_MUTE_MARK = /(?<![A-Za-z]|(?:^|[^A-Za-z#])\d{1,2} ?)P\.? ?M(?![A-Za-z])\.?(?: {0,3}(?:[-–—_.~=]|\|(?=[-–—_])))*(?: ?\|)?/gi;
// A single "M" above a note, also with dashes. It only counts on a line without other words.
const SHORT_MARK = /(?<![\p{L}\d.])M(?![\p{L}\d.])(?: {0,3}(?:[-–—_~]|\|(?=[-–—_])))*(?: ?\|)?/gu;
// Power chords such as "G5" and counts such as "x2" may share the line with single letters.
const SHORT_MARK_NEIGHBORS = /(?<![\p{L}\d])(?:[A-G][#b]?5|x ?\d{1,2})(?![\p{L}\d])/gu;
const OTHER_MARKS = /let ring|\bbar\b/gi;
const WORD = /\p{L}{3,}/u;

function readPalmMuteSpans(line: string): ColumnSpan[] {
  const spans = [
    ...line.matchAll(PALM_MUTE_MARK),
    ...(hasShortMarks(line) ? blankPalmMutes(line).matchAll(SHORT_MARK) : []),
  ].map((match): ColumnSpan => [match.index, match.index + match[0].length - 1]);
  // Prose and legends that mention P.M. have other words in them.
  const rest = removePalmMuteMarks(line);
  return WORD.test(rest) || /[=:]/.test(rest) ? [] : spans;
}

/** Keeps the columns of the rest of the line. */
function blankPalmMutes(line: string): string {
  return line.replace(PALM_MUTE_MARK, (mark) => ' '.repeat(mark.length));
}

/** Letters for the picking hand, such as "P I M A", are not palm mutes. */
function hasShortMarks(line: string): boolean {
  const rest = blankPalmMutes(line).replace(OTHER_MARKS, ' ').replace(SHORT_MARK_NEIGHBORS, ' ');
  return !/[\p{L}\d]/u.test(rest.replace(SHORT_MARK, ' '));
}

export function isPalmMuteLine(line: string): boolean {
  return readPalmMuteSpans(line).length > 0;
}

export function removePalmMuteMarks(line: string): string {
  const rest = hasShortMarks(line) ? blankPalmMutes(line).replace(SHORT_MARK, ' ') : line;
  return rest.replace(PALM_MUTE_MARK, ' ').replace(OTHER_MARKS, ' ');
}

/** Finds the palm mute marks of a tab block in the lines that touch it. */
export function findPalmMuteSpans(
  lines: readonly string[],
  isTabLine: (lineIndex: number) => boolean,
  startLine: number,
  endLine: number,
): ColumnSpan[] {
  const { above, below } = findMarkLines(lines, isTabLine, startLine, endLine);
  return [...above, ...below].flatMap(readPalmMuteSpans);
}

/** Marks the notes under each span. A span that just misses takes the notes right next to it. */
export function addPalmMutes(notes: TabNoteEvent[], spans: readonly ColumnSpan[]): void {
  const playable = notes.filter((note) => note.fret >= 0);
  const findNotes = (first: number, last: number) => playable.filter((note) => (
    note.sourceColumn <= last && note.sourceColumn + String(note.fret).length > first
  ));
  const muted = new Set(spans.flatMap(([first, last]) => {
    const covered = findNotes(first, last);
    return covered.length > 0 ? covered : findNotes(first - 1, last + 1);
  }));
  muted.forEach((note) => {
    note.techniques = [...(note.techniques ?? []), { type: 'palm-mute', symbol: 'P.M.' }];
  });
}
