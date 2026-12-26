const MIN_SHARED_BARLINES = 2;
const FALLBACK_GUIDE_INTERVAL = 16;
const FALLBACK_GUIDE_OFFSET = 2;
const TAB_BLOCK_LINE_COUNT = 6;
const TAB_LINE_PATTERN = /^\s*[A-Ga-g](?:#|b)?\s*\|/;

export function getTabGuideColumns(text: string): number[] {
  const lines = text.split('\n').filter((line) => line.includes('|'));
  const counts = new Map<number, number>();

  lines.forEach((line) => {
    Array.from(line).forEach((char, column) => {
      if (char !== '|') return;
      counts.set(column, (counts.get(column) ?? 0) + 1);
    });
  });

  return Array.from(counts.entries())
    .filter(([, count]) => count >= MIN_SHARED_BARLINES)
    .map(([column]) => column)
    .sort((a, b) => a - b);
}

export function getTabGuideCells(text: string): Set<string> {
  const cells = new Set<string>();
  const lines = text.split('\n');

  lines.forEach((line, lineIndex) => {
    const firstBar = line.indexOf('|');
    if (firstBar < 0) return;

    Array.from(line).forEach((char, column) => {
      if (char === '|') cells.add(`${lineIndex}:${column}`);
    });

    const lastBar = line.lastIndexOf('|');
    const bodyEnd = lastBar > firstBar ? lastBar : line.length;
    for (
      let column = firstBar + FALLBACK_GUIDE_INTERVAL + FALLBACK_GUIDE_OFFSET;
      column < bodyEnd;
      column += FALLBACK_GUIDE_INTERVAL
    ) {
      cells.add(`${lineIndex}:${column}`);
    }
  });

  return cells;
}

export function getTabVisualBarBoundaryColumns(text: string): number[] {
  const firstTabLine = text.split('\n').find((line) => TAB_LINE_PATTERN.test(line)) ?? '';
  const firstBar = firstTabLine.indexOf('|');
  const lastBar = firstTabLine.lastIndexOf('|');
  if (firstBar < 0 || lastBar <= firstBar) return [];

  const sharedInteriorBarlines = getTabGuideColumns(text)
    .filter((column) => column > firstBar && column < lastBar);
  if (sharedInteriorBarlines.length > 0) {
    return [firstBar, ...sharedInteriorBarlines, lastBar];
  }

  const boundaries = [firstBar];
  for (
    let column = firstBar + FALLBACK_GUIDE_INTERVAL + FALLBACK_GUIDE_OFFSET;
    column < lastBar;
    column += FALLBACK_GUIDE_INTERVAL
  ) {
    boundaries.push(column);
  }
  boundaries.push(lastBar);
  return boundaries;
}

export function getTabBarNumberColumns(text: string): Array<{ column: number; number: number }> {
  const firstTabLine = text.split('\n').find((line) => line.includes('|')) ?? '';
  const firstBar = firstTabLine.indexOf('|');
  const lastBar = firstTabLine.lastIndexOf('|');

  if (firstBar < 0 || lastBar <= firstBar) {
    return [];
  }

  return getTabGuideColumns(text)
    .filter((column) => column > firstBar && column < lastBar)
    .sort((a, b) => a - b)
    .map((column, index) => ({ column, number: index + 2 }));
}

export function getTabBarNumberCells({
  visibleLength,
  columnOffset,
  barNumberColumns,
  barNumberOffset = 0,
}: {
  visibleLength: number;
  columnOffset: number;
  barNumberColumns: Array<{ column: number; number: number }>;
  barNumberOffset?: number;
}): Map<number, number> {
  const cells = new Map<number, number>();

  barNumberColumns.forEach(({ column, number }) => {
    const visibleColumn = column - columnOffset;
    if (visibleColumn < 0 || visibleColumn >= visibleLength) return;
    cells.set(visibleColumn, number + barNumberOffset);
  });

  return cells;
}

export function getTabBlockNumberRows(text: string): Map<number, number> {
  const lines = text.split('\n');
  const rows = new Map<number, number>();
  let blockNumber = 1;

  for (let lineIndex = 0; lineIndex <= lines.length - TAB_BLOCK_LINE_COUNT; lineIndex += 1) {
    const blockLines = lines.slice(lineIndex, lineIndex + TAB_BLOCK_LINE_COUNT);
    if (!blockLines.every((line) => TAB_LINE_PATTERN.test(line))) continue;

    rows.set(lineIndex, blockNumber);
    blockNumber += 1;
    lineIndex += TAB_BLOCK_LINE_COUNT - 1;
  }

  return rows;
}
