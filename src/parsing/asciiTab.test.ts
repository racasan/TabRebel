import { describe, expect, it } from 'vitest';
import {
  createLegacyAsciiTabId,
  flipAsciiTabBlocks,
  isSupportedAsciiFile,
  parseAsciiTab,
} from './asciiTab';

/** Builds a six-line block with notes on the high e string and matching barlines below. */
function block(body: string): string {
  const empty = body.replace(/[^|]/g, '-');
  return [`e|${body}`, `B|${empty}`, `G|${empty}`, `D|${empty}`, `A|${empty}`, `E|${empty}`].join('\n');
}

const standardBlock = [
  'e|--0--3--5--|',
  'B|--1--3--5--|',
  'G|-----------|',
  'D|-----------|',
  'A|-----------|',
  'E|-----------|',
].join('\n');

describe('ASCII file support', () => {
  it('accepts common plain tab extensions', () => {
    expect(isSupportedAsciiFile('riff.txt')).toBe(true);
    expect(isSupportedAsciiFile('riff.tab')).toBe(true);
    expect(isSupportedAsciiFile('riff.text')).toBe(true);
    expect(isSupportedAsciiFile('riff.gp5')).toBe(false);
  });
});

describe('parseAsciiTab', () => {
  it('detects a standard six-line tab block and extracts notes', () => {
    const parsed = parseAsciiTab(standardBlock, 'riff.tab');

    expect(parsed.blocks).toHaveLength(1);
    expect(parsed.tempo.bpm).toBe(120);
    expect(parsed.tempo.source).toBe('default');
    expect(parsed.tracks[0].notes.map((note) => [note.string, note.fret])).toEqual([
      [1, 0],
      [2, 1],
      [1, 3],
      [2, 3],
      [1, 5],
      [2, 5],
    ]);
    expect(parsed.tracks[0].tuning).toEqual(['E', 'B', 'G', 'D', 'A', 'E']);
  });

  it('maps high-string-first Drop D labels by physical line order', () => {
    const dropD = [
      'e|--1------|',
      'B|---------|',
      'G|---------|',
      'D|---------|',
      'A|---------|',
      'D|--0------|',
    ].join('\n');

    const parsed = parseAsciiTab(dropD, 'drop-d.tab');

    expect(parsed.tracks[0].tuning).toEqual(['E', 'B', 'G', 'D', 'A', 'D']);
    expect(parsed.blocks[0].stringOrder).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parsed.tracks[0].notes.map((note) => [note.string, note.fret])).toEqual([
      [1, 1],
      [6, 0],
    ]);
  });

  it('normalizes low-string-first Drop D labels into string 1-to-6 tuning order', () => {
    const flippedDropD = [
      'D|--0------|',
      'A|---------|',
      'D|---------|',
      'G|---------|',
      'B|---------|',
      'e|--1------|',
    ].join('\n');

    const parsed = parseAsciiTab(flippedDropD, 'drop-d-flipped.tab');

    expect(parsed.tracks[0].tuning).toEqual(['E', 'B', 'G', 'D', 'A', 'D']);
    expect(parsed.blocks[0].stringOrder).toEqual([6, 5, 4, 3, 2, 1]);
    expect(parsed.tracks[0].notes.map((note) => [note.string, note.fret])).toEqual([
      [1, 1],
      [6, 0],
    ]);
  });

  it('accepts repeated labels in open tuning without confusing them for string numbers', () => {
    const openG = [
      'D|--0------|',
      'B|---------|',
      'G|---------|',
      'D|--2------|',
      'G|---------|',
      'D|--3------|',
    ].join('\n');

    const parsed = parseAsciiTab(openG, 'open-g.tab');

    expect(parsed.blocks).toHaveLength(1);
    expect(parsed.tracks[0].tuning).toEqual(['D', 'B', 'G', 'D', 'G', 'D']);
    expect(parsed.tracks[0].notes.map((note) => [note.string, note.fret])).toEqual([
      [1, 0],
      [4, 2],
      [6, 3],
    ]);
  });

  it('preserves accidental tuning labels in canonical string order', () => {
    const halfStepDown = [
      'eb|--0------|',
      'Bb|---------|',
      'Gb|---------|',
      'Db|---------|',
      'Ab|---------|',
      'Eb|--0------|',
    ].join('\n');

    const parsed = parseAsciiTab(halfStepDown, 'half-step-down.txt');

    expect(parsed.tracks[0].tuning).toEqual(['Eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb']);
    expect(parsed.tracks[0].notes.map((note) => note.string)).toEqual([1, 6]);
  });

  it('handles two-digit frets and open strings without splitting fret numbers', () => {
    const text = [
      'Tempo = 92',
      'e|--0--10--12--15--|',
      'B|-------------------|',
      'G|-------------------|',
      'D|-------------------|',
      'A|-------------------|',
      'E|-------------------|',
    ].join('\n');

    const parsed = parseAsciiTab(text, 'two-digit.txt');

    expect(parsed.tempo).toEqual({ bpm: 92, source: 'detected' });
    expect(parsed.tracks[0].notes.map((note) => note.fret)).toEqual([0, 10, 12, 15]);
  });

  it('detects common guitar tab techniques', () => {
    const text = [
      'e|--5h7--7p5--3/5\\3--7b9--x--(5)--5~--<12>--T12--|',
      'B|---------------------------------------------------|',
      'G|---------------------------------------------------|',
      'D|---------------------------------------------------|',
      'A|---------------------------------------------------|',
      'E|---------------------------------------------------|',
    ].join('\n');

    const parsed = parseAsciiTab(text, 'techniques.tab');
    const noteSummaries = parsed.tracks[0].notes.map((note) => ({
      fret: note.fret,
      techniques: note.techniques,
    }));

    expect(noteSummaries).toEqual([
      { fret: 5, techniques: undefined },
      { fret: 7, techniques: [{ type: 'hammer-on', symbol: 'h', fromFret: 5 }] },
      { fret: 7, techniques: undefined },
      { fret: 5, techniques: [{ type: 'pull-off', symbol: 'p', fromFret: 7 }] },
      { fret: 3, techniques: undefined },
      { fret: 5, techniques: [{ type: 'slide-up', symbol: '/', fromFret: 3 }] },
      { fret: 3, techniques: [{ type: 'slide-down', symbol: '\\', fromFret: 5 }] },
      { fret: 7, techniques: [{ type: 'bend', symbol: 'b', targetFret: 9 }] },
      { fret: -1, techniques: [{ type: 'mute', symbol: 'x' }] },
      { fret: 5, techniques: [{ type: 'ghost-note', symbol: '()' }] },
      { fret: 5, techniques: [{ type: 'vibrato', symbol: '~' }] },
      { fret: 12, techniques: [{ type: 'natural-harmonic', symbol: '<>' }] },
      { fret: 12, techniques: [{ type: 'tapping', symbol: 'T' }] },
    ]);
  });

  it('reads trills back the way Guitar Pro imports write them', () => {
    const lines = ['e|---5tr7-T12-5--|', ...['B', 'G', 'D', 'A', 'E'].map((name) => `${name}|--------------|`)];
    const { notes } = parseAsciiTab(lines.join('\n'), 'trill.tab').tracks[0];
    expect(notes.map(({ fret, techniques }) => [fret, techniques])).toEqual([
      [5, [{ type: 'trill', symbol: 'tr', targetFret: 7 }]],
      [12, [{ type: 'tapping', symbol: 'T' }]],
      [5, undefined],
    ]);
  });

  it('detects common tempo markings', () => {
    expect(parseAsciiTab('BPM 90\n' + standardBlock, 'a.txt').tempo).toEqual({
      bpm: 90,
      source: 'detected',
    });
    expect(parseAsciiTab('q = 140\n' + standardBlock, 'b.txt').tempo).toEqual({
      bpm: 140,
      source: 'detected',
    });
    expect(parseAsciiTab('120 bpm\n' + standardBlock, 'c.txt').tempo).toEqual({
      bpm: 120,
      source: 'detected',
    });
  });

  it('uses a quarter-note duration when no explicit note length exists', () => {
    const parsed = parseAsciiTab('BPM 60\n' + standardBlock, 'quarter-fallback.txt');

    expect(parsed.tracks[0].notes[0].durationMs).toBe(1000);
  });

  it('preserves non-tab text and finds multiple tab blocks', () => {
    const text = ['Intro lyric', standardBlock, '', 'Chorus', standardBlock].join('\n');

    const parsed = parseAsciiTab(text, 'song.txt');

    expect(parsed.supplementalText).toBe('Intro lyric\n\nChorus');
    expect(parsed.tabText).toBe([standardBlock, '', standardBlock].join('\n'));
    expect(parsed.flippedTabText).not.toContain('Intro lyric');
    expect(parsed.flippedTabText).not.toContain('Chorus');
    expect(parsed.tracks[0].notes[0]).toMatchObject({ sourceLine: 0, sourceColumn: 4, fret: 0 });
    expect(parsed.blocks).toHaveLength(2);
    const firstMeasureTimes = parsed.tracks[0].notes.filter((note) => note.measure === 1).map((note) => note.startMs);
    const secondMeasureTimes = parsed.tracks[0].notes.filter((note) => note.measure === 2).map((note) => note.startMs);
    expect(secondMeasureTimes).not.toHaveLength(0);
    expect(Math.min(...secondMeasureTimes)).toBeGreaterThan(Math.max(...firstMeasureTimes));
  });

  it('infers measure and beat positions from shared ASCII barlines', () => {
    const twoBars = [
      'e|--0--|--3--|',
      'B|-----|--1--|',
      'G|-----|-----|',
      'D|-----|-----|',
      'A|-----|-----|',
      'E|-----|-----|',
    ].join('\n');

    const parsed = parseAsciiTab(twoBars, 'two-bars.tab');

    expect(parsed.tracks[0].notes.map((note) => note.measure)).toEqual([1, 2, 2]);
    expect(parsed.tracks[0].notes.every((note) => (note.beat ?? 0) >= 1 && (note.beat ?? 0) <= 4)).toBe(true);
  });

  it('extracts chord-shape lines from imported text', () => {
    const text = ['C x32010', 'Am x02210', '', standardBlock].join('\n');

    const parsed = parseAsciiTab(text, 'song.txt');

    expect(parsed.chordDiagrams).toEqual([
      {
        name: 'C',
        frets: [null, 3, 2, 0, 1, 0],
      },
      {
        name: 'Am',
        frets: [null, 0, 2, 2, 1, 0],
      },
    ]);
  });

  it('warns when no valid six-line tab block exists', () => {
    const parsed = parseAsciiTab('e|--0--|\nB|--1--|\nG|--0--|', 'partial.txt');

    expect(parsed.blocks).toHaveLength(0);
    expect(parsed.tracks[0].notes).toHaveLength(0);
    expect(parsed.warnings).toContain('No valid six-string tab block was found.');
  });

  it('rejects prose lines that merely end with a tab-like character', () => {
    const prose = [
      'E| This is a sentence ending in a period.',
      'B| Another prose line ending in s',
      'G| Not really a guitar tab ',
      'D| More words ending with h',
      'A| Still prose ending with p',
      'E| Final sentence ending in 0',
    ].join('\n');

    const parsed = parseAsciiTab(prose, 'prose.txt');
    expect(parsed.blocks).toHaveLength(0);
    expect(parsed.tracks[0].notes).toHaveLength(0);
  });

  it('numbers measures starting at 1 when a tab begins with a double barline', () => {
    const doubleBar = [
      'e||--0--|--3--|',
      'B||-----|-----|',
      'G||-----|-----|',
      'D||-----|-----|',
      'A||-----|-----|',
      'E||-----|-----|',
    ].join('\n');

    const parsed = parseAsciiTab(doubleBar, 'double-bar.tab');
    expect(parsed.tracks[0].notes.map((note) => note.measure)).toEqual([1, 2]);
  });
});

describe('parseAsciiTab regressions', () => {
  it('gives different tabs of the same length different ids', () => {
    const first = parseAsciiTab(block('-0--|'), 'Pasted tab.txt');
    const second = parseAsciiTab(block('-7--|'), 'Pasted tab.txt');

    expect(createLegacyAsciiTabId('Pasted tab.txt', block('-0--|')))
      .toBe(createLegacyAsciiTabId('Pasted tab.txt', block('-7--|')));
    expect(first.id).not.toBe(second.id);
    expect(parseAsciiTab(block('-0--|').replaceAll('\n', '\r\n'), 'Pasted tab.txt').id).toBe(first.id);
  });

  it.each(['-7b9r7-|', '-5=---|', '*-5---|', '-5^7--|', '-5v---|', '-5H7--|', '-5--PM|'])(
    'keeps a block that contains unusual notation: %s',
    (body) => {
      const parsed = parseAsciiTab([block('-5---|'), '', block(body), '', block('-5---|')].join('\n'), 'song.txt');
      expect(parsed.blocks).toHaveLength(3);
    },
  );

  it.each(['-7b9r7--5-|', '-7b9r7b9--5-|', '-7b8½r7b8½--5-|'])('does not pluck the fret of a bend release in %s', (body) => {
    const { notes } = parseAsciiTab(block(body), 'song.txt').tracks[0];
    expect(notes.map((note) => note.fret)).toEqual([7, 5]);
    expect(notes[0].techniques?.[0].targetFret).toBe(body.includes('½') ? 8.5 : 9);
  });

  it('warns about tab sections it cannot read', () => {
    const partial = 'e|--0--|\nB|--1--|\nG|--0--|\nD|--0--|';
    const parsed = parseAsciiTab([block('-5---|'), '', partial].join('\n'), 'song.txt');
    expect(parsed.warnings).toContain('Skipped 1 tab section without six readable string lines.');
  });

  it('ignores repeat text after the closing barline', () => {
    const parsed = parseAsciiTab([block('-5---| x2'), '', block('-7---|')].join('\n'), 'song.txt');
    expect(parsed.tracks[0].notes.map((note) => [note.fret, note.measure])).toEqual([[5, 1], [7, 2]]);
  });

  it('does not count double barlines as measures', () => {
    const body = '-1-||-2-|-3-|';
    const parsed = parseAsciiTab([block(body), '', block(body)].join('\n'), 'song.txt');
    expect(parsed.tracks[0].notes.map((note) => note.measure)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('drops the lowest string of a seven-string tab in either direction, with a warning', () => {
    const highFirst = [block('-5---|'), 'B|-3---|'].join('\n');
    const lowFirst = highFirst.split('\n').reverse().join('\n');

    [highFirst, lowFirst].forEach((text) => {
      const parsed = parseAsciiTab(text, 'seven.txt');
      expect(parsed.tracks[0].notes.map((note) => [note.string, note.fret])).toEqual([[1, 5]]);
      expect(parsed.warnings).toContain('Seven-string tabs are not supported. The lowest string was left out.');
    });
  });

  it.each([
    ['Tempo: 90', 90],
    ['BPM: 140', 140],
    ['BPM=140', 140],
    ['Tempo 100', 100],
    ['♩ = 72', 72],
    ['Tempo: 100 BPM', 100],
  ])('detects the tempo in "%s"', (line, bpm) => {
    expect(parseAsciiTab(`${line}\n${standardBlock}`, 'song.txt').tempo).toEqual({ bpm, source: 'detected' });
  });
});

describe('flipAsciiTabBlocks', () => {
  it('flips only valid six-line tab blocks while preserving surrounding text', () => {
    const text = ['Title line', standardBlock, 'Sing this line'].join('\n');

    expect(flipAsciiTabBlocks(text)).toBe(
      [
        'Title line',
        'E|-----------|',
        'A|-----------|',
        'D|-----------|',
        'G|-----------|',
        'B|--1--3--5--|',
        'e|--0--3--5--|',
        'Sing this line',
      ].join('\n'),
    );
  });

  it('leaves invalid partial tab blocks unchanged', () => {
    const partial = 'e|--0--|\nB|--1--|\nG|--0--|';

    expect(flipAsciiTabBlocks(partial)).toBe(partial);
  });

  it('flips already low-E-first blocks back to normal order', () => {
    const flipped = [
      'E|-----------|',
      'A|-----------|',
      'D|-----------|',
      'G|-----------|',
      'B|--1--3--5--|',
      'e|--0--3--5--|',
    ].join('\n');

    expect(flipAsciiTabBlocks(flipped)).toBe(standardBlock);
  });
});
