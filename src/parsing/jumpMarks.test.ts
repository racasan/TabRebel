import { describe, expect, it } from 'vitest';
import { getPlayedBars, getRepeatMarks, NO_BAR_MARKS, type GpBarMarks } from '../importers/guitarPro/barOrder';
import type { ImportedTab } from '../types/tab';
import { buildExportTabText } from '../utils/tabExport';
import { parseAsciiTab } from './asciiTab';

const block = (dString: string, tail = '') => ['e', 'B', 'G', 'D', 'A', 'E'].map((label, line) => (
  `${label}|${line === 3 ? dString : dString.replace(line === 2 ? /\d/g : /[\d*]/g, '-')}${line === 0 ? tail : ''}`
));
const bars = (...frets: number[]) => frets.map((fret) => `--${fret}--|`).join('');
const parse = (...lines: string[]) => parseAsciiTab(lines.join('\n'), 'song.txt');
const getOrder = (tab: ImportedTab) => tab.playOrder?.measures.join(' ') ?? 'as written';
const getJumpWarnings = (tab: ImportedTab) => tab.warnings.filter((warning) => warning.includes('playback does not follow'));

describe('jumps in ASCII tabs', () => {
  it.each([
    ['D.C. behind the strings', block(bars(1, 2, 3), ' D.C.'), '1 2 3 1 2 3'],
    ['D.C. al Fine', ['         Fine', ...block(bars(1, 2, 3), '  D.C. al Fine')], '1 2 3 1 2'],
    ['a plain D.C. with a Fine', ['         Fine', ...block(bars(1, 2, 3), ' D.C.')], '1 2 3 1 2'],
    ['marks on lines of their own', [...block(bars(1, 2)), 'Fine', '', ...block(bars(3)), '', 'Da Capo al Fine'], '1 2 3 1 2'],
    ['D.C. al Coda', ['       To Coda', ...block(bars(1, 2, 3)), '', 'D.C. al Coda', '', 'Coda:', ...block(bars(4))], '1 2 3 1 2 4'],
    ['lower case and undotted', [...block(bars(1, 2), ' to coda'), '', ...block(bars(3), ' dc al coda'), '', '[Coda]', ...block(bars(4))], '1 2 3 1 2 4'],
    ['D.S.', ['        Segno', ...block(bars(1, 2, 3)), '               D.S.'], '1 2 3 2 3'],
    ['typed signs', ['        %', ...block(bars(1, 2, 3), ' D.S.')], '1 2 3 2 3'],
    ['printed signs', ['        §     ⊕', ...block(bars(1, 2, 3, 4), ' D.S. al ⊕'), '', '⊕', ...block(bars(5))], '1 2 3 4 2 3 5'],
    ['repeats once after the jump', ['  Fine', ...block(`:${bars(1).replace('|', ':|')}${bars(2)}`, ' D.C. al Fine')], '1 1 2 1'],
    ['the last ending after the jump', ['         |1.    |2.', ...block(':--1--|--2--:|--3--|--4--|', ' D.C.')], '1 2 1 3 4 1 3 4'],
    ['a heading with a count for the coda', [...block(bars(1), ' To Coda'), '', ...block(bars(2), ' D.C. al Coda'), '', 'Coda (x2)', ...block(bars(3))], '1 2 1 3 3'],
    ['D.S.S.', ['  Segno  Double Segno', ...block(bars(1, 2, 3), ' D.S.S.')], '1 2 3 2 3'],
    ['D.S.S. al Fine in words', ['        Segno Segno', '              Fine', ...block(bars(1, 2, 3, 4)), 'Dal Segno Segno al Fine'], '1 2 3 4 2 3'],
    ['doubled signs', ['  §     §§', ...block(bars(1, 2), ' ⊕⊕'), '', ...block(bars(3), ' D.S.S. al ⊕⊕'), '', '⊕⊕', ...block(bars(4))], '1 2 3 2 4'],
    ['a coda and a double coda', [
      ...block(bars(1), ' To Coda'), '', ...block(bars(2), ' To Double Coda'), '', ...block(bars(3), ' D.C. al Coda'), '',
      'Coda', ...block(bars(4), ' D.C. al Double Coda'), '', 'Double Coda', ...block(bars(5)),
    ], '1 2 3 1 4 1 2 5'],
    ['numbered codas', [
      ...block(bars(1), ' To Coda 1'), '', ...block(bars(2), ' to 2nd Coda'), '', ...block(bars(3), ' D.C. al Coda 1'), '',
      'Coda 1', ...block(bars(4), ' D.C. al Coda 2'), '', 'Coda 2', ...block(bars(5)),
    ], '1 2 3 1 4 1 2 5'],
  ])('follows %s', (_name, lines, order) => {
    const tab = parse(...lines);
    expect(getOrder(tab)).toBe(order);
    expect(getJumpWarnings(tab)).toEqual([]);
    (['normal', 'tabrebel'] as const).forEach((view) => {
      expect(getOrder(parseAsciiTab(buildExportTabText(tab, view), 'song.txt'))).toBe(order);
    });
  });

  it.each(['AC/DC', 'Washington D.C.', '  %   %', 'Fine by me', 'D.C. al Fine = back to the start, end at Fine'])(
    'does not take "%s" for a jump',
    (line) => {
      const tab = parse(line, ...block(bars(1, 2)));
      expect(getOrder(tab)).toBe('as written');
      expect(getJumpWarnings(tab)).toEqual([]);
    },
  );

  it.each(['D.C. al Fine', 'D.C. al Coda', 'D.C. al Double Coda', 'D.S.', 'D.S.S.'])('warns when the goal of %s is missing', (jump) => {
    const tab = parse(...block(bars(1, 2), ` ${jump}`));
    expect(getOrder(tab)).toBe('as written');
    expect(getJumpWarnings(tab)).toEqual([`Could not find where "${jump}" goes, so playback does not follow it.`]);
  });

  it('does not mix up single and double marks', () => {
    expect(getOrder(parse('        Segno', ...block(bars(1, 2, 3), ' D.S.S.')))).toBe('as written');
    expect(getOrder(parse('  Segno Double Segno', ...block(bars(1, 2, 3), ' D.S.')))).toBe('1 2 3 1 2 3');
    const coda = [...block(bars(1), ' To Coda'), '', ...block(bars(2), ' D.C. al Double Coda'), '', 'Coda', ...block(bars(3))];
    expect(getOrder(parse(...coda))).toBe('as written');
  });

  it('keeps "Fine" as a title only when it stands alone at the top', () => {
    expect(parse('Fine', '', ...block(bars(1))).title).toBe('Fine');
    expect(parse('  Fine', ...block(bars(1, 2), ' D.C. al Fine')).title).toBe('song');
  });

  it('prints jumps above the tab at the bars they belong to', () => {
    const tab = parse('        Segno  To Coda', ...block(bars(1, 2, 3, 4)), '                D.S. al Coda', '', 'Coda', ...block(bars(5)));
    expect(tab.repeatMarks).toEqual([
      { bar: 2, labels: ['Segno'] },
      { bar: 3, labels: ['To Coda'] },
      { bar: 4, labels: ['D.S. al Coda'] },
      { bar: 5, labels: ['Coda'] },
    ]);
  });

  it('plays exported Guitar Pro repeats, endings, and jumps the way alphaTab does', async () => {
    const [fine, segno, segnoSegno, coda, doubleCoda] = [0, 1, 2, 3, 4];
    const [dcAlFine, dsAlCoda, dssAlDoubleCoda, toCoda, toDoubleCoda] = [8, 10, 15, 17, 18];
    const song = (marks: Record<number, Partial<GpBarMarks>>, count: number) => (
      Array.from({ length: count }, (_, index): GpBarMarks => ({ ...NO_BAR_MARKS, ...marks[index + 1] }))
    );
    const start = { isRepeatStart: true };
    const songs = [
      song({ 1: { directions: new Set([fine]) }, 2: { ...start, repeatCount: 3 }, 4: { directions: new Set([dcAlFine]) } }, 5),
      song({ 2: { directions: new Set([segno, toCoda]) }, 4: { directions: new Set([dsAlCoda]) }, 5: { directions: new Set([coda]) } }, 6),
      song({
        2: { directions: new Set([segno, toCoda]) }, 3: { directions: new Set([segnoSegno]) }, 4: { directions: new Set([dsAlCoda]) },
        5: { directions: new Set([coda, toDoubleCoda]) }, 6: { directions: new Set([dssAlDoubleCoda]) }, 7: { directions: new Set([doubleCoda]) },
      }, 7),
      // The last ending of one repeat must not be tied to an ending of the next one.
      song({
        1: start, 2: { repeatCount: 2, alternateEndings: 1 }, 3: { alternateEndings: 2 },
        4: start, 5: { repeatCount: 3, alternateEndings: 3 }, 6: { alternateEndings: 4 }, 7: { directions: new Set([dcAlFine]) },
        // Fine in a bar that is only played in the first ending is never reached.
        8: { directions: new Set([fine]) },
      }, 8),
    ];
    for (const marks of songs) {
      const strings = block(marks.map((bar) => `${bar.isRepeatStart ? '*' : '-'}--5---${bar.repeatCount > 1 ? '*' : '-'}|`).join(''));
      const tab = { ...parse(...strings), repeatMarks: getRepeatMarks(marks) };
      const order = await getPlayedBars(marks);
      expect(order).not.toBeNull();
      (['normal', 'tabrebel'] as const).forEach((view) => {
        expect(parseAsciiTab(buildExportTabText(tab, view), 'song.txt').playOrder?.measures).toEqual(order);
      });
    }
  });
});
