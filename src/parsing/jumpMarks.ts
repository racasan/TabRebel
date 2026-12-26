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
  stop: 'fine' | 'coda' | null;
}

export interface Jumps {
  jumps: Jump[];
  fines: Set<number>;
  /** Bar with "To Coda" -> bar where the coda starts. */
  codas: Map<number, number>;
  /** Marks to print above the tab, by bar. */
  labels: Array<{ bar: number; label: string }>;
  unclear: string[];
}

// Undotted "DC" and "DS" are only read with "al", because of names such as AC/DC.
const JUMP = /(?<![\w/.])(?:(D\. ?C\.?|DC(?= al\b)|da capo)|(D\. ?S\.?|DS(?= al\b)|dal segno))(?: ?(?:al|to) ?(?:the )?(?:(fine|end)|(coda|[⊕\u{1D10C}])))?(?!\w|\.?S\b)/giu;
const TO_CODA = /(?:[⊕\u{1D10C}] ?)?(?<!\w)(?:(?:go|jump|skip) )?to (?:the )?(?:coda(?!\w)(?: ?[⊕\u{1D10C}])?|[⊕\u{1D10C}])/giu;
const CODA = /(?:[⊕\u{1D10C}] ?)?(?<!\w)coda(?!\w)(?: ?[⊕\u{1D10C}])?/giu;
const FINE = /(?<!\w)fine(?!\w)/gi;
const SEGNO = /(?:[§\u{1D10B}] ?)?(?<!\w)segno(?!\w)(?: ?[§\u{1D10B}])?|[§\u{1D10B}]/giu;
const CODA_SIGN = /[⊕\u{1D10C}]/gu;
// Typed stand-ins for the Segno sign. They have other meanings, so they only count for a D.S.
const WEAK_SEGNO = /[%$]/g;
const PATTERNS: Array<[MarkKind, RegExp]> = [
  ['jump', JUMP],
  ['to-coda', TO_CODA],
  ['coda', CODA],
  ['segno', SEGNO],
  ['fine', FINE],
  ['coda-sign', CODA_SIGN],
  ['weak-segno', WEAK_SEGNO],
];

/** Finds the marks in a line and returns it with them blanked out. */
function readTokens(line: string): { tokens: JumpToken[]; rest: string } {
  let rest = line;
  const tokens = PATTERNS.flatMap(([kind, pattern]) => {
    const found = [...rest.matchAll(pattern)].map((match) => ({ kind, text: match[0], column: match.index }));
    rest = rest.replace(pattern, (text) => ' '.repeat(text.length));
    return found;
  });
  return { tokens, rest };
}

/** Removes the marks that end a bar, such as "D.C. al Fine" and "To Coda". */
export function removeJumpMarks(line: string): string {
  return line.replace(JUMP, ' ').replace(TO_CODA, ' ').replace(FINE, ' ');
}

export function hasJumpMark(line: string): boolean {
  return readTokens(line).tokens.some(({ kind }) => kind !== 'fine' && kind !== 'coda' && kind !== 'weak-segno');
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

function connectJumps(marks: PlacedMark[], unclear: string[]): Jumps {
  const of = (kind: MarkKind) => marks.filter((mark) => mark.kind === kind);
  const fines = new Set(of('fine').map(({ endBar }) => endBar));
  const codaBars = of('coda').map(({ startBar }) => startBar);
  const segnos = of('segno').length > 0 ? of('segno') : of('weak-segno');
  const segnoBars = segnos.map(({ startBar }) => startBar);

  const codas = new Map<number, number>();
  of('to-coda').forEach(({ endBar }) => {
    const coda = codaBars.find((bar) => bar > endBar) ?? codaBars.filter((bar) => bar <= endBar).at(-1);
    if (coda !== undefined) codas.set(endBar, coda);
  });

  const labels: Jumps['labels'] = [];
  const addLabel = (bar: number, label: string, isShown: boolean) => {
    if (!isShown && !labels.some((entry) => entry.bar === bar && entry.label === label)) labels.push({ bar, label });
  };
  const jumps = of('jump').flatMap((mark): Jump[] => {
    const [, daCapo, , fine, coda] = [...mark.text.matchAll(JUMP)][0];
    const target = daCapo
      ? 1
      : segnoBars.filter((bar) => bar <= mark.endBar).at(-1) ?? segnoBars.find((bar) => bar > mark.endBar);
    // A plain D.C. or D.S. still ends at the Fine, or goes to the coda, when the tab has one.
    const stop = fine || (!coda && fines.size > 0) ? 'fine' : coda || codas.size > 0 ? 'coda' : null;
    if (target === undefined || (stop === 'fine' && fines.size === 0) || (stop === 'coda' && codas.size === 0)) {
      unclear.push(mark.text.trim());
      return [];
    }
    addLabel(mark.endBar, `${daCapo ? 'D.C.' : 'D.S.'}${fine ? ' al Fine' : coda ? ' al Coda' : ''}`, mark.isShown);
    return [{ bar: mark.endBar, target, stop }];
  });

  if (jumps.length > 0) {
    of('fine').forEach(({ endBar, isShown }) => addLabel(endBar, 'Fine', isShown));
    of('to-coda').forEach(({ endBar, isShown }) => addLabel(endBar, 'To Coda', isShown));
    of('coda').forEach(({ startBar, isShown }) => addLabel(startBar, 'Coda', isShown));
    if (of('jump').some(({ text }) => !/^d\. ?c|^dc|^da/i.test(text))) {
      segnos.forEach(({ startBar, isShown }) => addLabel(startBar, 'Segno', isShown));
    }
  }
  return { jumps, fines, codas, labels, unclear };
}
