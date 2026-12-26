import type { TabRepeatMark } from '../types/tab';
import { findMarkLines } from './markLines';
import { removePalmMuteMarks } from './palmMuteMarks';

/** One tab block, as the repeat reader needs it. */
export interface RepeatBlock {
  startLine: number;
  endLine: number;
  /** Number of its first bar in the whole tab, counted from 1. */
  firstBar: number;
  barCount: number;
  /** The six string lines after their opening barline, without text behind the last barline. */
  bodies: string[];
  /** The text behind the last barline of each line, such as "x2". */
  tails: string[];
  /** Column of the original line where the first body starts. */
  bodyColumn: number;
  getBar: (body: string, column: number) => number;
}

interface Mark {
  text: string;
  column: number;
}
interface CountMark extends Mark {
  count: number;
}
interface EndingMark {
  bar: number;
  passes: number[];
}

const MAX_COUNT = 32;
const MIDDLE_LINES = [2, 3];
// "x2", "3x", "4 times", "twice", or a bare "repeat".
const COUNT = /(?<![\w#])(?:(?:play|repeat)(?:ed)?:? +)?(?:x ?(\d{1,2})|(\d{1,2}) ?(?:x|times)|twice)(?!\w)|(?<!no |not |n't )\brepeat(?: once)?(?=\W*$)/gi;
const CHORD_NAME = /(?<![\w#])[A-G][#b]?(?:maj|min|sus|add|dim|aug|m|M|[#b]?\d|[+()/]|[A-G][#b]?)*(?![\w#])/g;
const SECTION_NAME = /\b(?:intro|verse|pre-?chorus|chorus|bridge|riff|solo|outro|interlude|breakdown|break|part|section|refrain|hook|lick|fill|pattern|figure|main|lead|rhythm|coda|ending)\b|^\s*\[[^\]]+\]/i;
const MAX_HEADING_LENGTH = 60;
// "|1.", "1.____", "[1", "1st ending", or "1,2.---". Beat counts such as "1 & 2 &" have none of these.
const ENDING = /(?:([|[]) ?)?(?<![\w.])([1-9](?: ?[,.&-] ?[1-9])*)(\.|\))?(?:(?:st|nd|rd|th)? ?(ending|time))?( ?[_\-–—]{2,})?(?!\w)/gi;

function readCounts(line: string): CountMark[] {
  return [...line.matchAll(COUNT)]
    .map((match) => ({ text: match[0], column: match.index, count: Number(match[1] ?? match[2] ?? 2) }))
    .filter(({ count }) => count >= 2 && count <= MAX_COUNT);
}

/** Whether a line has no other words or numbers than counts, chord names, and palm mute marks. */
function isPlainMarkLine(line: string): boolean {
  return !/[\p{L}\d]/u.test(removePalmMuteMarks(line).replace(COUNT, ' ').replace(CHORD_NAME, ' '));
}

function readCountLine(line: string): CountMark[] {
  return isPlainMarkLine(line) ? readCounts(line) : [];
}

/** Columns of "|:" and ":|" in a line of marks. */
function readSignLine(line: string): { starts: number[]; ends: number[] } {
  const find = (sign: RegExp) => (isPlainMarkLine(line) ? [...line.matchAll(sign)].map(({ index }) => index) : []);
  return { starts: find(/\|:/g), ends: find(/:\|/g) };
}

function readEndings(line: string): Array<Mark & { passes: number[] }> {
  return [...line.matchAll(ENDING)].flatMap((match) => {
    const [text, opener, numbers, dot, word, run] = match;
    if (!opener && !word && !(dot && run)) return [];
    const range = numbers.match(/^(\d) ?- ?(\d)$/);
    const passes = range
      ? Array.from({ length: Number(range[2]) - Number(range[1]) + 1 }, (_, index) => Number(range[1]) + index)
      : [...numbers.matchAll(/\d/g)].map(Number);
    return passes.length === 0 ? [] : [{ text, column: match.index + text.indexOf(numbers), passes }];
  });
}

/** Whether a line holds only repeat signs, counts, or endings, so it is not a title. */
export function isRepeatMarkLine(line: string): boolean {
  const signs = readSignLine(line);
  if (readCountLine(line).length + signs.starts.length + signs.ends.length > 0) return true;
  return readEndings(line).length > 0 && !/[\p{L}\d]/u.test(line.replace(ENDING, ' '));
}

function isHeading(line: string): boolean {
  return line.trim().length <= MAX_HEADING_LENGTH && SECTION_NAME.test(line);
}

/** Bars with a sign at their start or end, such as "|:" and ":|", or dots on the two middle strings. */
function findSigns(block: RepeatBlock): { starts: Set<number>; ends: Set<number> } {
  const find = (pattern: RegExp, offset: number) => {
    const linesByBar = new Map<string, number[]>();
    block.bodies.forEach((body, line) => {
      [...`|${body}`.matchAll(pattern)].forEach((match) => {
        const key = `${block.getBar(body, match.index + offset)}${match[1].toLowerCase()}`;
        linesByBar.set(key, [...(linesByBar.get(key) ?? []), line]);
      });
    });
    return new Set([...linesByBar]
      .filter(([key, signLines]) => {
        const symbol = key.at(-1);
        // A colon has no other meaning, but the other symbols also appear beside notes.
        if (symbol === ':') return true;
        if (symbol === '*') return signLines.length > 1;
        return signLines.join() === MIDDLE_LINES.join();
      })
      .map(([key]) => Number(key.slice(0, -1))));
  };
  return { starts: find(/\|(?=([:*.o]))/gi, 0), ends: find(/([:*.o])(?=\|)/gi, -1) };
}

/**
 * Returns bar numbers in the order they are played, or null when that is simply first to last.
 * Text it cannot place is returned in `unclear`.
 */
export function readRepeats(
  lines: readonly string[],
  isTabLine: (lineIndex: number) => boolean,
  blocks: readonly RepeatBlock[],
): { measures: number[] | null; marks: TabRepeatMark[]; unclear: string[] } {
  const starts = new Set<number>();
  /** Times to play the section that ends at a bar. Null when no count is written. */
  const ends = new Map<number, number | null>();
  const endings: EndingMark[] = [];
  const unclear: string[] = [];
  const getLastBar = (block: RepeatBlock) => block.firstBar + block.barCount - 1;
  const isIn = (block: RepeatBlock) => (bar: number) => bar >= block.firstBar && bar <= getLastBar(block);

  /** Bars whose sign or count is part of the strings, so it needs no mark above them. */
  const shownStarts = new Set<number>();
  const shownEnds = new Set<number>();
  const shownCounts = new Set<number>();
  blocks.forEach((block) => {
    const signs = findSigns(block);
    signs.starts.forEach((bar) => shownStarts.add(bar));
    signs.ends.forEach((bar) => shownEnds.add(bar));
    findMarkLines(lines, isTabLine, block.startLine, block.endLine).above.map(readSignLine).forEach((marks) => {
      const getBar = (column: number) => Math.min(getLastBar(block), block.getBar(block.bodies[0], column - block.bodyColumn));
      marks.starts.forEach((column) => signs.starts.add(getBar(column + 1)));
      marks.ends.forEach((column) => signs.ends.add(getBar(column)));
    });
    signs.starts.forEach((bar) => starts.add(bar));
    signs.ends.forEach((bar) => ends.set(bar, null));
  });

  const getBarAt = (block: RepeatBlock, column: number) => {
    const body = block.bodies[0];
    // A mark can start on the barline or a little before it.
    const barline = body.indexOf('|', Math.max(0, column - block.bodyColumn));
    const isAtBarline = barline >= 0 && barline - (column - block.bodyColumn) <= 1;
    const bar = block.getBar(body, isAtBarline ? barline + 1 : column - block.bodyColumn);
    return Math.min(getLastBar(block), bar);
  };

  blocks.forEach((block) => {
    const { above, below } = findMarkLines(lines, isTabLine, block.startLine, block.endLine);
    above.forEach((line) => readEndings(line).forEach(({ column, passes }) => {
      endings.push({ bar: getBarAt(block, column), passes });
    }));

    const lastBar = getLastBar(block);
    const tailCount = block.tails.flatMap(readCounts)[0];
    if (tailCount) {
      ends.set(lastBar, tailCount.count);
      shownEnds.add(lastBar);
      shownCounts.add(lastBar);
    }

    const counts = [...above, ...below].flatMap(readCountLine);
    const blockEnds = [...ends.keys()].filter(isIn(block));
    const lastEnd = Math.max(0, ...blockEnds);
    const openStart = [...starts].filter(isIn(block)).find((bar) => bar > lastEnd);
    // A section that runs on into a later block has its end sign there.
    const laterEnd = openStart === undefined
      ? undefined
      : [...ends.keys()].filter((bar) => bar > openStart).sort((a, b) => a - b)[0];
    if (counts.length > 1 && blockEnds.length === 0) {
      unclear.push(counts.map(({ text }) => text).join(' '));
      return;
    }
    counts.forEach(({ column, count }) => {
      const bar = getBarAt(block, column);
      const target = blockEnds.length > 0
        ? blockEnds.reduce((best, end) => (Math.abs(end - bar) < Math.abs(best - bar) ? end : best))
        : laterEnd ?? lastBar;
      if (!ends.get(target)) ends.set(target, count);
    });
  });

  const headingLines = lines.flatMap((line, index) => (!isTabLine(index) && isHeading(line) ? [index] : []));
  headingLines.forEach((lineIndex, index) => {
    const line = lines[lineIndex];
    const count = readCounts(line).at(-1);
    // The count must close the heading, as in "Verse (x2)".
    if (!count || /[\p{L}\d]/u.test(line.slice(count.column + count.text.length))) return;
    const nextHeading = headingLines[index + 1] ?? lines.length;
    const section = blocks.filter((block) => block.startLine > lineIndex && block.startLine < nextHeading);
    if (section.length === 0) return;
    const first = section[0];
    const last = section[section.length - 1];
    const isInSection = (bar: number) => bar >= first.firstBar && bar <= getLastBar(last);
    const sectionEnds = [...ends.keys()].filter(isInSection);
    // Other text inside the section leaves open which of its lines the count is for.
    const isOneSection = !/\b(?:above|previous)\b/i.test(line)
      && !lines.slice(lineIndex + 1, last.startLine).some((text, offset) => (
        !isTabLine(lineIndex + 1 + offset) && /\p{L}{3}/u.test(removePalmMuteMarks(text).replace(CHORD_NAME, ' '))
      ));
    if (sectionEnds.length === 1 && !ends.get(sectionEnds[0])) {
      ends.set(sectionEnds[0], count.count);
    } else if (sectionEnds.length === 0 && isOneSection) {
      if (![...starts].some(isInSection)) starts.add(first.firstBar);
      ends.set(getLastBar(last), count.count);
    } else if (!sectionEnds.some((bar) => ends.get(bar) === count.count)) {
      unclear.push(line.trim());
    }
  });

  const barTotal = blocks.reduce((total, block) => total + block.barCount, 0);
  if (ends.size === 0) return { measures: null, marks: [], unclear };
  const { measures, sections } = getPlayedBars(barTotal, blocks, starts, ends, endings);

  const marks = new Map<number, TabRepeatMark>();
  const addMark = (bar: number, mark: Omit<TabRepeatMark, 'bar'>) => marks.set(bar, { bar, ...marks.get(bar), ...mark });
  sections.forEach(({ start, lineStart, end, group }) => {
    const needsStart = starts.has(start) && !shownStarts.has(start) && start !== lineStart;
    if (needsStart) addMark(start, { isStart: true });
    group.forEach(({ bar, passes }) => addMark(bar, { passes }));

    const block = blocks.find((candidate) => isIn(candidate)(end));
    const isOnlyEndOfLine = block && end === getLastBar(block) && [...ends.keys()].filter(isIn(block)).length === 1;
    // A count alone already says that the line above which it stands is repeated.
    if (!shownEnds.has(end) && (needsStart || !isOnlyEndOfLine)) addMark(end, { isEnd: true });
    const count = ends.get(end) ?? (shownEnds.has(end) ? null : 2);
    if (count && !shownCounts.has(end)) addMark(end, { count });
  });
  return { measures, marks: [...marks.values()].sort((a, b) => a.bar - b.bar), unclear };
}

interface RepeatSection {
  start: number;
  /** Where the repeat would start without a start sign. */
  lineStart: number;
  end: number;
  group: EndingMark[];
}

function getPlayedBars(
  barTotal: number,
  blocks: readonly RepeatBlock[],
  starts: ReadonlySet<number>,
  ends: ReadonlyMap<number, number | null>,
  endings: readonly EndingMark[],
): { measures: number[]; sections: RepeatSection[] } {
  const measures: number[] = [];
  const sections: RepeatSection[] = [];
  let openStart: number | null = null;
  let sectionStart = 1;

  const playThrough = (last: number, shouldPlay: (bar: number) => boolean = () => true) => {
    for (let bar = sectionStart; bar <= last; bar += 1) if (shouldPlay(bar)) measures.push(bar);
  };
  const beginAt = (bar: number) => {
    playThrough(bar - 1);
    sectionStart = bar;
  };

  for (let bar = 1; bar <= barTotal; bar += 1) {
    if (starts.has(bar)) openStart = bar;
    if (!ends.has(bar)) continue;

    // Without a start sign, the repeat goes back to the start of its line of tab.
    const lineStart = Math.max(1, ...blocks.map(({ firstBar }) => firstBar).filter((firstBar) => firstBar <= bar));
    const defaultStart = Math.max(sectionStart, lineStart);
    beginAt(Math.max(sectionStart, openStart ?? lineStart));
    openStart = null;

    const group = findEndingGroup(endings, ends, sectionStart, bar);
    sections.push({ start: sectionStart, lineStart: defaultStart, end: bar, group });
    const lastPass = Math.max(2, ends.get(bar) ?? 0, ...group.flatMap(({ passes }) => passes));
    const last = group.at(-1)?.bar ?? bar;
    // The last ending closes the repeat, and the first one takes the passes nobody claims.
    const claimed = new Set(group.slice(1, -1).flatMap(({ passes }) => passes));
    const getEndingIndex = (pass: number) => {
      if (pass === lastPass) return group.length - 1;
      return claimed.has(pass) ? group.findIndex(({ passes }) => passes.includes(pass)) : 0;
    };
    for (let pass = 1; pass <= lastPass; pass += 1) {
      const ending = getEndingIndex(pass);
      playThrough(last, (played) => {
        const barEnding = group.filter((mark) => mark.bar <= played).length - 1;
        return barEnding < 0 || barEnding === ending;
      });
    }
    sectionStart = last + 1;
    bar = last;
  }
  playThrough(barTotal);
  return { measures, sections };
}

/** The endings of one repeat: "1." before its end sign, then each next one right after an end sign. */
function findEndingGroup(
  endings: readonly EndingMark[],
  ends: ReadonlyMap<number, number | null>,
  start: number,
  firstEnd: number,
): EndingMark[] {
  const first = endings.find(({ bar, passes }) => passes[0] === 1 && bar >= start && bar <= firstEnd);
  if (!first) return [];
  const group = [first];
  let end: number | undefined = firstEnd;
  while (end !== undefined) {
    const nextBar: number = end + 1;
    const usedPasses = new Set(group.flatMap(({ passes }) => passes));
    const next = endings.find(({ bar, passes }) => (
      Math.abs(bar - nextBar) <= 1 && !passes.some((pass) => usedPasses.has(pass))
    ));
    if (!next) break;
    group.push({ bar: nextBar, passes: next.passes });
    end = [...ends.keys()].filter((bar) => bar >= nextBar).sort((a, b) => a - b)[0];
  }
  return group.length > 1 ? group : [];
}
