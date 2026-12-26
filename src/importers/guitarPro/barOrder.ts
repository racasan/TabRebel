import type { TabRepeatMark } from '../../types/tab';

/** The repeat signs, endings, and jumps written on one bar. */
export interface GpBarMarks {
  isRepeatStart: boolean;
  /** How many times the section ending at this bar is played, or 0 without an end sign. */
  repeatCount: number;
  /** Bit 0 is set for the first ending, bit 1 for the second, and so on. */
  alternateEndings: number;
  /** alphaTab direction values, such as D.C., Segno, and Coda. */
  directions: ReadonlySet<number>;
}

export const NO_BAR_MARKS: GpBarMarks = {
  isRepeatStart: false,
  repeatCount: 0,
  alternateEndings: 0,
  directions: new Set(),
};

/** alphaTab direction values, in the order they are numbered. */
const DIRECTION_LABELS = [
  'Fine', 'Segno', 'Double Segno', 'Coda', 'Double Coda',
  'D.C.', 'D.C. al Coda', 'D.C. al Double Coda', 'D.C. al Fine',
  'D.S.', 'D.S. al Coda', 'D.S. al Double Coda', 'D.S. al Fine',
  'D.S.S.', 'D.S.S. al Coda', 'D.S.S. al Double Coda', 'D.S.S. al Fine',
  'To Coda', 'To Double Coda',
];

const MAX_PLAYED_BARS = 20_000;

/**
 * Returns bar numbers in the order they are played, or null when that is simply first to
 * last. alphaTab works the order out, so every Guitar Pro version follows the same rules.
 */
export async function getPlayedBars(bars: readonly GpBarMarks[]): Promise<number[] | null> {
  if (!bars.some((bar) => bar.repeatCount > 1 || bar.alternateEndings > 0 || bar.directions.size > 0)) {
    return null;
  }

  const { midi, model, Settings } = await import('@coderline/alphatab');
  // A score without tracks keeps this fast: only the bars are walked, not the notes.
  const score = new model.Score();
  bars.forEach((bar) => {
    const masterBar = new model.MasterBar();
    masterBar.isRepeatStart = bar.isRepeatStart;
    masterBar.repeatCount = bar.repeatCount;
    masterBar.alternateEndings = bar.alternateEndings;
    bar.directions.forEach((direction) => masterBar.addDirection(direction));
    score.addMasterBar(masterBar);
  });
  const handler = new midi.AlphaSynthMidiFileHandler(new midi.MidiFile());
  const generator = new midi.MidiFileGenerator(score, new Settings(), handler);
  generator.generate();

  const playedBars = generator.tickLookup.masterBars.map((played) => played.masterBar.index + 1);
  const isInOrder = playedBars.length === bars.length && playedBars.every((bar, index) => bar === index + 1);
  return isInOrder || playedBars.length === 0 || playedBars.length > MAX_PLAYED_BARS ? null : playedBars;
}

/** Marks for jumps, endings, and counts above two, which the repeat signs in the tab do not show. */
export function getRepeatMarks(bars: readonly GpBarMarks[]): TabRepeatMark[] {
  return bars.flatMap((bar, index) => {
    const previous = bars[index - 1];
    const isNewEnding = bar.alternateEndings > 0
      && (bar.alternateEndings !== previous?.alternateEndings || previous.repeatCount > 0);
    const passes = isNewEnding
      ? Array.from({ length: 8 }, (_, pass) => pass + 1).filter((pass) => bar.alternateEndings & (1 << (pass - 1)))
      : [];
    const labels = DIRECTION_LABELS.filter((_, direction) => bar.directions.has(direction));
    if (bar.repeatCount <= 2 && passes.length === 0 && labels.length === 0) return [];
    return [{
      bar: index + 1,
      ...(bar.repeatCount > 2 ? { count: bar.repeatCount } : {}),
      ...(passes.length > 0 ? { passes } : {}),
      ...(labels.length > 0 ? { labels } : {}),
    }];
  });
}

/** GP3 and GP4 store an ending as "up to pass n", so earlier endings are taken out of it. */
export function getLegacyAlternateEndings(lastPass: number, previousBars: readonly GpBarMarks[]): number {
  let usedEndings = 0;
  for (let index = previousBars.length - 1; index >= 0; index -= 1) {
    const bar = previousBars[index];
    const endsEarlierSection = bar.repeatCount > 0 && index < previousBars.length - 1;
    if (bar.isRepeatStart || endsEarlierSection) break;
    usedEndings |= bar.alternateEndings;
  }
  const passes = Math.min(8, Math.max(0, lastPass));
  return ((1 << passes) - 1) & ~usedEndings;
}
