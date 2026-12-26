import { describe, expect, it } from 'vitest';
import type { ImportedTab } from '../types/tab';
import { buildExportTabText } from '../utils/tabExport';
import { parseAsciiTab } from './asciiTab';

/** A block whose notes are on the D string, where dots stand on the G and D strings. */
const block = (dString: string, tail = '') => ['e', 'B', 'G', 'D', 'A', 'E'].map((label, line) => {
  const body = line === 3 ? dString : dString.replace(line === 2 ? /\d/g : /[\d*o.]/g, '-');
  return `${label}|${body}${line === 0 ? tail : ''}`;
});
const parse = (...lines: string[]) => parseAsciiTab(lines.join('\n'), 'song.txt');
const getOrder = (tab: ImportedTab) => tab.playOrder?.measures.join(' ') ?? 'as written';
const getRepeatWarnings = (tab: ImportedTab) => tab.warnings.filter((warning) => warning.includes('repeats'));

describe('repeats in ASCII tabs', () => {
  it.each([
    ['--1--|:--2--:|--3--|', '1 2 2 3'],
    ['|:--1--|--2--:||--3--|', '1 2 1 2 3'],
    ['*--1--*|--2--|', '1 1 2'],
    ['|o--1--o||--2--|', '1 1 2'],
    ['.--1--.|--2--|', '1 1 2'],
    [':--1--:|:--2--:|--3--|', '1 1 2 2 3'],
    ['--1--|--2--:|--3--:|', '1 2 1 2 3 3'],
    [':--1--|--2--|', 'as written'],
    ['--1--|--2--|', 'as written'],
  ])('follows the signs in %s', (body, order) => {
    expect(getOrder(parse(...block(body)))).toBe(order);
  });

  it('does not take a symbol beside a single note for a sign', () => {
    const lines = block('--1--|--2--|');
    lines[3] = 'D|--1-*|--2-o|';
    expect(getOrder(parse(...lines))).toBe('as written');
  });

  it.each([
    [' x3', '1 2 1 2 1 2'],
    ['  (2x)', '1 2 1 2'],
    [' repeat 3 times', '1 2 1 2 1 2'],
    [' (repeat)', '1 2 1 2'],
    [' play twice', '1 2 1 2'],
    [' repeat from the start', 'as written'],
    [" (don't repeat)", 'as written'],
    [' x1', 'as written'],
  ])('reads "%s" behind a line of tab', (tail, order) => {
    const tab = parse(...block('--1--|--2--|', tail));
    expect(tab.tracks[0].notes.map(({ fret }) => fret)).toEqual([1, 2]);
    expect(getOrder(tab)).toBe(order);
  });

  it.each([
    ['         x3', ':--1--:|--2--|', '1 1 1 2'],
    ['       x2      x4', ':--1--:|:--2--:|', '1 1 2 2 2 2'],
    ['  E5    G5   x2', '--1--|--2--|', '1 2 1 2'],
    ['  P.M.--|  (play 3x)', '--1--|--2--|', '1 2 1 2 1 2'],
    ['  1 & 2 & 3 & 4 &', '--1--|--2--:|--3--|', '1 2 1 2 3'],
    ['x 3 2 0 1 0', '--1--|--2--|', 'as written'],
    ['Oh baby x2', '--1--|--2--|', 'as written'],
  ])('reads "%s" above %s', (marks, body, order) => {
    expect(getOrder(parse(marks, ...block(body)))).toBe(order);
  });

  it('reads a count below a block and carries a repeat across blocks', () => {
    expect(getOrder(parse(...block('--1--|--2--|'), '   Play 3x'))).toBe('1 2 1 2 1 2');
    expect(getOrder(parse('  x3', ...block(':--1--|'), '', ...block('--2--:|--3--|')))).toBe('1 2 1 2 1 2 3');
    // Without a start sign, only the line with the end sign is played again.
    expect(getOrder(parse(...block('--1--|--2--|'), '', ...block('--3--:|')))).toBe('1 2 3 3');
  });

  it.each([
    ['        |1.    |2.', ':--1--|--2--:|--3--|--4--|', '1 2 1 3 4'],
    ['         1.____ 2.____', ':--1--|--2--:|--3--|--4--|', '1 2 1 3 4'],
    ['         1st time  2nd time', ':--1--|--2--:|--3--|--4--|', '1 2 1 3 4'],
    ['         |1-3.   |4.', ':--1--|--2--:|--3--|', '1 2 1 2 1 2 1 3'],
    ['         |1,3.   |2.    |4.', ':--1--|--2--:|--3--:|--4--|', '1 2 1 3 1 2 1 4'],
    ['         |1.   |2.    |3.', ':--1--|--2--:|--3--:|--4--|--5--|', '1 2 1 3 1 4 5'],
    ['         |1.', ':--1--|--2--:|--3--|', '1 2 1 2 3'],
  ])('follows the endings "%s"', (marks, body, order) => {
    expect(getOrder(parse(marks, ...block(body)))).toBe(order);
  });

  it('follows endings with a count, and endings that continue in the next block', () => {
    expect(getOrder(parse('         |1.   |2.', ...block(':--1--|--2--:|--3--|'), '   x4'))).toBe('1 2 1 2 1 2 1 3');
    expect(getOrder(parse('         1st ending', ...block(':--1--|--2--:|'), '', '  2nd ending', ...block('--3--|--4--|'))))
      .toBe('1 2 1 3 4');
  });

  it('repeats a whole section when its heading has a count', () => {
    expect(getOrder(parse('Verse (x2)', ...block('--1--|'), '', ...block('--2--|'), '', 'Chorus', ...block('--3--|'))))
      .toBe('1 2 1 2 3');
    expect(getOrder(parse('[Intro] x4', '', ...block('--1--|'), '', '[Verse]', ...block('--2--|')))).toBe('1 1 1 1 2');
    expect(getOrder(parse('Riff 1 x3', ...block(':--1--:|--2--|')))).toBe('1 1 1 2');
    expect(getOrder(parse('Riff x2', ...block('--1--|', ' x2')))).toBe('1 1');
  });

  it('warns instead of guessing when a count could mean several things', () => {
    const section = parse('Verse (x2)', ...block('--1--|'), 'then this one', ...block('--2--|'));
    expect(getOrder(section)).toBe('as written');
    expect(getRepeatWarnings(section)).toEqual(['Could not tell what "Verse (x2)" repeats, so that part plays as written.']);
    expect(getRepeatWarnings(parse('  x2     x4', ...block('--1--|--2--|')))).toHaveLength(1);
    expect(getRepeatWarnings(parse('Riff x2', ...block('--1--|', ' x2')))).toEqual([]);
  });

  it('does not use a repeat mark as the title', () => {
    expect(parse('   x2', ...block('--1--|')).title).toBe('song');
    expect(parse('   1.____  2.____', ...block('--1--:|--2--|')).title).toBe('song');
  });

  it('reads signs above the strings', () => {
    expect(getOrder(parse('       |:   :| x3', ...block('--1--|--2--|--3--|')))).toBe('1 2 2 2 3');
    expect(parse('  |:', ...block('--1--|'), '', '     :|', ...block('--2--|')).title).toBe('song');
  });

  it.each([
    ['a count', ['  x3', ...block(':--1--:|--2--|')], ['       x3']],
    ['a count below', [...block('--1--|--2--|'), '  Play 4x'], ['           x4']],
    ['endings', ['         1st time  2nd time', ...block(':--1--|--2--:|--3--|')], ['         |1.    |2.']],
    ['shared endings', ['         |1-3.   |4.', ...block(':--1--|--2--:|--3--|')], ['         |1-3.  |4.']],
    ['a section over two blocks', ['Song', 'Verse (x2)', ...block('--1--|'), '', ...block('--2--|')], ['  |:', '      :| x2']],
    ['signs and counts that are in the strings', block('--1--|:--2--:|--3--|', ' x3'), []],
  ])('prints %s above the tab, and reads the export back the same', (_name, lines, marks) => {
    const tab = parse(...lines);
    (['normal', 'tabrebel'] as const).forEach((view) => {
      const text = buildExportTabText(tab, view);
      expect(text.split('\n').filter((line) => /^ +\S/.test(line))).toEqual(marks);
      const again = parseAsciiTab(text, 'song.txt');
      expect(getOrder(again)).toBe(getOrder(tab));
      expect(again.repeatMarks).toEqual(tab.repeatMarks);
      expect(getRepeatWarnings(again)).toEqual([]);
    });
  });
});
