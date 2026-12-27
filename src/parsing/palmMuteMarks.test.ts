import { describe, expect, it } from 'vitest';
import type { ImportedTab } from '../types/tab';
import { buildExportTabText } from '../utils/tabExport';
import { parseAsciiTab } from './asciiTab';

/** A block whose notes are all on the low E string. */
const block = (lowString: string) => [
  ...['e', 'B', 'G', 'D', 'A'].map((label) => `${label}|${'-'.repeat(lowString.length - 1)}|`),
  `E|${lowString}`,
];
const parse = (...lines: string[]) => parseAsciiTab(lines.join('\n'), 'song.txt');
/** Frets in playing order, with a P after the palm-muted ones. */
const getFrets = (tab: ImportedTab) => tab.tracks[0].notes
  .map(({ fret, techniques }) => `${fret}${techniques?.some(({ type }) => type === 'palm-mute') ? 'P' : ''}`)
  .join(' ');

describe('palm mute marks in ASCII tabs', () => {
  it.each([
    ['   P.M.----|', '-0---0---3---5---|', '0P 0P 3P 5'],
    ['   PM---|', '-0-0-0-3-5-|', '0P 0P 0P 3 5'],
    ['   pm----', '-0-0-0-3-5-|', '0P 0P 0P 3 5'],
    ['   P.M. - - -|', '-0-0-0-0-0-0-5-|', '0P 0P 0P 0P 0P 0P 5'],
    ['   P.M. . . . .', '-0-0-0-0-0-0-5-|', '0P 0P 0P 0P 0P 0P 5'],
    ['   PM      PM', '-0-0-0-3-0-3-|', '0P 0 0 3 0P 3'],
    ['   PM------|--|', '-0-0-0-0-|-0-0-5-|', '0P 0P 0P 0P 0P 0 5'],
    ['G5 PM---|  let ring--|', '-0-0-0-3-5-|', '0P 0P 0P 3 5'],
    ['    PM', '-10--12-|', '10P 12'],
    ['    PM', '-7----5-|', '7P 5'],
    ['   PM---|', '-0-x-0-3-|', '0P -1 0P 3'],
    ['   M', '-0-0-3-|', '0P 0 3'],
    ['   M M   M', '-0-0-3-0-|', '0P 0P 3 0P'],
    ['   M---|', '-0-0-0-3-5-|', '0P 0P 0P 3 5'],
    ['   M - - -', '-0-0-0-0-5-|', '0P 0P 0P 0P 5'],
    ['   PM--|   M', '-0-0-3-3-0-|', '0P 0P 3P 3 0P'],
    ['G5 M M', '-0-0-3-|', '0P 0P 3'],
    ['   M M     x2', '-0-0-3-|', '0P 0P 3'],
  ])('reads "%s" above "%s"', (marks, lowString, frets) => {
    expect(getFrets(parse(marks, ...block(lowString)))).toBe(frets);
  });

  it.each(['Recorded at 8 PM', '3 PM', '12 pm', 'P.M. = palm mute', 'PM: muted', 'Use P.M. on every riff', 'Tempo 120 BPM',
    '   P I M A', '   m i m i', '   I M I M', '   Am  M', '   M: muted', '   3 M', '   D D M U', '   M.M.', '   CM7'])(
    'does not take "%s" for a mark',
    (line) => {
      expect(getFrets(parse(line, ...block('-0-0-0-0-0-0-0-0-0-|')))).not.toContain('P');
    },
  );

  it('reads marks below a block, and gives marks between two blocks to the one they touch', () => {
    const [first, second] = [block('-0-0-0-3-|'), block('-5-5-5-3-|')];
    const marks = '   PM---|';
    expect(getFrets(parse(...first, marks))).toBe('0P 0P 0P 3');
    expect(getFrets(parse(...first, marks, '', ...second))).toBe('0P 0P 0P 3 5 5 5 3');
    expect(getFrets(parse(...first, '', marks, ...second))).toBe('0 0 0 3 5P 5P 5P 3');
    // Above is the usual place, so it wins when both blocks touch.
    expect(getFrets(parse(...first, marks, ...second))).toBe('0 0 0 3 5P 5P 5P 3');
    expect(getFrets(parse(marks, '', ...first))).toBe('0 0 0 3');
  });

  it('reads marks of a seven-string tab past the string that is left out', () => {
    expect(getFrets(parse(...block('-0-0-0-3-|'), 'B|-1-1-1-1-|', '   PM---|'))).toBe('0P 0P 0P 3');
  });

  it('does not use a mark as the title', () => {
    expect(parse('   P.M.---|', ...block('-0---3---|')).title).toBe('song');
  });

  it.each([
    ['   PM', '-0-3-0-3-|', '\n   PM\n'],
    ['   PM|', '-0-0-3-3-|', '\n   P.M.\n'],
    ['   PM---|', '-0-0-0-3-|', '\n   P.M.|\n'],
    ['   P.M.--|  PM', '-0---0--30-3-|', '\n   P.M.'],
  ])('exports "%s" so that it reads back the same', (marks, lowString, exported) => {
    const tab = parse(marks, ...block(lowString));
    expect(getFrets(tab)).toContain('P');
    expect(buildExportTabText(tab, 'normal')).toContain(exported);
    (['normal', 'tabrebel'] as const).forEach((view) => {
      expect(getFrets(parseAsciiTab(buildExportTabText(tab, view), 'song.txt'))).toBe(getFrets(tab));
    });
  });
});
