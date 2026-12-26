const MIN_SHARED_BARLINES = 2;
const FALLBACK_GUIDE_INTERVAL = 16;
const FALLBACK_GUIDE_OFFSET = 2;
export const TAB_BLOCK_LINE_COUNT = 6;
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
    if (line.slice(firstBar + 1, bodyEnd).includes('|')) return;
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

export interface TabBar {
  number: number;
  /** First row of the bar's tab block. */
  row: number;
  /** Columns of the barlines around it. */
  startColumn: number;
  endColumn: number;
}

export function getTabBars(text: string): TabBar[] {
  const lines = text.split('\n');
  const bars: TabBar[] = [];

  getTabBlockNumberRows(text).forEach((_blockNumber, row) => {
    const line = lines[row];
    let startColumn = line.indexOf('|');
    while (startColumn >= 0) {
      const nextBar = line.indexOf('|', startColumn + 1);
      const segment = line.slice(startColumn + 1, nextBar < 0 ? undefined : nextBar);
      // Double barlines and text after the closing barline do not start a bar.
      const isBar = nextBar < 0 ? segment.includes('-') : segment.trim().length > 0;
      if (isBar) {
        bars.push({ number: bars.length + 1, row, startColumn, endColumn: nextBar < 0 ? line.length : nextBar });
      }
      startColumn = nextBar;
    }
  });

  return bars;
}

/** Bar numbers for each tab block, as block start row -> barline column -> bar number. */
export function getTabBarNumbersByRow(text: string): Map<number, Map<number, number>> {
  const lines = text.split('\n');
  const numbersByRow = new Map<number, Map<number, number>>();
  const bars = getTabBars(text);

  getTabBlockNumberRows(text).forEach((_blockNumber, row) => {
    const sharedColumns = new Set(getTabGuideColumns(lines.slice(row, row + TAB_BLOCK_LINE_COUNT).join('\n')));
    const line = lines[row];
    const firstBar = line.indexOf('|');
    const numberedBars = bars.filter(({ row: barRow, startColumn }) => (
      barRow === row
      && startColumn > firstBar
      && sharedColumns.has(startColumn)
      && line.slice(firstBar + 1, startColumn).replaceAll('|', '').trim()
    ));
    numbersByRow.set(row, new Map(numberedBars.map(({ startColumn, number }) => [startColumn, number])));
  });

  return numbersByRow;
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
