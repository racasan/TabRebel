import type { ChordDiagram, ImportedTab, StringNumber, TabBlock, TabNoteEvent, TabTechnique, TempoInfo } from '../types/tab';
import { addPalmMutes, findPalmMuteSpans, isPalmMuteLine } from './palmMuteMarks';
import { isJumpTargetLine, isRepeatMarkLine, readRepeats, type RepeatBlock } from './repeatMarks';

const ASCII_EXTENSIONS = new Set(['txt', 'tab', 'text']);
const DEFAULT_TEMPO = 120;
const STEP_MS = 650;
const PLAIN_TAB_BODY = /^[-\d|~bhp\/\\sxX().<>\sT]+$/;
const TAB_LIKE_LINE = /^\s*[A-Ga-g](?:#|b)?\s*\|.*--/;
const MIN_SKIPPED_SECTION_LINES = 4;

interface ParsedTabLine {
  label: string;
  body: string;
  prefix: string;
}

export function isSupportedAsciiFile(fileName: string): boolean {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return ASCII_EXTENSIONS.has(extension);
}

export function parseAsciiTab(text: string, fileName = 'Untitled tab'): ImportedTab {
  const normalizedText = normalizeLineEndings(text);
  const lines = normalizedText.split('\n');
  const tempo = detectTempo(normalizedText);
  const parsedBlocks = findParsedTabBlocks(lines);
  const blocks = parsedBlocks.map((entry) => entry.block);
  const warnings: string[] = [];

  if (blocks.length === 0) {
    warnings.push('No valid six-string tab block was found.');
  }

  const skippedSectionCount = countSkippedTabSections(lines, blocks);
  if (skippedSectionCount > 0) {
    warnings.push(
      `Skipped ${skippedSectionCount} tab section${skippedSectionCount === 1 ? '' : 's'} without six readable string lines.`,
    );
  }

  if (parsedBlocks.some((entry) => entry.hasOmittedLowString)) {
    warnings.push('Seven-string tabs are not supported. The lowest string was left out.');
  }

  if (tempo.source === 'default') {
    warnings.push('No tempo marking was found. Playback uses a default 120 BPM estimate.');
  }

  const isTabLine = (lineIndex: number) => Boolean(parseTabLine(lines[lineIndex] ?? ''));
  const repeatBlocks: RepeatBlock[] = [];
  let measureOffset = 0;
  let startMsOffset = 0;
  const notes = parsedBlocks.flatMap(({ block, parsedLines }, index) => {
    const blockNotes = extractNotesFromBlock(
      block,
      parsedLines,
      getTabDisplayStartLine(index),
      getQuarterNoteDurationMs(tempo.bpm),
      measureOffset,
      startMsOffset,
    );
    addPalmMutes(blockNotes, findPalmMuteSpans(lines, isTabLine, block.startLine, block.endLine));
    repeatBlocks.push(getRepeatBlock(block, parsedLines, measureOffset));
    measureOffset += getBlockMeasureCount(parsedLines);
    startMsOffset += getBlockDurationMs(parsedLines);
    return blockNotes;
  });
  const repeats = readRepeats(lines, isTabLine, repeatBlocks);
  repeats.unclear.forEach((mark) => {
    warnings.push(`Could not tell what "${mark}" repeats, so that part plays as written.`);
  });
  repeats.unclearJumps.forEach((mark) => {
    warnings.push(`Could not find where "${mark}" goes, so playback does not follow it.`);
  });
  const tabText = getTabOnlyText(blocks);
  const supplementalText = getSupplementalText(lines, blocks);
  const chordDiagrams = extractChordDiagrams(lines);
  const title = inferTitle(lines, fileName);
  const importedAt = new Date().toISOString();
  const tuning = getBlockTuning(parsedBlocks[0]);

  return {
    id: createAsciiTabId(fileName, normalizedText),
    title,
    sourceFileName: fileName,
    sourceFormat: 'ascii',
    tabText,
    flippedTabText: flipAsciiTabBlocks(tabText),
    supplementalText,
    tempo,
    ...(repeats.measures ? { playOrder: { measures: repeats.measures } } : {}),
    ...(repeats.marks.length > 0 ? { repeatMarks: repeats.marks } : {}),
    tracks: [
      {
        id: 'track-ascii-guitar',
        name: 'Six-string guitar',
        tuning,
        stringCount: 6,
        notes,
      },
    ],
    blocks,
    chordDiagrams,
    warnings,
    importedAt,
  };
}

export function flipAsciiTabBlocks(text: string): string {
  const normalizedText = normalizeLineEndings(text);
  const lines = normalizedText.split('\n');
  const blocks = findTabBlocks(lines);
  const blockByStart = new Map(blocks.map((block) => [block.startLine, block]));
  const output: string[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const block = blockByStart.get(lineIndex);
    if (!block) {
      output.push(lines[lineIndex]);
      continue;
    }

    output.push(...block.lines.slice().reverse());
    lineIndex = block.endLine;
  }

  return output.join('\n');
}

interface ParsedTabBlock {
  block: TabBlock;
  hasOmittedLowString: boolean;
  parsedLines: ParsedTabLine[];
}

function findTabBlocks(lines: string[]): TabBlock[] {
  return findParsedTabBlocks(lines).map((entry) => entry.block);
}

function findParsedTabBlocks(lines: string[]): ParsedTabBlock[] {
  const blocks: ParsedTabBlock[] = [];

  const parsedByLine = lines.map(parseTabLine);

  for (let index = 0; index <= lines.length - 6; index += 1) {
    if (!parsedByLine.slice(index, index + 6).every(Boolean)) continue;

    const hasOmittedLowString = Boolean(parsedByLine[index + 6]) && !parsedByLine[index + 7];
    const isLowStringFirst = hasOmittedLowString && getPhysicalStringOrder(
      parsedByLine.slice(index, index + 7) as ParsedTabLine[],
    )[0] === 6;
    const startLine = isLowStringFirst ? index + 1 : index;
    const parsedLines = parsedByLine.slice(startLine, startLine + 6) as ParsedTabLine[];
    blocks.push({
      block: {
        id: `block-${blocks.length + 1}`,
        startLine,
        endLine: startLine + 5,
        lines: lines.slice(startLine, startLine + 6),
        stringOrder: getPhysicalStringOrder(parsedLines),
      },
      hasOmittedLowString,
      parsedLines,
    });
    index = startLine + 5;
  }

  return blocks;
}

function countSkippedTabSections(lines: string[], blocks: TabBlock[]): number {
  const readLines = new Set<number>();
  blocks.forEach((block) => {
    for (let index = block.startLine; index <= block.endLine; index += 1) readLines.add(index);
  });

  let sectionCount = 0;
  let sectionLength = 0;
  for (let index = 0; index <= lines.length; index += 1) {
    if (index < lines.length && !readLines.has(index) && TAB_LIKE_LINE.test(lines[index])) {
      sectionLength += 1;
      continue;
    }
    if (sectionLength >= MIN_SKIPPED_SECTION_LINES) sectionCount += 1;
    sectionLength = 0;
  }
  return sectionCount;
}

function parseTabLine(line: string): ParsedTabLine | null {
  const match = line.match(/^(\s*)([A-Ga-g](?:#|b)?)(\s*)\|([^|]*(?:\|[^|]*)*)$/);
  if (!match) return null;

  const [, prefix, label, spacing, bodyWithBars] = match;
  const body = removeTrailingAnnotation(bodyWithBars);
  if (!isTabBody(body)) return null;

  return {
    label,
    prefix: `${prefix}${label}${spacing}|`,
    body,
  };
}

// Unfamiliar notation must not drop a whole block, so any symbol is allowed as long as
// the line has string dashes and no word-length run of letters, which would be prose.
function isTabBody(body: string): boolean {
  return PLAIN_TAB_BODY.test(body) || (body.includes('-') && !/[A-Za-z]{3,}/.test(body));
}

// Removes notes such as "x2" that follow the closing barline or the last dash.
function removeTrailingAnnotation(body: string): string {
  const lastBar = body.lastIndexOf('|');
  if (lastBar >= 0 && !body.slice(lastBar + 1).includes('-')) return body.slice(0, lastBar + 1);
  return body.replace(/(-)\s+\(?(?:x\s*\d+|\d+\s*x)\)?\s*$/i, '$1');
}

function getPhysicalStringOrder(lines: ParsedTabLine[]): StringNumber[] {
  const labels = lines.map((line) => line.label);
  const highToLowScore = getTuningDirectionScore(labels, 'high-to-low');
  const lowToHighScore = getTuningDirectionScore(labels, 'low-to-high');

  return lowToHighScore < highToLowScore
    ? [6, 5, 4, 3, 2, 1]
    : [1, 2, 3, 4, 5, 6];
}

function getTuningDirectionScore(
  labels: string[],
  direction: 'high-to-low' | 'low-to-high',
): number {
  return labels.slice(0, -1).reduce((score, label, index) => {
    const currentPitch = getPitchClass(label);
    const nextPitch = getPitchClass(labels[index + 1]);
    const interval = direction === 'high-to-low'
      ? (currentPitch - nextPitch + 12) % 12
      : (nextPitch - currentPitch + 12) % 12;
    return score + Math.min(Math.abs(interval - 4), Math.abs(interval - 5));
  }, 0);
}

function getPitchClass(label: string): number {
  const basePitchClasses: Record<string, number> = {
    A: 9,
    B: 11,
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
  };
  const root = label[0].toUpperCase();
  const accidental = label.slice(1);
  const adjustment = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (basePitchClasses[root] + adjustment + 12) % 12;
}

function getBlockTuning(parsedBlock: ParsedTabBlock | undefined): string[] {
  if (!parsedBlock) return ['E', 'B', 'G', 'D', 'A', 'E'];
  const labelsByString = parsedBlock.block.stringOrder
    .map((string, index) => ({ string, label: normalizeTuningLabel(parsedBlock.parsedLines[index].label) }))
    .sort((left, right) => left.string - right.string);
  return labelsByString.map((entry) => entry.label);
}

function normalizeTuningLabel(label: string): string {
  return `${label[0].toUpperCase()}${label.slice(1)}`;
}

function extractNotesFromBlock(
  block: TabBlock,
  parsedLines: ParsedTabLine[],
  displayStartLine: number,
  noteDurationMs: number,
  measureOffset: number,
  startMsOffset: number,
): TabNoteEvent[] {
  const notes: TabNoteEvent[] = [];

  parsedLines.forEach((line, lineOffset) => {
    const tabStartColumn = line.prefix.length;

    for (let bodyIndex = 0; bodyIndex < line.body.length; bodyIndex += 1) {
      const parsedNote = readTabNote(line.body, bodyIndex);
      if (!parsedNote) continue;

      parsedNote.notes.forEach((note) => {
        notes.push({
          id: `${block.id}-line-${lineOffset}-col-${note.bodyIndex}`,
          trackId: 'track-ascii-guitar',
          measure: measureOffset + getMeasureForColumn(line.body, note.bodyIndex),
          beat: getBeatForColumn(line.body, note.bodyIndex),
          string: block.stringOrder[lineOffset],
          fret: note.fret,
          startMs: startMsOffset + getStartMsForColumn(note.bodyIndex),
          durationMs: noteDurationMs,
          sourceLine: displayStartLine + lineOffset,
          sourceColumn: tabStartColumn + note.bodyIndex,
          techniques: note.techniques,
        });
      });

      bodyIndex = parsedNote.nextIndex - 1;
    }
  });

  return notes.sort((a, b) => a.startMs - b.startMs || a.string - b.string);
}

function getRepeatBlock(block: TabBlock, parsedLines: ParsedTabLine[], measureOffset: number): RepeatBlock {
  return {
    startLine: block.startLine,
    endLine: block.endLine,
    firstBar: measureOffset + 1,
    barCount: getBlockMeasureCount(parsedLines),
    bodies: parsedLines.map(({ body }) => body),
    tails: parsedLines.map(({ prefix, body }, index) => block.lines[index].slice(prefix.length + body.length)),
    bodyColumn: parsedLines[0].prefix.length,
    getBar: (body, column) => measureOffset + getMeasureForColumn(body, column),
  };
}

function getBlockMeasureCount(parsedLines: ParsedTabLine[]): number {
  const parsedLine = parsedLines[0];
  if (!parsedLine) return 1;
  return Math.max(1, countMeasures(parsedLine.body.split('|')));
}

function getBlockDurationMs(parsedLines: ParsedTabLine[]): number {
  const bodyLength = Math.max(1, ...parsedLines.map((line) => line.body.length));
  return bodyLength * STEP_MS;
}

function getMeasureForColumn(body: string, column: number): number {
  const completedSegments = body.slice(0, Math.max(0, column)).split('|').slice(0, -1);
  return countMeasures(completedSegments) + 1;
}

// Double barlines leave empty segments, which are not measures.
function countMeasures(segments: string[]): number {
  return segments.filter((segment) => segment.trim().length > 0).length;
}

function getBeatForColumn(body: string, column: number): number {
  const barStart = body.lastIndexOf('|', Math.max(0, column - 1)) + 1;
  const nextBarline = body.indexOf('|', column);
  const barEnd = nextBarline >= 0 ? nextBarline : body.length;
  const barWidth = Math.max(1, barEnd - barStart);
  const positionInBar = Math.max(0, column - barStart);
  return Math.min(4, Math.floor((positionInBar / barWidth) * 4) + 1);
}

interface ParsedNoteToken {
  fret: number;
  bodyIndex: number;
  techniques?: TabTechnique[];
}

function readTabNote(body: string, startIndex: number): { notes: ParsedNoteToken[]; nextIndex: number } | null {
  const char = body[startIndex];

  if (/[xX]/.test(char)) {
    return {
      notes: [{ fret: -1, bodyIndex: startIndex, techniques: [{ type: 'mute', symbol: char.toLowerCase() }] }],
      nextIndex: startIndex + 1,
    };
  }

  const wrapped = readWrappedFret(body, startIndex);
  if (wrapped) return wrapped;

  const tapped = readTappedFret(body, startIndex);
  if (tapped) return tapped;

  const fret = readFret(body, startIndex);
  if (!fret) return null;

  const notes: ParsedNoteToken[] = [{ fret: fret.value, bodyIndex: startIndex }];
  let currentFret = fret.value;
  let nextIndex = fret.nextIndex;

  while (nextIndex < body.length) {
    const operator = body[nextIndex];

    if (operator === '~' || operator === 'v') {
      notes[notes.length - 1].techniques = appendTechnique(notes[notes.length - 1].techniques, {
        type: 'vibrato',
        symbol: operator,
      });
      nextIndex += 1;
      continue;
    }

    if (operator === 't' && body[nextIndex + 1] === 'r') {
      const target = readFret(body, nextIndex + 2);
      if (!target) break;
      notes[notes.length - 1].techniques = appendTechnique(notes[notes.length - 1].techniques, {
        type: 'trill',
        symbol: 'tr',
        targetFret: target.value,
      });
      nextIndex = target.nextIndex;
      continue;
    }

    // A bend release keeps ringing, so its fret is not a newly plucked note.
    if (/r/i.test(operator) && notes[notes.length - 1].techniques?.some((technique) => technique.type === 'bend')) {
      nextIndex = readBendFret(body, nextIndex + 1)?.nextIndex ?? nextIndex + 1;
      continue;
    }

    if (/b/i.test(operator)) {
      const target = readBendFret(body, nextIndex + 1);
      if (!target) break;
      notes[notes.length - 1].techniques = appendTechnique(notes[notes.length - 1].techniques, {
        type: 'bend',
        symbol: operator,
        targetFret: target.value,
      });
      nextIndex = target.nextIndex;
      continue;
    }

    const techniqueType = getLinkedTechniqueType(operator);
    if (!techniqueType) break;

    const target = readFret(body, nextIndex + 1);
    if (!target) break;

    notes.push({
      fret: target.value,
      bodyIndex: nextIndex + 1,
      techniques: [
        {
          type: techniqueType,
          symbol: operator,
          fromFret: currentFret,
        },
      ],
    });
    currentFret = target.value;
    nextIndex = target.nextIndex;
  }

  return { notes, nextIndex };
}

function readWrappedFret(body: string, startIndex: number): { notes: ParsedNoteToken[]; nextIndex: number } | null {
  const opener = body[startIndex];
  const closer = opener === '(' ? ')' : opener === '<' ? '>' : '';
  if (!closer) return null;

  const fret = readFret(body, startIndex + 1);
  if (!fret || body[fret.nextIndex] !== closer) return null;

  const technique: TabTechnique =
    opener === '('
      ? { type: 'ghost-note', symbol: '()' }
      : { type: 'natural-harmonic', symbol: '<>' };

  return {
    notes: [{ fret: fret.value, bodyIndex: startIndex + 1, techniques: [technique] }],
    nextIndex: fret.nextIndex + 1,
  };
}

function readTappedFret(body: string, startIndex: number): { notes: ParsedNoteToken[]; nextIndex: number } | null {
  if (body[startIndex] !== 'T') return null;

  const fret = readFret(body, startIndex + 1);
  if (!fret) return null;

  return {
    notes: [
      {
        fret: fret.value,
        bodyIndex: startIndex + 1,
        techniques: [{ type: 'tapping', symbol: 'T' }],
      },
    ],
    nextIndex: fret.nextIndex,
  };
}

function readFret(body: string, startIndex: number): { value: number; nextIndex: number } | null {
  const fretText = body.slice(startIndex).match(/^\d+/)?.[0];
  if (!fretText) return null;

  return {
    value: Number(fretText),
    nextIndex: startIndex + fretText.length,
  };
}

/** Quarter-tone bends end between two frets, as in 7b8½. */
function readBendFret(body: string, startIndex: number): ReturnType<typeof readFret> {
  const fret = readFret(body, startIndex);
  return fret && body[fret.nextIndex] === '½'
    ? { value: fret.value + 0.5, nextIndex: fret.nextIndex + 1 }
    : fret;
}

function getLinkedTechniqueType(operator: string): TabTechnique['type'] | null {
  if (/h|\^/i.test(operator)) return 'hammer-on';
  if (/p/i.test(operator)) return 'pull-off';
  if (operator === '/') return 'slide-up';
  if (operator === '\\') return 'slide-down';
  return null;
}

function appendTechnique(techniques: TabTechnique[] | undefined, technique: TabTechnique): TabTechnique[] {
  return [...(techniques ?? []), technique];
}

function getTabDisplayStartLine(blockIndex: number): number {
  return blockIndex * 7;
}

function getTabOnlyText(blocks: TabBlock[]): string {
  if (blocks.length === 0) return '';

  const output: string[] = [];
  blocks.forEach((block, index) => {
    if (index > 0) output.push('');
    output.push(...block.lines);
  });
  return output.join('\n');
}

function getSupplementalText(lines: string[], blocks: TabBlock[]): string {
  const tabLineIndexes = new Set<number>();
  blocks.forEach((block) => {
    for (let index = block.startLine; index <= block.endLine; index += 1) {
      tabLineIndexes.add(index);
    }
  });

  return trimBlankEdges(lines.filter((_, index) => !tabLineIndexes.has(index))).join('\n');
}

function extractChordDiagrams(lines: string[]): ChordDiagram[] {
  const diagrams: ChordDiagram[] = [];
  const seen = new Set<string>();

  lines.forEach((line) => {
    const match = line.trim().match(/^([A-G](?:#|b)?[A-Za-z0-9#b()+/-]*)\s+([xXoO0-9]{6})$/);
    if (!match) return;

    const [, name, shape] = match;
    const frets = Array.from(shape).map((value) => {
      if (/x/i.test(value)) return null;
      if (/o/i.test(value)) return 0;
      return Number(value);
    });
    const key = `${name}:${frets.join(',')}`;
    if (seen.has(key)) return;

    seen.add(key);
    diagrams.push({ name, frets });
  });

  return diagrams;
}

function trimBlankEdges(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;

  while (start < end && lines[start].trim() === '') start += 1;
  while (end > start && lines[end - 1].trim() === '') end -= 1;

  return lines.slice(start, end);
}

function getStartMsForColumn(column: number): number {
  return Math.max(0, column) * STEP_MS;
}

function getQuarterNoteDurationMs(bpm: number): number {
  const durationMs = 60_000 / Math.min(260, Math.max(30, Math.round(bpm)));
  return Math.round(durationMs * 1000) / 1000;
}

function detectTempo(text: string): TempoInfo {
  const patterns = [
    /\btempo[ \t]*[:=]?[ \t]*(\d{2,3})\b/i,
    /\b(\d{2,3})[ \t]*bpm\b/i,
    /\bbpm[ \t]*[:=]?[ \t]*(\d{2,3})\b/i,
    /(?:q|♩)[ \t]*=[ \t]*(\d{2,3})\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;

    const bpm = Number(match[1]);
    if (bpm >= 30 && bpm <= 260) {
      return { bpm, source: 'detected' };
    }
  }

  return { bpm: DEFAULT_TEMPO, source: 'default' };
}

function inferTitle(lines: string[], fileName: string): string {
  const firstLine = lines.findIndex((line) => line.trim() !== '');
  const meaningfulLine = lines.find((line, index) => {
    const trimmed = line.trim();
    const standsAlone = index === firstLine && !lines[index + 1]?.trim();
    if (isJumpTargetLine(trimmed) && !standsAlone) return false;
    return trimmed.length > 0 && !parseTabLine(trimmed) && !isPalmMuteLine(trimmed) && !isRepeatMarkLine(trimmed)
      && !/bpm|tempo|q\s*=/i.test(trimmed);
  });

  if (meaningfulLine) return meaningfulLine.trim().slice(0, 80);
  return fileName.replace(/\.[^.]+$/, '') || 'Untitled tab';
}

export function createAsciiTabId(fileName: string, text: string): string {
  const seed = `${fileName}:${normalizeLineEndings(text)}`;
  // Two independent 32-bit hashes, because a collision would overwrite a saved tab.
  return `tab-${hashText(seed, 31).toString(36)}-${hashText(seed, 16_777_619).toString(36)}`;
}

/** The id used before ids covered the tab text. Only needed to migrate saved libraries. */
export function createLegacyAsciiTabId(fileName: string, text: string): string {
  return `tab-${hashText(`${fileName}:${text.length}`, 31).toString(36)}`;
}

function hashText(text: string, multiplier: number): number {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (Math.imul(hash, multiplier) + text.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}
