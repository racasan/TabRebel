/** One tab block, as the jump reader needs it. */
interface JumpBlock {
  startLine: number;
  endLine: number;
  firstBar: number;
  barCount: number;
  bodies: string[];
  tails: string[];
  bodyColumn: number;
  getBar: (body: string, column: number) => number;
}

type MarkKind = 'jump' | 'fine' | 'to-coda' | 'coda' | 'segno' | 'coda-sign' | 'weak-segno';

interface JumpToken {
  kind: MarkKind;
  /** Whether it is a second Segno or coda, such as "Double Coda". */
  isDouble?: boolean;
  text: string;
  column: number;
}

interface PlacedMark extends JumpToken {
  /** The bar it starts, for a Segno or Coda. */
  startBar: number;
  /** The bar it ends, for the other marks. */
  endBar: number;
  /** Whether it is behind the strings, where the tab already shows it. */
  isShown: boolean;
}

export interface Jump {
  /** The bar after which playback jumps. */
  bar: number;
  target: number;
  /** The mark that ends the part played after the jump. */
  stop: 'fine' | 'coda' | 'double-coda' | null;
}

export interface Jumps {
  jumps: Jump[];
  fines: Set<number>;
  /** Bar with "To Coda" -> bar where the coda starts. */
  codas: Map<number, number>;
  /** The same for "To Double Coda". */
  doubleCodas: Map<number, number>;
  /** Marks to print above the tab, by bar. */
  labels: Array<{ bar: number; label: string }>;
  unclear: string[];
}

const CODA_SIGN = '[⊕\\u{1D10C}]';
const SEGNO_SIGN = '[§\\u{1D10B}]';
const ONE_CODA = `(?:coda(?: ?(?:1|I)(?!\\w))?(?!\\w)(?: ?${CODA_SIGN})?|${CODA_SIGN})`;
const TWO_CODAS = `(?:(?:double|2nd|second) coda(?!\\w)(?: ?${CODA_SIGN}{2})?|coda ?(?:2|II)(?!\\w)|${CODA_SIGN} ?${CODA_SIGN}(?: ?(?:double )?coda(?!\\w))?)`;
const TWO_SEGNOS = `(?:(?:double|2nd|second) segno(?!\\w)(?: ?${SEGNO_SIGN}{2})?|segno (?:segno|2)(?!\\w)|${SEGNO_SIGN} ?${SEGNO_SIGN}(?: ?(?:double )?segno(?!\\w))?)`;
const pattern = (source: string) => new RegExp(source, 'giu');

// Undotted "DC", "DS", and "DSS" are only read with "al", because of names such as AC/DC.
const JUMP = pattern([
  '(?<![\\w/.])(?:',
  '(?<daCapo>D\\. ?C\\.?|DC(?= al\\b)|da capo)',
  '|(?<doubleSegno>D\\. ?S\\. ?S\\.?|DSS(?= al\\b)|dal segno segno|dal double segno)',
  '|D\\. ?S\\.?|DS(?= al\\b)|dal segno)',
  `(?: ?(?:al|to) ?(?:the )?(?:(?<fine>fine|end)|(?<doubleCoda>${TWO_CODAS})|(?<coda>${ONE_CODA})))?`,
  '(?!\\w|\\.?S\\b)',
].join(''));
const TO = `(?:${CODA_SIGN} ?)*(?<!\\w)(?:(?:go|jump|skip) )?to (?:the )?`;
const TO_TWO_CODAS = pattern(TO + TWO_CODAS);
const TO_CODA = pattern(TO + ONE_CODA);
const FINE = pattern('(?<!\\w)fine(?!\\w)');
/** In the order they are read, so that "Double Coda" is not taken for "Coda". */
const PATTERNS: Array<{ kind: MarkKind; isDouble?: boolean; pattern: RegExp }> = [
  { kind: 'jump', pattern: JUMP },
  { kind: 'to-coda', isDouble: true, pattern: TO_TWO_CODAS },
  { kind: 'to-coda', pattern: TO_CODA },
  { kind: 'coda-sign', isDouble: true, pattern: pattern(`${CODA_SIGN} ?${CODA_SIGN}(?! ?(?:double )?coda)`) },
  { kind: 'coda', isDouble: true, pattern: pattern(`(?<!\\w)${TWO_CODAS}`) },
  { kind: 'coda', pattern: pattern(`(?:${CODA_SIGN} ?)?(?<!\\w)coda(?: ?(?:1|I))?(?!\\w)(?: ?${CODA_SIGN})?`) },
  { kind: 'segno', isDouble: true, pattern: pattern(`(?<!\\w)${TWO_SEGNOS}`) },
  { kind: 'segno', pattern: pattern(`(?:${SEGNO_SIGN} ?)?(?<!\\w)segno(?!\\w)(?: ?${SEGNO_SIGN})?|${SEGNO_SIGN}`) },
  { kind: 'fine', pattern: FINE },
  { kind: 'coda-sign', pattern: pattern(CODA_SIGN) },
  // Typed stand-ins for the Segno sign. They have other meanings, so they only count for a D.S.
  { kind: 'weak-segno', isDouble: true, pattern: /%%|\$\$/g },
  { kind: 'weak-segno', pattern: /[%$]/g },
];

/** Finds the marks in a line and returns it with them blanked out. */
function readTokens(line: string): { tokens: JumpToken[]; rest: string } {
  let rest = line;
  const tokens = PATTERNS.flatMap(({ kind, isDouble, pattern: mark }) => {
    const found = [...rest.matchAll(mark)].map((match) => ({ kind, isDouble, text: match[0], column: match.index }));
    rest = rest.replace(mark, (text) => ' '.repeat(text.length));
    return found;
  });
  return { tokens, rest };
}

/** Removes the marks that end a bar, such as "D.C. al Fine" and "To Coda". */
export function removeJumpMarks(line: string): string {
  return line.replace(JUMP, ' ').replace(TO_TWO_CODAS, ' ').replace(TO_CODA, ' ').replace(FINE, ' ');
}

/** The rest of a line that has a jump mark, or null when it has none. */
export function readJumpLineRest(line: string): string | null {
  const { tokens, rest } = readTokens(line);
  return tokens.some(({ kind }) => kind !== 'fine' && kind !== 'coda' && kind !== 'weak-segno') ? rest : null;
}

/** `isOnlyMarks` tells whether the rest of a line, without its jump marks, has no other words. */
export function readJumps(
  lines: readonly string[],
  isTabLine: (lineIndex: number) => boolean,
  blocks: readonly JumpBlock[],
  isOnlyMarks: (rest: string) => boolean,
): Jumps {
  const unclear: string[] = [];
  const marks: PlacedMark[] = [];
  const getLastBar = (block: JumpBlock) => block.firstBar + block.barCount - 1;

  blocks.forEach((block) => block.tails.forEach((tail) => readTokens(tail).tokens.forEach((token) => {
    if (token.kind === 'segno' || token.kind === 'weak-segno') return;
    // Behind a line of tab, a coda mark can only mean "To Coda".
    const kind = token.kind === 'coda' || token.kind === 'coda-sign' ? 'to-coda' : token.kind;
    marks.push({ ...token, kind, startBar: getLastBar(block), endBar: getLastBar(block), isShown: true });
  })));

  lines.forEach((line, lineIndex) => {
    if (isTabLine(lineIndex)) return;
    const { tokens, rest } = readTokens(line);
    if (tokens.length === 0) return;
    if (!isOnlyMarks(rest)) {
      const jump = tokens.find(({ kind }) => kind === 'jump');
      if (jump && /\bal\b/i.test(line) && !/[=:]/.test(line)) unclear.push(line.trim());
      return;
    }

    const next = blocks.find((block) => block.startLine > lineIndex);
    const previous = blocks.filter((block) => block.endLine < lineIndex).at(-1);
    const isUnbroken = (from: number, to: number) => lines.slice(from, to).every((text) => text.trim() !== '');
    const touched = next && isUnbroken(lineIndex, next.startLine)
      ? next
      : previous && isUnbroken(previous.endLine, lineIndex + 1) ? previous : undefined;

    tokens.forEach((token) => {
      // A mark at the left edge stands between the lines of tab, not above one of the bars.
      const block = touched && token.column >= touched.bodyColumn ? touched : undefined;
      const fallback = previous ?? next;
      const startBar = block
        ? getStartBar(block, token.column)
        : next?.firstBar ?? (previous && getLastBar(previous));
      const endBar = block ? getEndBar(block, token) : fallback && getLastBar(fallback);
      if (startBar !== undefined && endBar !== undefined) marks.push({ ...token, startBar, endBar, isShown: false });
    });
  });

  marks.sort((a, b) => a.startBar - b.startBar);
  resolveCodaSigns(marks);
  return connectJumps(marks, unclear);

  function getStartBar(block: JumpBlock, column: number): number {
    const body = block.bodies[0];
    const start = column - block.bodyColumn;
    const barline = body.indexOf('|', start);
    // A mark can start on the barline or just before it.
    const isAtBarline = barline >= 0 && barline - start <= 1;
    return Math.min(getLastBar(block), block.getBar(body, isAtBarline ? barline + 1 : start));
  }

  function getEndBar(block: JumpBlock, { kind, column, text }: JumpToken): number {
    const body = block.bodies[0];
    const start = column - block.bodyColumn;
    const coveredBars = Array.from(text, (_, index) => start + index)
      .filter((position) => body[position] !== '|')
      .map((position) => Math.min(getLastBar(block), block.getBar(body, position)));
    const endBar = coveredBars[coveredBars.length - 1];
    if (kind === 'jump' && endBar === getLastBar(block)) return endBar;
    // A mark can be longer than its bar, so it belongs to the bar it covers most. Marks are
    // lined up with the end of their bar, so the later one wins, except at the start of the line.
    const getCoverage = (bar: number) => coveredBars.filter((covered) => covered === bar).length;
    return coveredBars.reduce((best, bar) => {
      const difference = getCoverage(bar) - getCoverage(best);
      return difference > 0 || (difference === 0 && start > 0) ? bar : best;
    });
  }
}

/** Of several bare coda signs, the last is the coda and the ones before it lead there. */
function resolveCodaSigns(marks: PlacedMark[]): void {
  const signs = marks.filter(({ kind }) => kind === 'coda-sign');
  const hasCoda = marks.some(({ kind }) => kind === 'coda');
  const hasToCoda = marks.some(({ kind }) => kind === 'to-coda');
  signs.forEach((mark, index) => {
    const isCoda = !hasCoda && (hasToCoda || index === signs.length - 1);
    mark.kind = isCoda ? 'coda' : 'to-coda';
  });
}

/** Bar with "To Coda" -> bar where its coda starts: the next one, or else the last one before it. */
function connectCodas(marks: readonly PlacedMark[]): Map<number, number> {
  const codaBars = marks.filter(({ kind }) => kind === 'coda').map(({ startBar }) => startBar);
  const codas = new Map<number, number>();
  marks.filter(({ kind }) => kind === 'to-coda').forEach(({ endBar }) => {
    const coda = codaBars.find((bar) => bar > endBar) ?? codaBars.filter((bar) => bar <= endBar).at(-1);
    if (coda !== undefined) codas.set(endBar, coda);
  });
  return codas;
}

function connectJumps(marks: PlacedMark[], unclear: string[]): Jumps {
  const of = (kind: MarkKind, isDouble = false) => (
    marks.filter((mark) => mark.kind === kind && Boolean(mark.isDouble) === isDouble)
  );
  const getSegnos = (isDouble: boolean) => {
    const segnos = of('segno', isDouble);
    return segnos.length > 0 ? segnos : of('weak-segno', isDouble);
  };
  const fines = new Set(of('fine').map(({ endBar }) => endBar));
  const codas = connectCodas(marks.filter(({ isDouble }) => !isDouble));
  const doubleCodas = connectCodas(marks.filter(({ isDouble }) => isDouble));

  const labels: Jumps['labels'] = [];
  const addLabel = (bar: number, label: string, isShown: boolean) => {
    if (!isShown && !labels.some((entry) => entry.bar === bar && entry.label === label)) labels.push({ bar, label });
  };
  const usedSegnos = new Set<PlacedMark>();
  const jumps = of('jump').flatMap((mark): Jump[] => {
    const goal = [...mark.text.matchAll(JUMP)][0].groups ?? {};
    const segnos = goal.daCapo ? [] : getSegnos(Boolean(goal.doubleSegno));
    const target = goal.daCapo
      ? 1
      : (segnos.filter(({ startBar }) => startBar <= mark.endBar).at(-1) ?? segnos[0])?.startBar;
    // A plain D.C. or D.S. still ends at the Fine, or goes to the coda, when the tab has one.
    const written = goal.fine ? 'fine' : goal.doubleCoda ? 'double-coda' : goal.coda ? 'coda' : null;
    const goalBars = { fine: fines, coda: codas, 'double-coda': doubleCodas };
    const stop = written ?? (['fine', 'coda', 'double-coda'] as const).find((name) => goalBars[name].size > 0) ?? null;
    if (target === undefined || (stop && goalBars[stop].size === 0)) {
      unclear.push(mark.text.trim());
      return [];
    }
    segnos.forEach((segno) => usedSegnos.add(segno));
    const from = goal.daCapo ? 'D.C.' : goal.doubleSegno ? 'D.S.S.' : 'D.S.';
    const to = { fine: ' al Fine', coda: ' al Coda', 'double-coda': ' al Double Coda' };
    addLabel(mark.endBar, from + (written ? to[written] : ''), mark.isShown);
    return [{ bar: mark.endBar, target, stop }];
  });

  if (jumps.length > 0) {
    of('fine').forEach(({ endBar, isShown }) => addLabel(endBar, 'Fine', isShown));
    [false, true].forEach((isDouble) => {
      const name = (text: string) => (isDouble ? `Double ${text}` : text);
      of('to-coda', isDouble).forEach(({ endBar, isShown }) => addLabel(endBar, `To ${name('Coda')}`, isShown));
      of('coda', isDouble).forEach(({ startBar, isShown }) => addLabel(startBar, name('Coda'), isShown));
    });
    usedSegnos.forEach(({ startBar, isDouble, isShown }) => {
      addLabel(startBar, isDouble ? 'Double Segno' : 'Segno', isShown);
    });
  }
  return { jumps, fines, codas, doubleCodas, labels, unclear };
}
