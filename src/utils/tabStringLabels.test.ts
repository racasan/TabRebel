import { describe, expect, it } from 'vitest';
import { getStickyStringLabelRows } from './tabStringLabels';

describe('getStickyStringLabelRows', () => {
  it('removes the original tab prefix from labeled row bodies', () => {
    const text = ['e|--0--|', 'C# |--1--|', 'Intro'].join('\n');

    expect(getStickyStringLabelRows(text)).toEqual([
      { label: 'e', prefixLength: 2, body: '--0--|' },
      { label: 'C#', prefixLength: 4, body: '--1--|' },
      { label: '', prefixLength: 0, body: 'Intro' },
    ]);
  });
});
