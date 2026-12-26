import { describe, expect, it } from 'vitest';
import {
  getTabBarNumbersByRow,
  getTabBlockNumberRows,
  getTabGuideCells,
  getTabGuideColumns,
} from './tabGuides';

describe('getTabGuideColumns', () => {
  it('finds shared barline columns across tab rows', () => {
    const text = ['e|--0--|--1--|', 'B|--1--|--3--|', 'G|-----|-----|'].join('\n');

    expect(getTabGuideColumns(text)).toEqual([1, 7, 13]);
  });

  it('ignores columns that only appear in one line of text', () => {
    const text = ['Title | not a tab', 'e|--0--|--1--|', 'B|--1--|--3--|'].join('\n');

    expect(getTabGuideColumns(text)).toEqual([1, 7, 13]);
  });
});

describe('getTabGuideCells', () => {
  it('creates row-specific guide cells for mixed-width string labels', () => {
    const text = ['C#|--------------------|', 'E|--------------------|'].join('\n');
    const cells = getTabGuideCells(text);

    expect(cells.has('0:2')).toBe(true);
    expect(cells.has('0:20')).toBe(true);
    expect(cells.has('1:1')).toBe(true);
    expect(cells.has('1:19')).toBe(true);
  });

  it('uses existing barlines when a tab has them', () => {
    const text = ['e|--0--|--1--|', 'B|--1--|--3--|'].join('\n');

    expect(Array.from(getTabGuideCells(text))).toContain('0:7');
    expect(Array.from(getTabGuideCells(text))).toContain('1:7');
  });

  it('does not add generated guides between real barlines', () => {
    expect(getTabGuideCells(`e|${'-'.repeat(30)}|${'-'.repeat(30)}|`)).toEqual(new Set(['0:1', '0:32', '0:63']));
  });

  it('moves generated fallback guides forward from common note columns', () => {
    const text = 'B|---1---3---5---7---|';

    expect(getTabGuideCells(text).has('0:17')).toBe(false);
    expect(getTabGuideCells(text).has('0:19')).toBe(true);
  });
});

describe('getTabBarNumbersByRow', () => {
  const block = (body: string) => ['e', 'B', 'G', 'D', 'A', 'E'].map((label) => `${label}|${body}`).join('\n');
  const numbers = (text: string) => [...getTabBarNumbersByRow(text)].map(([row, cells]) => [row, ...cells]);

  it('does not number outer tab boundaries or generated fallback guides', () => {
    expect(numbers(block('--0--|'))).toEqual([[0]]);
    expect(numbers(block('-'.repeat(48) + '|'))).toEqual([[0]]);
  });

  it('continues counting bars across blocks with different layouts', () => {
    const text = [block('--0--|--1--|'), block('-0-|-1-|-2-|'), block('--0--|--1--|')].join('\n\n');

    expect(numbers(text)).toEqual([
      [0, [7, 2]],
      [7, [5, 4], [9, 5]],
      [14, [7, 7]],
    ]);
  });

  it('counts a double barline once and ignores text after the last bar', () => {
    const text = [block('|-0-||-1-| x2'), block('-0-|-1-|')].join('\n\n');

    expect(numbers(text)).toEqual([
      [0, [7, 2]],
      [7, [5, 4]],
    ]);
  });
});

describe('getTabBlockNumberRows', () => {
  it('numbers each six-line tab block from its first row', () => {
    const block = ['e|--0--|', 'B|--1--|', 'G|-----|', 'D|-----|', 'A|-----|', 'E|-----|'].join('\n');
    const text = [block, '', block].join('\n');

    expect(Array.from(getTabBlockNumberRows(text).entries())).toEqual([
      [0, 1],
      [7, 2],
    ]);
  });

  it('does not number partial tab line groups', () => {
    const text = ['e|--0--|', 'B|--1--|', 'G|-----|'].join('\n');

    expect(getTabBlockNumberRows(text).size).toBe(0);
  });
});
