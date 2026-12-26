import { describe, expect, it } from 'vitest';
import {
  getTabBarNumberColumns,
  getTabBarNumberCells,
  getTabBlockNumberRows,
  getTabGuideCells,
  getTabGuideColumns,
  getTabVisualBarBoundaryColumns,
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

  it('moves generated fallback guides forward from common note columns', () => {
    const text = 'B|---1---3---5---7---|';

    expect(getTabGuideCells(text).has('0:17')).toBe(false);
    expect(getTabGuideCells(text).has('0:19')).toBe(true);
  });
});

describe('getTabBarNumberColumns', () => {
  it('does not number outer tab boundaries', () => {
    const text = ['e|--0--|', 'B|--1--|', 'G|-----|'].join('\n');

    expect(getTabBarNumberColumns(text)).toEqual([]);
  });

  it('numbers interior shared guide columns by measure start', () => {
    const text = ['e|--0--|--1--|', 'B|--1--|--3--|', 'G|-----|-----|'].join('\n');

    expect(getTabBarNumberColumns(text)).toEqual([
      { column: 7, number: 2 },
    ]);
  });

  it('does not number generated fallback guide columns', () => {
    const text = 'B|---1---3---5---7---|';

    expect(getTabBarNumberColumns(text)).toEqual([]);
  });
});

describe('getTabVisualBarBoundaryColumns', () => {
  it('uses explicit shared barlines when the tab contains them', () => {
    const text = ['e|--0--|--1--|', 'B|--1--|--3--|', 'G|-----|-----|'].join('\n');

    expect(getTabVisualBarBoundaryColumns(text)).toEqual([1, 7, 13]);
  });

  it('matches the rendered fallback guides for a long tab without interior barlines', () => {
    const body = '-'.repeat(48);
    const text = ['e', 'B', 'G', 'D', 'A', 'E']
      .map((label) => `${label}|${body}|`)
      .join('\n');

    expect(getTabVisualBarBoundaryColumns(text)).toEqual([1, 19, 35, 50]);
  });
});

describe('getTabBarNumberCells', () => {
  it('places bar numbers on the guide columns', () => {
    const cells = getTabBarNumberCells({
      visibleLength: 48,
      columnOffset: 0,
      barNumberColumns: [
        { column: 1, number: 0 },
        { column: 19, number: 1 },
        { column: 35, number: 2 },
      ],
    });

    expect(Array.from(cells.entries())).toEqual([
      [1, 0],
      [19, 1],
      [35, 2],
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
