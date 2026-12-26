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

/** Bar numbers for each tab block, as block start row -> barline column -> bar number. */
export function getTabBarNumbersByRow(text: string): Map<number, Map<number, number>> {
  const lines = text.split('\n');
  const numbersByRow = new Map<number, Map<number, number>>();
  let barNumber = 0;

  getTabBlockNumberRows(text).forEach((_blockNumber, row) => {
    const sharedColumns = new Set(getTabGuideColumns(lines.slice(row, row + TAB_BLOCK_LINE_COUNT).join('\n')));
    const line = lines[row];
    const firstBar = line.indexOf('|');
    const numbers = new Map<number, number>();
    let barStart = firstBar;

    while (barStart >= 0) {
      const nextBar = line.indexOf('|', barStart + 1);
      const segment = line.slice(barStart + 1, nextBar < 0 ? undefined : nextBar);
      // Double barlines and text after the closing barline do not start a bar.
      const isBar = nextBar < 0 ? segment.includes('-') : segment.trim().length > 0;
      if (isBar) {
        barNumber += 1;
        if (barStart > firstBar && sharedColumns.has(barStart) && line.slice(firstBar + 1, barStart).replaceAll('|', '').trim()) {
          numbers.set(barStart, barNumber);
        }
      }
      barStart = nextBar;
    }

    numbersByRow.set(row, numbers);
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
