import type { TabNoteEvent } from '../types/tab';

/** First and last column a mark covers. */
type ColumnSpan = [first: number, last: number];

// "P.M." or "PM", then dashes, dots, or underscores that may have gaps and may cross a barline.
// A time such as "8 PM" is not a mark, but a chord name such as G5 may come before one.
const PALM_MUTE_MARK = /(?<![A-Za-z]|(?:^|[^A-Za-z#])\d{1,2} ?)P\.? ?M(?![A-Za-z])\.?(?: {0,3}(?:[-–—_.~=]|\|(?=[-–—_])))*(?: ?\|)?/gi;
const OTHER_MARKS = /let ring|\bbar\b/gi;
const WORD = /\p{L}{3,}/u;

function readPalmMuteSpans(line: string): ColumnSpan[] {
  const spans = [...line.matchAll(PALM_MUTE_MARK)]
    .map((match): ColumnSpan => [match.index, match.index + match[0].length - 1]);
  // Prose and legends that mention P.M. have other words in them.
  const rest = line.replace(PALM_MUTE_MARK, ' ').replace(OTHER_MARKS, ' ');
  return WORD.test(rest) || /[=:]/.test(rest) ? [] : spans;
}

export function isPalmMuteLine(line: string): boolean {
  return readPalmMuteSpans(line).length > 0;
}

/**
 * Finds the palm mute marks of each tab block. They are in the lines that touch the block: above
 * it, or below it when those lines do not lead straight into the next block.
 */
export function findPalmMuteSpans(
  lines: readonly string[],
  isTabLine: (lineIndex: number) => boolean,
  startLine: number,
  endLine: number,
): ColumnSpan[] {
  const isMarkArea = (index: number) => index >= 0 && index < lines.length
    && lines[index].trim() !== '' && !isTabLine(index);
  // The string left out of a seven-string block lies between the marks and the block.
  let above = isTabLine(startLine - 1) ? startLine - 2 : startLine - 1;
  let below = isTabLine(endLine + 1) ? endLine + 2 : endLine + 1;

  const spans: ColumnSpan[] = [];
  for (; isMarkArea(above); above -= 1) spans.push(...readPalmMuteSpans(lines[above]));
  const spansBelow: ColumnSpan[] = [];
  for (; isMarkArea(below); below += 1) spansBelow.push(...readPalmMuteSpans(lines[below]));
  return isTabLine(below) ? spans : [...spans, ...spansBelow];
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
