/**
 * Lines of marks that touch a tab block: those above it, nearest first, and those below it
 * when they do not lead straight into the next block.
 */
export function findMarkLines(
  lines: readonly string[],
  isTabLine: (lineIndex: number) => boolean,
  startLine: number,
  endLine: number,
): { above: string[]; below: string[] } {
  const isMarkArea = (index: number) => index >= 0 && index < lines.length
    && lines[index].trim() !== '' && !isTabLine(index);
  // The string left out of a seven-string block lies between the marks and the block.
  let aboveIndex = isTabLine(startLine - 1) ? startLine - 2 : startLine - 1;
  let belowIndex = isTabLine(endLine + 1) ? endLine + 2 : endLine + 1;

  const above: string[] = [];
  for (; isMarkArea(aboveIndex); aboveIndex -= 1) above.push(lines[aboveIndex]);
  const below: string[] = [];
  for (; isMarkArea(belowIndex); belowIndex += 1) below.push(lines[belowIndex]);
  return { above, below: isTabLine(belowIndex) ? [] : below };
}
