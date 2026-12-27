import * as alphaTab from '@coderline/alphatab';
import { getTrillCurve } from '../../utils/pitchCurves';
import { describe, expect, it } from 'vitest';
import { parseAsciiTab } from '../../parsing/asciiTab';
import { buildExportTabText } from '../../utils/tabExport';
import { getTechniqueHints } from '../../utils/tabTechniques';
import { BinaryReader } from './binaryReader';
import {
  detectGuitarProVersion,
  isSupportedGuitarProFile,
  parseGuitarProTab,
  parseGuitarProTrackChoices,
} from './guitarProImporter';
import {
  buildAlphaTabGpBuffer,
  buildSyntheticGuitarProBinary,
  createSyntheticAlphaTabGpBuffer,
  createSyntheticGp3MultiTrackBuffer,
  createSyntheticGp4MultiTrackBuffer,
  createSyntheticGp4SingleTrackBuffer,
  type GpFileLengths,
  type SyntheticGpBeatSpec,
  type SyntheticGpNoteSpec,
  type SyntheticGpTrackSpec,
} from './syntheticGuitarProFixtures';

describe('guitarProImporter', () => {
  it('detects supported file extensions', () => {
    expect(isSupportedGuitarProFile('song.gp3')).toBe(true);
    expect(isSupportedGuitarProFile('song.GP4')).toBe(true);
    expect(isSupportedGuitarProFile('song.gp5')).toBe(true);
    expect(isSupportedGuitarProFile('song.gpx')).toBe(true);
    expect(isSupportedGuitarProFile('song.gp')).toBe(true);
    expect(isSupportedGuitarProFile('song.txt')).toBe(false);
  });

  it('detects GP3 and GP4 versions from binary headers', () => {
    expect(detectGuitarProVersion(createSyntheticGp3MultiTrackBuffer())).toEqual({
      extension: 'gp3',
      label: 'FICHIER GUITAR PRO v3.00',
      versionCode: 0,
    });
    expect(detectGuitarProVersion(createSyntheticGp4SingleTrackBuffer())?.extension).toBe('gp4');
  });

  it('rejects unsupported binary input', async () => {
    expect(detectGuitarProVersion(new TextEncoder().encode('not guitar pro').buffer)).toBeNull();
    await expect(parseGuitarProTab(new TextEncoder().encode('not guitar pro').buffer, 'bad.gp4')).rejects.toThrow(
      /Unsupported Guitar Pro version/,
    );
  });

  it('imports a synthetic GP3 file into the TabRebel tab model', async () => {
    const tab = await parseGuitarProTab(
      createSyntheticGp3MultiTrackBuffer(),
      'synthetic_suite.gp3',
    );

    expect(tab.sourceFormat).toBe('guitar-pro');
    expect(tab.sourceFileName).toBe('synthetic_suite.gp3');
    expect(tab.tempo.bpm).toBe(112);
    expect(tab.timeSignatures).toEqual([
      { measure: 1, numerator: 4, denominator: 4 },
      { measure: 2, numerator: 3, denominator: 4 },
    ]);
    expect(tab.tracks[0].stringCount).toBe(6);
    expect(tab.tracks[0].notes).toHaveLength(8);
    expect(tab.tabText).toContain('|');
    expect(tab.flippedTabText).not.toBe(tab.tabText);
  });

  it('imports a synthetic GP4 file with its muted notes', async () => {
    const tab = await parseGuitarProTab(
      createSyntheticGp4SingleTrackBuffer(10),
      'synthetic_study.gp4',
    );

    expect(tab.sourceFormat).toBe('guitar-pro');
    expect(tab.tempo).toEqual({ bpm: 124, source: 'imported' });
    expect(tab.timeSignatures?.[0]?.measure).toBe(1);
    // 10 measures of 5 pitched notes and 1 muted note
    expect(tab.tracks[0].notes).toHaveLength(60);
    expect(tab.tracks[0].notes[2]).toMatchObject({
      fret: -1,
      techniques: [{ type: 'mute', symbol: 'x' }],
    });
    expect(tab.tabText.split('\n')[3].replace(/[^x]/g, '')).toBe('x'.repeat(10));
    expect(tab.tracks[0].notes[0].sourceLine).toBeGreaterThanOrEqual(0);
    expect(tab.tracks[0].notes[0].sourceColumn).toBeGreaterThanOrEqual(0);
  });

  it('returns only compatible GP3 guitar tracks in source order', async () => {
    const choices = await parseGuitarProTrackChoices(
      createSyntheticGp3MultiTrackBuffer(),
      'synthetic_suite.gp3',
    );

    expect(choices.map((choice) => [choice.sourceTrackNumber, choice.name])).toEqual([
      [1, 'Guitar 1 Lead'],
      [2, 'Guitar 2'],
    ]);
    expect(choices.map((choice) => choice.name)).not.toEqual(
      expect.arrayContaining(['Bass', 'Synth Pad']),
    );
    expect(choices[0].tab.warnings).toContain(
      'Skipped 2 incompatible track(s); tracks must use a General MIDI guitar instrument, six strings, and contain notes.',
    );
  });

  it('builds distinct, ready-to-use choices for every compatible GP4 guitar track', async () => {
    const choices = await parseGuitarProTrackChoices(
      createSyntheticGp4MultiTrackBuffer(),
      'synthetic-multitrack.gp4',
    );

    expect(choices.map((choice) => [choice.sourceTrackNumber, choice.name])).toEqual([
      [1, 'Rhythm Guitar'],
      [2, 'Harmonics'],
      [3, 'Support Arrangement'],
    ]);
    expect(choices.map((choice) => choice.noteCount)).toEqual([16, 8, 12]);
    expect(new Set(choices.map((choice) => choice.id)).size).toBe(3);
    expect(new Set(choices.map((choice) => choice.tab.id)).size).toBe(3);
    choices.forEach((choice) => {
      expect(choice.tuning).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
      expect(choice.tab.tracks).toHaveLength(1);
      expect(choice.tab.tracks[0].name).toBe(choice.name);
      expect(choice.tab.tracks[0].notes).toHaveLength(choice.noteCount);
      expect(choice.tab.tabText).toContain('|');
      expect(choice.tab.flippedTabText).not.toBe(choice.tab.tabText);
    });
    expect(choices[0].tab.warnings).toContain(
      'Skipped 2 incompatible track(s); tracks must use a General MIDI guitar instrument, six strings, and contain notes.',
    );
  });

  it('keeps parseGuitarProTab as a first-choice compatibility wrapper', async () => {
    const buffer = createSyntheticGp4MultiTrackBuffer();
    const choices = await parseGuitarProTrackChoices(buffer, 'synthetic-multitrack.gp4');
    const tab = await parseGuitarProTab(buffer, 'synthetic-multitrack.gp4');

    expect(tab.id).toBe(choices[0].tab.id);
    expect(tab.tracks[0].name).toBe('Rhythm Guitar');
  });

  it('aligns rendered tab string columns when tuning includes accidentals', async () => {
    const buffer = buildSyntheticGuitarProBinary({
      version: 'gp4',
      title: 'Half Step Down',
      tempo: 120,
      tracks: [
        {
          name: 'Eb Guitar',
          program: 27,
          tuning: [63, 58, 54, 49, 44, 39], // Eb Bb F# C# G# Eb
          measures: [[{ notes: [{ string: 1, fret: 0 }, { string: 6, fret: 0 }] }]],
        },
      ],
    });
    const tab = await parseGuitarProTab(buffer, 'eb-tuning.gp4');
    const barPositions = tab.tabText.split('\n').map((line) => line.indexOf('|'));

    expect(new Set(barPositions).size).toBe(1);
  });

  it('imports alphaTab-backed GP, GPX, and GP5 files into the TabRebel tab model', async () => {
    for (const [fileName, tempo] of [
      ['synthetic_study.gp', 105],
      ['synthetic_study.gpx', 120],
      ['synthetic_study.gp5', 128],
    ] as const) {
      const tab = await parseGuitarProTab(createSyntheticAlphaTabGpBuffer(tempo), fileName);

      expect(tab.sourceFormat).toBe('guitar-pro');
      expect(tab.sourceFileName).toBe(fileName);
      expect(tab.tempo.bpm).toBe(tempo);
      expect(tab.timeSignatures?.[0]?.measure).toBe(1);
      expect(tab.tracks[0].stringCount).toBe(6);
      expect(tab.tracks[0].notes.length).toBeGreaterThan(0);
      expect(tab.tabText).toContain('|');
      expect(tab.flippedTabText).not.toBe(tab.tabText);
      expect(tab.supplementalText).toContain('Format: Guitar Pro');
    }
  });

  describe('timing', () => {
    const starts = (tab: Awaited<ReturnType<typeof parseGuitarProTab>>) => (
      tab.tracks[0].notes.map((note) => [note.fret, note.startMs, note.durationMs])
    );
    const parseGp4 = (measures: SyntheticGpBeatSpec[][], extra: Partial<SyntheticGpTrackSpec> = {}) => (
      parseGuitarProTab(buildSyntheticGuitarProBinary({
        version: 'gp4',
        title: 'Timing',
        tempo: 120,
        tracks: [{ name: 'Guitar', program: 27, measures, ...extra }],
      }), 'timing.gp4')
    );
    const parseTex = (body: string, header = '') => parseGuitarProTab(
      buildAlphaTabGpBuffer(`\\tempo 120\n\\instrument 25\n${header}\n.\n${body}`),
      'timing.gp',
    );

    it('applies a GP4 tempo change to every track from that beat on', async () => {
      const choices = await parseGuitarProTrackChoices(buildSyntheticGuitarProBinary({
        version: 'gp4',
        title: 'Tempo change',
        tempo: 120,
        tracks: [
          {
            name: 'First',
            program: 27,
            measures: [[
              { notes: [{ string: 1, fret: 1 }] },
              { notes: [{ string: 1, fret: 2 }] },
              { notes: [{ string: 1, fret: 3 }], tempoChange: 60 },
              { notes: [{ string: 1, fret: 4 }] },
            ]],
          },
          { name: 'Second', program: 27, measures: [[1, 2, 3, 4].map((fret) => ({ notes: [{ string: 1, fret }] }))] },
        ],
      }), 'tempo.gp4');

      choices.forEach(({ tab }) => {
        expect(starts(tab)).toEqual([[1, 0, 500], [2, 500, 500], [3, 1000, 1000], [4, 2000, 1000]]);
        expect(tab.tempo.bpm).toBe(120);
        expect(tab.tempoChanges).toEqual([{ startMs: 0, bpm: 120 }, { startMs: 1000, bpm: 60 }]);
      });
    });

    it('applies tempo changes from newer Guitar Pro formats', async () => {
      const tab = await parseTex('1.1.4 2.1 3.1 4.1 | \\tempo 60 5.1.4 6.1 7.1 8.1');
      expect(starts(tab).slice(3, 6)).toEqual([[4, 1500, 500], [5, 2000, 1000], [6, 3000, 1000]]);
      expect(tab.tempoChanges).toHaveLength(2);
    });

    it('does not accumulate rounding error over many beats', async () => {
      const measures = Array.from({ length: 50 }, () => (
        Array.from({ length: 4 }, () => ({ notes: [{ string: 1 as const, fret: 5 }] }))
      ));
      const tab = await parseGuitarProTab(buildSyntheticGuitarProBinary({
        version: 'gp3', title: 'Drift', tempo: 130, tracks: [{ name: 'Guitar', program: 27, measures }],
      }), 'drift.gp3');
      expect(tab.tracks[0].notes[199].startMs).toBe(Math.round((199 * 60_000) / 130));
    });

    it('extends tied notes instead of plucking them again', async () => {
      const gp4 = await parseGp4([[
        { notes: [{ string: 1, fret: 5 }] },
        { notes: [{ string: 1, fret: 0, tied: true }] },
        { notes: [{ string: 1, fret: 7 }] },
        { notes: [{ string: 2, fret: 0, tied: true }] },
      ]]);
      expect(starts(gp4)).toEqual([[5, 0, 1000], [7, 1000, 500]]);

      const gp = await parseTex('5.1.2 -.1.2 | 7.1.1');
      expect(starts(gp)).toEqual([[5, 0, 2000], [7, 2000, 2000]]);
    });

    it('keeps rests as gaps between notes', async () => {
      expect(starts(await parseTex('5.1.4 r.4 r.4 7.1.4'))).toEqual([[5, 0, 500], [7, 1500, 500]]);
    });

    it('imports the capo', async () => {
      const gp4 = await parseGp4([[{ notes: [{ string: 1, fret: 5 }] }]], { capo: 3 });
      expect(gp4.tracks[0].capo).toBe(3);
      expect((await parseTex('5.1.1', '\\capo 2')).tracks[0].capo).toBe(2);
      expect((await parseTex('5.1.1')).tracks[0].capo).toBeUndefined();
    });

    it('draws a barline for every measure, including empty ones', async () => {
      const tab = await parseTex('1.1.4 2.1 3.1 4.1 | r.1 | 5.1.1');
      const lines = tab.tabText.split('\n');
      expect(new Set(lines.map((line) => [...line].flatMap((char, index) => char === '|' ? [index] : []).join())).size).toBe(1);
      expect([...lines[0]].filter((char) => char === '|')).toHaveLength(4);
      tab.tracks[0].notes.forEach((note) => {
        expect(lines[note.sourceLine][note.sourceColumn]).toBe(String(note.fret));
      });
    });
  });

  describe('repeats', () => {
    const bar = (fret: number): SyntheticGpBeatSpec[] => [{ notes: [{ string: 1, fret }] }];
    const parseBars = (
      version: 'gp3' | 'gp4',
      barCount: number,
      repeats: NonNullable<Parameters<typeof buildSyntheticGuitarProBinary>[0]['repeats']>,
    ) => {
      const buffer = buildSyntheticGuitarProBinary({
        version,
        title: 'Repeats',
        repeats,
        tracks: [{ name: 'Guitar', program: 27, measures: Array.from({ length: barCount }, (_, index) => bar(index + 1)) }],
      });
      return { buffer, tab: parseGuitarProTab(buffer, `repeats.${version}`) };
    };
    const cases = [
      { name: 'a section', bars: 4, repeats: [{ measure: 2, start: true }, { measure: 3, extraPasses: 1 }], order: [1, 2, 3, 2, 3, 4] },
      { name: 'a missing start sign', bars: 3, repeats: [{ measure: 2, extraPasses: 2 }], order: [1, 2, 1, 2, 1, 2, 3] },
      {
        name: 'first and second endings',
        bars: 4,
        repeats: [{ measure: 1, start: true }, { measure: 2, extraPasses: 1, lastEndingPass: 1 }, { measure: 3, lastEndingPass: 2 }],
        order: [1, 2, 1, 3, 4],
      },
      {
        name: 'an ending shared by two passes',
        bars: 4,
        repeats: [{ measure: 1, start: true }, { measure: 2, extraPasses: 2, lastEndingPass: 2 }, { measure: 3, lastEndingPass: 3 }],
        order: [1, 2, 1, 2, 1, 3, 4],
      },
      {
        name: 'two sections with their own endings',
        bars: 6,
        repeats: [
          { measure: 1, start: true }, { measure: 2, extraPasses: 1, lastEndingPass: 1 }, { measure: 3, lastEndingPass: 2 },
          { measure: 4, start: true }, { measure: 5, extraPasses: 1, lastEndingPass: 1 }, { measure: 6, lastEndingPass: 2 },
        ],
        order: [1, 2, 1, 3, 4, 5, 4, 6],
      },
    ];

    it.each(cases.flatMap((entry) => [{ ...entry, version: 'gp3' as const }, { ...entry, version: 'gp4' as const }]))(
      'reads $name from $version the way alphaTab does',
      async ({ version, bars, repeats, order }) => {
        const { buffer, tab } = parseBars(version, bars, repeats);
        expect((await tab).playOrder?.measures).toEqual(order);

        const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buffer));
        const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(new alphaTab.midi.MidiFile());
        const generator = new alphaTab.midi.MidiFileGenerator(score, new alphaTab.Settings(), handler);
        generator.generate();
        expect(generator.tickLookup.masterBars.map((played) => played.masterBar.index + 1)).toEqual(order);
      },
    );

    it('keeps each printed bar once, with its times and repeat signs', async () => {
      const tab = await parseBars('gp4', 3, [{ measure: 2, start: true, extraPasses: 1 }]).tab;
      expect(tab.playOrder).toEqual({ measures: [1, 2, 2, 3], measureStartsMs: [0, 500, 1000, 1500] });
      expect(tab.tracks[0].notes.map((note) => note.fret)).toEqual([1, 2, 3]);
      expect(tab.tabText.split('\n')).toEqual([
        'e|---1---|---2---|---3---|',
        'B|-------|-------|-------|',
        'G|-------|*-----*|-------|',
        'D|-------|*-----*|-------|',
        'A|-------|-------|-------|',
        'E|-------|-------|-------|',
      ]);
    });

    it.each(cases)('exports $name so that it plays the same as an ASCII tab', async ({ bars, repeats, order }) => {
      const tab = await parseBars('gp4', bars, repeats).tab;
      (['normal', 'tabrebel'] as const).forEach((view) => {
        expect(parseAsciiTab(buildExportTabText(tab, view), 'song.txt').playOrder?.measures).toEqual(order);
      });
    });

    it('marks endings and counts above two', async () => {
      const { repeatMarks } = await parseBars('gp4', cases[3].bars, cases[3].repeats).tab;
      expect(repeatMarks).toEqual([{ bar: 2, count: 3, passes: [1, 2] }, { bar: 3, passes: [3] }]);
      expect((await parseBars('gp4', cases[0].bars, cases[0].repeats).tab).repeatMarks).toBeUndefined();
    });

    it('leaves the order out for songs that play straight through', async () => {
      expect((await parseBars('gp4', 2, []).tab).playOrder).toBeUndefined();
      expect((await parseBars('gp4', 2, [{ measure: 1, start: true }]).tab).playOrder).toBeUndefined();
    });

    it('reads endings and D.C. jumps from newer formats', async () => {
      const parse = (tex: string) => parseGuitarProTab(
        buildAlphaTabGpBuffer(['\\tempo 120', '\\instrument 25', '.', tex].join('\n')),
        'repeats.gp',
      );
      const endings = await parse('\\ro 1.1.1 | \\ae 1 \\rc 2 2.1.1 | \\ae 2 3.1.1');
      expect(endings.playOrder).toEqual({ measures: [1, 2, 1, 3], measureStartsMs: [0, 2000, 4000, 6000] });
      const daCapo = await parse('1.1.1 | \\jump fine 2.1.1 | \\jump DaCapoAlFine 3.1.1');
      expect(daCapo.playOrder?.measures).toEqual([1, 2, 3, 1, 2]);
    });
  });

  describe('techniques', () => {
    type Riff = Array<Omit<SyntheticGpNoteSpec, 'string'>>;
    const buildRiff = (version: 'gp3' | 'gp4', riff: Riff) => buildSyntheticGuitarProBinary({
      version,
      title: 'Techniques',
      tracks: [{ name: 'Guitar', program: 27, measures: [riff.map((note) => ({ notes: [{ string: 1, ...note }] }))] }],
    });
    const topLine = (tab: Awaited<ReturnType<typeof parseGuitarProTab>>) => tab.tabText.split('\n')[0];
    const parseTex = (body: string, lengths?: GpFileLengths) => parseGuitarProTab(
      buildAlphaTabGpBuffer(`\\tempo 120\n\\instrument 25\n.\n${body}`, lengths),
      'techniques.gp',
    );
    const fullBend: SyntheticGpNoteSpec['bend'] = [[0, 0], [30, 100], [60, 100]];

    const shared: Array<{ name: string; riff: Riff; line: string }> = [
      { name: 'hammer-ons and pull-offs', riff: [{ fret: 5, hammerPull: true }, { fret: 7, hammerPull: true }, { fret: 5 }], line: 'e|---5--h7--p5---|' },
      { name: 'slides to the next note', riff: [{ fret: 5, slide: 1 }, { fret: 12, slide: 1 }, { fret: 7 }], line: 'e|---5--/12-\\7---|' },
      { name: 'a bend', riff: [{ fret: 12, bend: fullBend }, { fret: 5 }], line: 'e|---12b14-5---|' },
      { name: 'a bend and release', riff: [{ fret: 7, bend: [[0, 0], [20, 100], [40, 100], [60, 0]] }, { fret: 5 }], line: 'e|---7b9r7-5---|' },
      { name: 'a bend held at full height from the start', riff: [{ fret: 7, bend: [[0, 100], [60, 100]] }], line: 'e|---7b9-|' },
      { name: 'a quarter-tone bend', riff: [{ fret: 7, bend: [[0, 0], [60, 25]] }], line: 'e|---7b7½-|' },
      { name: 'a bend that is released and bent again', riff: [{ fret: 7, bend: [[0, 100], [30, 0], [60, 100]] }, { fret: 5 }], line: 'e|---7b9r7b9-5---|' },
      { name: 'a bend that is partly released and bent again', riff: [{ fret: 7, bend: [[0, 100], [30, 50], [60, 100]] }], line: 'e|---7b9r8b9-|' },
      { name: 'two bends on one note', riff: [{ fret: 7, bend: [[0, 0], [20, 100], [40, 0], [60, 50]] }], line: 'e|---7b9r7b8-|' },
      { name: 'a bend in two steps', riff: [{ fret: 7, bend: [[0, 0], [20, 50], [40, 50], [60, 100]] }], line: 'e|---7b9-|' },
      { name: 'a bend that is released and bent again on tied notes', riff: [{ fret: 7, bend: fullBend }, { fret: 0, tied: true, bend: [[0, 100], [60, 0]] }, { fret: 0, tied: true, bend: fullBend }], line: 'e|---7b9r7b9-|' },
      { name: 'a bend released on a tied note', riff: [{ fret: 7, bend: fullBend }, { fret: 0, tied: true, bend: [[0, 100], [60, 0]] }], line: 'e|---7b9r7-|' },
      { name: 'a hammer-on that starts on a tied note', riff: [{ fret: 5 }, { fret: 0, tied: true, hammerPull: true }, { fret: 7 }], line: 'e|---5--h7---|' },
      { name: 'a mark that leads to the same fret', riff: [{ fret: 5, hammerPull: true }, { fret: 5 }], line: 'e|---5---5---|' },
      { name: 'vibrato', riff: [{ fret: 7, vibrato: true }, { fret: 5 }], line: 'e|---7~--5---|' },
      { name: 'vibrato at the top of a bend', riff: [{ fret: 7, bend: fullBend, vibrato: true }], line: 'e|---7b9~-|' },
      { name: 'vibrato on a tied note', riff: [{ fret: 7 }, { fret: 0, tied: true, vibrato: true }], line: 'e|---7~--|' },
      { name: 'natural harmonics', riff: [{ fret: 12, harmonic: 1 }, { fret: 7, harmonic: 1 }, { fret: 5 }], line: 'e|---<12>-<7>--5---|' },
      { name: 'an artificial harmonic', riff: [{ fret: 12, harmonic: 22 }], line: 'e|---[12]-|' },
      { name: 'a slide to a bent harmonic with vibrato', riff: [{ fret: 5, slide: 1 }, { fret: 12, harmonic: 22, bend: fullBend, vibrato: true }], line: 'e|---5--/[12]b14~-|' },
      { name: 'a muted note with a harmonic mark', riff: [{ fret: 0, dead: true, harmonic: 1, vibrato: true }, { fret: 5 }], line: 'e|---x---5---|' },
      { name: 'tapping', riff: [{ fret: 12, tap: true }, { fret: 5 }], line: 'e|--T12--5---|' },
      { name: 'a tapped note pulled off to the next', riff: [{ fret: 5, hammerPull: true }, { fret: 12, tap: true, hammerPull: true }, { fret: 5 }], line: 'e|---5--T12-p5---|' },
      { name: 'a slide to a tapped harmonic', riff: [{ fret: 5, slide: 1 }, { fret: 12, tap: true, harmonic: 22 }], line: 'e|---5--/T[12]-|' },
      { name: 'a mark that leads to a muted note', riff: [{ fret: 5, hammerPull: true }, { fret: 0, dead: true }], line: 'e|---5---x---|' },
    ];
    const gp4Only: typeof shared = [
      { name: 'a legato slide', riff: [{ fret: 5, slide: 2 }, { fret: 7 }], line: 'e|---5--/7---|' },
      { name: 'slides out', riff: [{ fret: 9, slide: 3 }, { fret: 9, slide: 4 }], line: 'e|---9\\--9/--|' },
      { name: 'pinch, tap, and semi harmonics', riff: [{ fret: 5, harmonic: 4 }, { fret: 5, harmonic: 3 }, { fret: 5, harmonic: 5 }], line: 'e|---[5]--[5]--[5]--|' },
      { name: 'artificial harmonics touched 5 and 7 frets up', riff: [{ fret: 3, harmonic: 15 }, { fret: 3, harmonic: 17 }], line: 'e|---[3]--[3]--|' },
      { name: 'palm muting', riff: [{ fret: 5, palmMute: true }, { fret: 0, tied: true }, { fret: 7 }], line: 'e|---5---7---|' },
      { name: 'trills', riff: [{ fret: 5, trill: [7, 1] }, { fret: 7, trill: [5, 3], vibrato: true }], line: 'e|---5tr7-7tr5~-|' },
      { name: 'a trill to its own fret', riff: [{ fret: 5, trill: [5, 2] }], line: 'e|---5---|' },
      { name: 'a muted note with other marks', riff: [{ fret: 0, dead: true, palmMute: true, trill: [7, 1], tap: true }, { fret: 5 }], line: 'e|---x---5---|' },
      { name: 'slides in', riff: [{ fret: 9, slide: -1 }, { fret: 9, slide: -2 }], line: 'e|--/9--\\9---|' },
    ];

    it.each([
      ...shared.flatMap((entry) => [{ ...entry, version: 'gp3' as const }, { ...entry, version: 'gp4' as const }]),
      ...gp4Only.map((entry) => ({ ...entry, version: 'gp4' as const })),
    ])('reads $name from $version the way alphaTab does', async ({ version, riff, line }) => {
      const buffer = buildRiff(version, riff);
      const tab = await parseGuitarProTab(buffer, `techniques.${version}`);
      expect(topLine(tab)).toBe(line);
      // Any alphaTab extension sends the same bytes through alphaTab's own reader.
      const reference = await parseGuitarProTab(buffer, 'techniques.gp5');
      expect(topLine(reference)).toBe(line);
      const withoutCurves = (value: typeof tab) => value.tracks[0].notes.map(({ pitchCurve: _curve, ...note }) => note);
      expect(withoutCurves(tab)).toEqual(withoutCurves(reference));
      // alphaTab drops the middle points of simple bends, which say when the bend arrives.
      tab.tracks[0].notes.forEach((note, index) => {
        const expected = reference.tracks[0].notes[index].pitchCurve;
        expect(Boolean(note.pitchCurve)).toBe(Boolean(expected));
        expect(note.pitchCurve ?? []).toEqual(expect.arrayContaining(expected ?? []));
      });
      expect(tab.tabText).toBe(reference.tabText);
      expect(tab.flippedTabText.split('\n')[5]).toBe(line);
    });

    it('keeps the pitch movement of bends and slides out', async () => {
      const riff: Riff = [
        { fret: 7, bend: fullBend },
        { fret: 0, tied: true, bend: [[0, 100], [60, 0]] },
        { fret: 3, slide: 3 },
      ];
      const [bend, slide] = (await parseGuitarProTab(buildRiff('gp4', riff), 'curve.gp4')).tracks[0].notes;
      expect(bend.techniques).toEqual([{ type: 'bend', symbol: 'b', targetFret: 9 }]);
      expect(bend.pitchCurve?.[0]).toEqual([0, 0]);
      expect(bend.pitchCurve).toContainEqual([0.5, 2]);
      expect(bend.pitchCurve?.at(-1)).toEqual([1, 0]);
      // The slide stops at the open string.
      expect(slide.pitchCurve).toEqual([[0.75, 0], [1, -3]]);
    });

    it.each(['gp3', 'gp4'] as const)('pitches natural harmonics on every fret of a %s file like alphaTab', async (version) => {
      const buffer = buildRiff(version, Array.from({ length: 24 }, (_, index) => ({ fret: index + 1, harmonic: 1 })));
      const { notes } = (await parseGuitarProTab(buffer, `naturals.${version}`)).tracks[0];
      const reference = (await parseGuitarProTab(buffer, 'naturals.gp5')).tracks[0].notes;
      expect(notes).toEqual(reference);
      const sounding = [5, 7, 12, 19].map((fret) => fret + (notes[fret - 1].techniques?.[0].semitones ?? 0));
      expect(sounding).toEqual([24, 19, 12, 19]);
    });

    it('plays GP3 artificial harmonics an octave up, whatever their fret', async () => {
      const tab = await parseGuitarProTab(buildRiff('gp3', [{ fret: 3, harmonic: 22 }]), 'artificial.gp3');
      expect(tab.tracks[0].notes[0].techniques).toEqual([{ type: 'artificial-harmonic', symbol: '[]', semitones: 12 }]);
    });

    it.each(['gp3', 'gp4'] as const)('reads tremolo bar vibrato for every note of a %s beat', async (version) => {
      const buffer = buildSyntheticGuitarProBinary({
        version,
        title: 'Bar vibrato',
        tracks: [{
          name: 'Guitar',
          program: 27,
          measures: [[{ barVibrato: true, notes: [{ string: 1, fret: 5 }, { string: 2, fret: 5 }] }, { notes: [{ string: 1, fret: 7 }] }]],
        }],
      });
      const tab = await parseGuitarProTab(buffer, `bar.${version}`);
      expect(tab.tracks[0].notes.map((note) => note.techniques?.map(({ type }) => type))).toEqual([['wide-vibrato'], ['wide-vibrato'], undefined]);
      expect(tab.tracks[0].notes).toEqual((await parseGuitarProTab(buffer, 'bar.gp5')).tracks[0].notes);
    });

    it('points the highlight at the fret, not at its symbols', async () => {
      const tab = await parseGuitarProTab(
        buildRiff('gp4', [{ fret: 12, bend: fullBend, slide: 1 }, { fret: 15, harmonic: 4, hammerPull: true }, { fret: 12, harmonic: 1 }]),
        'columns.gp4',
      );
      tab.tracks[0].notes.forEach((note) => {
        const fret = String(note.fret);
        expect(tab.tabText.split('\n')[note.sourceLine].slice(note.sourceColumn, note.sourceColumn + fret.length)).toBe(fret);
      });
    });

    it('reads techniques from newer formats', async () => {
      const tab = await parseTex('5.1{h}.4 7.1{sl}.4 9.1{b (0 4)}.4 12.1.4 | 5.1{ss}.4 7.1.4 9.1{sod}.4 9.1{sib}.4');
      expect(topLine(tab)).toBe('e|---5--h7--/9b11-12--|---5--/7---9\\-/9---|');
      expect(tab.tracks[0].notes[1].techniques).toEqual([{ type: 'hammer-on', symbol: 'h', fromFret: 5 }]);
      expect(tab.tracks[0].notes[2].pitchCurve).toEqual([[0, 0], [1, 2]]);
    });

    it('alternates a trill between its two frets at the written speed', async () => {
      const riff: Riff = [{ fret: 5, trill: [7, 1] }];
      const [note] = (await parseGuitarProTab(buildRiff('gp4', riff), 'trill.gp4')).tracks[0].notes;
      expect(note.techniques).toEqual([{ type: 'trill', symbol: 'tr', targetFret: 7 }]);
      // A quarter note holds four 16th notes.
      expect(note.pitchCurve).toEqual([[0, 0], [0.25, 0], [0.25, 2], [0.5, 2], [0.5, 0], [0.75, 0], [0.75, 2]]);
    });

    it('reads palm muting, tapping, and trills from newer formats', async () => {
      const tab = await parseTex('5.1{pm}.4 12.1.4{tt} 5.1{lht}.4 5.1{tr 8}.4');
      expect(topLine(tab)).toBe('e|---5--T12-T5---5tr8-|');
      expect(tab.tracks[0].notes.map((note) => note.techniques?.map(({ type }) => type))).toEqual([
        ['palm-mute'], ['tapping'], ['tapping'], ['trill'],
      ]);
      expect(tab.tracks[0].notes[3].pitchCurve?.filter(([position]) => position === 0.25)).toEqual([[0.25, 0], [0.25, 3]]);
    });

    it.each([
      { speed: 480, noteTicks: 960 },
      { speed: 238, noteTicks: 476 },
      { speed: 117, noteTicks: 234 },
      { speed: 60, noteTicks: 120 },
      { speed: 30, noteTicks: 60 },
      { speed: 1, noteTicks: 60 },
      { speed: 0, noteTicks: 240 },
      { speed: undefined, noteTicks: 240 },
    ])('plays a trill of speed $speed in a newer file at that speed', async ({ speed, noteTicks }) => {
      const tab = await parseTex('5.1{tr 8}.1', { trill: speed });
      const [note] = tab.tracks[0].notes;
      expect(topLine(tab)).toContain('5tr8');
      expect(note.techniques).toEqual([{ type: 'trill', symbol: 'tr', targetFret: 8 }]);
      expect(note.pitchCurve).toEqual(getTrillCurve(3840, noteTicks, 3));
    });

    describe('grace notes', () => {
      const parseBeats = (version: 'gp3' | 'gp4', beats: SyntheticGpBeatSpec[], fileName = `grace.${version}`) => parseGuitarProTab(
        buildSyntheticGuitarProBinary({ version, title: 'Grace', tracks: [{ name: 'Guitar', program: 27, measures: [beats] }] }),
        fileName,
      );
      const single = (...notes: Array<Omit<SyntheticGpNoteSpec, 'string'>>): SyntheticGpBeatSpec[] => notes.map((note) => ({ notes: [{ string: 1, ...note }] }));
      const getTimes = (tab: Awaited<ReturnType<typeof parseGuitarProTab>>) => tab.tracks[0].notes.map(
        ({ fret, startMs, durationMs }) => [fret, startMs, startMs + durationMs],
      );

      const cases: Array<{ name: string; beats: SyntheticGpBeatSpec[]; line: string; times: number[][] }> = [
        { name: 'a hammered grace note', beats: single({ fret: 3 }, { fret: 7, grace: [5, 3] }), line: 'e|---3---5h7---|', times: [[3, 0, 438], [5, 438, 500], [7, 500, 1000]] },
        { name: 'a sliding grace note', beats: single({ fret: 3 }, { fret: 7, grace: [9, 1] }), line: 'e|---3---9\\7---|', times: [[3, 0, 438], [9, 438, 500], [7, 500, 1000]] },
        { name: 'a plain grace note', beats: single({ fret: 3 }, { fret: 7, grace: [12, 0] }), line: 'e|---3---12-7---|', times: [[3, 0, 438], [12, 438, 500], [7, 500, 1000]] },
        { name: 'a muted grace note', beats: single({ fret: 3 }, { fret: 7, grace: [-1, 0] }), line: 'e|---3---x-7---|', times: [[3, 0, 438], [-1, 438, 500], [7, 500, 1000]] },
        { name: 'a grace note before a muted note', beats: single({ fret: 3 }, { fret: 0, dead: true, grace: [5, 0] }), line: 'e|---3---5-x---|', times: [[3, 0, 438], [5, 438, 500], [-1, 500, 1000]] },
        { name: 'a grace note on the first beat, which delays that beat', beats: single({ fret: 7, grace: [5, 3] }, { fret: 3 }), line: 'e|---5h7---3---|', times: [[5, 0, 63], [7, 63, 500], [3, 500, 1000]] },
        { name: 'grace notes on a chord, which sound together', beats: [{ notes: [{ string: 1, fret: 3 }] }, { notes: [{ string: 1, fret: 7, grace: [5, 3] }, { string: 2, fret: 8, grace: [6, 3] }, { string: 3, fret: 7 }] }], line: 'e|---3---5h7---|', times: [[3, 0, 438], [5, 438, 500], [6, 438, 500], [7, 500, 1000], [8, 500, 1000], [7, 500, 1000]] },
        { name: 'a grace note that is also reached by a hammer-on', beats: single({ fret: 3, hammerPull: true }, { fret: 7, grace: [5, 3] }), line: 'e|---3--h5h7---|', times: [[3, 0, 438], [5, 438, 500], [7, 500, 1000]] },
        { name: 'a grace note after a note held by a tie', beats: single({ fret: 3 }, { fret: 0, tied: true }, { fret: 7, grace: [5, 0] }), line: 'e|---3---5-7---|', times: [[3, 0, 938], [5, 938, 1000], [7, 1000, 1500]] },
      ];

      it.each(cases.flatMap((entry) => [{ ...entry, version: 'gp3' as const }, { ...entry, version: 'gp4' as const }]))(
        'reads $name from $version the way newer files are read',
        async ({ version, beats, line, times }) => {
          const tab = await parseBeats(version, beats);
          expect(topLine(tab)).toBe(line);
          expect(getTimes(tab)).toEqual(times);
          const reference = await parseBeats(version, beats, 'grace.gp5');
          expect(tab.tracks[0].notes).toEqual(reference.tracks[0].notes);
          expect(tab.tabText).toBe(reference.tabText);
        },
      );

      it.each([
        { length: 1, name: 'a 32nd', startMs: 438 },
        { length: 2, name: 'a 24th', startMs: 417 },
        { length: 3, name: 'a 16th', startMs: 375 },
        { length: 0, name: 'an unknown length as a 32nd', startMs: 438 },
      ])('plays $name note for the stored length $length', async ({ length, startMs }) => {
        const beats = single({ fret: 3 }, { fret: 7, grace: [5, 3, length] });
        for (const [version, fileName] of [['gp3', 'a.gp3'], ['gp4', 'a.gp4'], ['gp4', 'a.gp5']] as const) {
          expect(getTimes(await parseBeats(version, beats, fileName))).toEqual([[3, 0, startMs], [5, startMs, 500], [7, 500, 1000]]);
        }
      });

      it.each(['bend.gp3', 'bend.gp4', 'bend.gp5'])('bends a grace note into its main note in %s', async (fileName) => {
        const version = fileName === 'bend.gp3' ? 'gp3' : 'gp4';
        const tab = await parseBeats(version, single({ fret: 3 }, { fret: 7, grace: [5, 2, 3] }), fileName);
        expect(topLine(tab)).toBe('e|---3---5b7---|');
        expect(getTimes(tab)).toEqual([[3, 0, 375], [5, 375, 500], [7, 500, 1000]]);
        const [, grace, main] = tab.tracks[0].notes;
        expect(grace.pitchCurve).toEqual([[0, 0], [1, 2]]);
        expect(getTechniqueHints([grace])).toEqual(['Bend toward 7', 'Grace note']);
        expect(main.pitchCurve).toBeUndefined();
        expect(getTechniqueHints([main])).toEqual(['Bend from 5']);
      });

      it.each([
        { name: 'a lower fret', fret: 5, line: 'e|---7-5---|' },
        { name: 'the same fret', fret: 7, line: 'e|---7-7---|' },
      ])('plays a grace note that bends into $name without the bend', async ({ fret, line }) => {
        for (const fileName of ['down.gp4', 'down.gp5']) {
          const tab = await parseBeats('gp4', single({ fret, grace: [7, 2] }), fileName);
          expect(topLine(tab)).toBe(line);
          expect(tab.tracks[0].notes.map(({ pitchCurve }) => pitchCurve)).toEqual([undefined, undefined]);
          expect(tab.tracks[0].notes[1].techniques).toBeUndefined();
        }
      });

      it('bends only the grace notes of a chord that are marked', async () => {
        const beats: SyntheticGpBeatSpec[] = [
          { notes: [{ string: 1, fret: 3 }] },
          { notes: [{ string: 1, fret: 7, grace: [5, 2] }, { string: 2, fret: 8, grace: [6, 0] }] },
        ];
        for (const fileName of ['chord.gp4', 'chord.gp5']) {
          const { notes } = (await parseBeats('gp4', beats, fileName)).tracks[0];
          expect(notes.map((note) => note.techniques?.map(({ type }) => type))).toEqual([
            undefined, ['bend', 'grace-note'], ['grace-note'], ['bend'], undefined,
          ]);
        }
      });

      it.each([
        { name: 'before the beat', tex: '5.1{b (0 4)}.32{gr} 7.1.4', line: 'e|---3---5b7-7---|', curve: [[0, 0], [1, 2]] },
        { name: 'on the beat', tex: '5.1{b (0 4)}.32{gr ob} 7.1.4', line: 'e|---3---5b7-7---|', curve: [[0, 0], [1, 2]] },
        { name: 'held into the main note', tex: '5.1{b (0 4)}.32{gr} -.1.4', line: 'e|---3---5b7-|', curve: [[0, 0], [0.111, 2]] },
        { name: 'held on the beat and released', tex: '5.1{b (0 4)}.32{gr ob} -.1{b (4 4 0)}.4', line: 'e|---3---5b7r5-|', curve: [[0, 0], [0.125, 2], [0.125, 2], [1, 0]] },
      ])('keeps a bend written on a newer grace note $name', async ({ tex, line, curve }) => {
        const tab = await parseTex(`3.1.4 ${tex}`);
        expect(topLine(tab)).toBe(line);
        expect(tab.tracks[0].notes[1].pitchCurve).toEqual(curve);
      });

      it('starts grace notes on a chord together with the longest one', async () => {
        const beats: SyntheticGpBeatSpec[] = [
          { notes: [{ string: 1, fret: 3 }] },
          { notes: [{ string: 1, fret: 7, grace: [5, 3, 1] }, { string: 2, fret: 8, grace: [6, 3, 3] }] },
        ];
        for (const fileName of ['chord.gp4', 'chord.gp5']) {
          expect(getTimes(await parseBeats('gp4', beats, fileName))).toEqual([[3, 0, 375], [5, 375, 500], [6, 375, 500], [7, 500, 1000], [8, 500, 1000]]);
        }
      });

      it('leaves the reader of alphaTab as it was', async () => {
        const [reader] = alphaTab.Environment.buildImporters().filter((candidate) => 'readGrace' in candidate).map((importer) => Object.getPrototypeOf(importer));
        expect(reader).toBeDefined();
        const { readGrace } = reader;
        await parseBeats('gp4', single({ fret: 3 }, { fret: 7, grace: [5, 3] }), 'a.gp5');
        await expect(parseGuitarProTab(new ArrayBuffer(8), 'broken.gp5')).rejects.toThrow();
        expect(reader.readGrace).toBe(readGrace);
      });

      it('times grace notes like the player in alphaTab', () => {
        const buffer = buildSyntheticGuitarProBinary({
          version: 'gp4',
          title: 'Grace',
          tracks: [{ name: 'Guitar', program: 27, measures: [single({ fret: 3 }, { fret: 7, grace: [5, 3] }), single({ fret: 7, grace: [5, 1] })] }],
        });
        const { beats } = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buffer)).tracks[0].staves[0].bars[0].voices[0];
        // A quarter note is 960 ticks and lasts 500 ms.
        expect(beats.map((beat) => [beat.absolutePlaybackStart, beat.playbackDuration])).toEqual([[0, 840], [840, 120], [960, 840]]);
      });

      it('names the grace note and the way into the main note', async () => {
        const { notes } = (await parseBeats('gp4', single({ fret: 3 }, { fret: 7, grace: [5, 3], vibrato: true }))).tracks[0];
        expect(notes.map((note) => note.techniques)).toEqual([
          undefined,
          [{ type: 'grace-note', symbol: 'g' }],
          [{ type: 'hammer-on', symbol: 'h', fromFret: 5 }, { type: 'vibrato', symbol: '~' }],
        ]);
      });

      it('keeps half of a very short note before a grace note', async () => {
        const beats: SyntheticGpBeatSpec[] = [
          { notes: [{ string: 1, fret: 3 }] },
          { durationByte: 3, notes: [{ string: 1, fret: 5 }] },
          { notes: [{ string: 1, fret: 9, grace: [7, 0] }] },
        ];
        for (const fileName of ['short.gp4', 'short.gp5']) {
          const tab = await parseBeats('gp4', beats, fileName);
          expect(tab.tracks[0].notes.map(({ startMs }) => startMs)).toEqual([0, 500, 531, 563]);
          expect(topLine(tab)).toBe('e|---3---5---7-9---|');
        }
      });

      it('keeps bends and bar moves inside a note that a grace note shortens', async () => {
        const [note] = (await parseBeats('gp4', [
          { bar: [[0, 0], [60, -100]], notes: [{ string: 1, fret: 7, bend: fullBend }] },
          { notes: [{ string: 1, fret: 5, grace: [3, 0] }] },
        ])).tracks[0].notes;
        expect(note.pitchCurve).toEqual([[0, 0], [0.5, 1], [1, 0]]);
      });

      it('plays several grace notes one after another, before or on the beat', async () => {
        const before = await parseTex('3.1.4 5.1.32{gr} 7.1.32{gr} 9.1.4');
        expect(topLine(before)).toBe('e|---3---5-7-9---|');
        expect(getTimes(before).map(([fret, startMs]) => [fret, startMs])).toEqual([[3, 0], [5, 438], [7, 469], [9, 500]]);
        const three = await parseTex('3.1.4 5.1.32{gr} 7.1.32{gr} 8.1.32{gr} 9.1.4');
        expect(getTimes(three).map(([fret, startMs]) => [fret, startMs])).toEqual([[3, 0], [5, 438], [7, 458], [8, 479], [9, 500]]);
        const onBeat = await parseTex('3.1.4 5.1.32{gr ob} 7.1.4 9.1.4');
        expect(getTimes(onBeat)).toEqual([[3, 0, 500], [5, 500, 563], [7, 563, 1000], [9, 1000, 1500]]);
      });
    });

    it.each<{ name: string; grace: GpFileLengths['grace']; ms: number }>([
      { name: 'a 64th', grace: { duration: 64 }, ms: 31 },
      { name: 'a 32nd', grace: { duration: 32 }, ms: 63 },
      { name: 'a 24th', grace: { duration: 16, tuplet: [3, 2] }, ms: 83 },
      { name: 'a dotted 32nd', grace: { duration: 32, dots: 1 }, ms: 94 },
      { name: 'a 16th', grace: { duration: 16 }, ms: 125 },
      { name: 'an eighth', grace: { duration: 8 }, ms: 250 },
    ])('gives the grace notes of a newer file $name together', async ({ grace, ms }) => {
      const getStarts = async (body: string) => (await parseTex(body, { grace })).tracks[0].notes.map(({ startMs }) => startMs);
      const [, single, main] = await getStarts('3.1.4 5.1.32{gr} 7.1.4');
      expect(Math.abs(main - single - ms)).toBeLessThan(1.5);
      const [, first, second, mainOfTwo] = await getStarts('3.1.4 5.1.32{gr} 7.1.32{gr} 9.1.4');
      expect(Math.abs(mainOfTwo - first - ms)).toBeLessThan(1.5);
      expect(Math.abs(second - first - ms / 2)).toBeLessThan(1.5);
    });

    it('leaves alphaTab and the text decoder as they were', async () => {
      const { decode } = TextDecoder.prototype;
      const { addWhammyBarPoint, finish } = alphaTab.model.Beat.prototype;
      const { addBendPoint, finish: finishNote } = alphaTab.model.Note.prototype;
      const [reader] = alphaTab.Environment.buildImporters().filter((candidate) => 'readBeatEffects' in candidate).map((importer) => Object.getPrototypeOf(importer));
      const { readBeatEffects } = reader;
      await parseTex('3.1.4 5.1.32{gr} 7.1{tr 8}.4', { trill: 60 });
      await expect(parseGuitarProTab(new ArrayBuffer(8), 'broken.gp')).rejects.toThrow();
      expect(TextDecoder.prototype.decode).toBe(decode);
      expect(alphaTab.model.Beat.prototype.finish).toBe(finish);
      expect(alphaTab.model.Beat.prototype.addWhammyBarPoint).toBe(addWhammyBarPoint);
      expect(alphaTab.model.Note.prototype.addBendPoint).toBe(addBendPoint);
      expect(alphaTab.model.Note.prototype.finish).toBe(finishNote);
      expect(readBeatEffects).toBeDefined();
      expect(reader.readBeatEffects).toBe(readBeatEffects);
    });

    describe('tremolo bar', () => {
      const dive: SyntheticGpBeatSpec['bar'] = [[0, 0], [60, -600]];
      const parseBeats = (version: 'gp3' | 'gp4', beats: SyntheticGpBeatSpec[], fileName = `bar.${version}`) => parseGuitarProTab(
        buildSyntheticGuitarProBinary({ version, title: 'Bar', tracks: [{ name: 'Guitar', program: 27, measures: [beats] }] }),
        fileName,
      );
      const getBars = (tab: Awaited<ReturnType<typeof parseGuitarProTab>>) => tab.tracks[0].notes.map(
        (note) => note.techniques?.find(({ type }) => type === 'tremolo-bar')?.symbol,
      );

      it.each<{ name: string; beats: SyntheticGpBeatSpec[]; bars: Array<string | undefined>; line: string }>([
        { name: 'a dive', beats: [{ bar: dive, notes: [{ string: 1, fret: 7 }] }, { notes: [{ string: 1, fret: 5 }] }], bars: ['bar -12', undefined], line: 'e|---7-------5---|' },
        { name: 'a dip', beats: [{ bar: [[0, 0], [30, -100], [60, 0]], notes: [{ string: 1, fret: 7 }] }], bars: ['bar -2 0'], line: 'e|---7--------|' },
        { name: 'a pull up by a quarter tone', beats: [{ bar: [[0, 0], [60, 25]], notes: [{ string: 1, fret: 7 }] }], bars: ['bar +½'], line: 'e|---7------|' },
        { name: 'a bar held down', beats: [{ bar: [[0, -150], [60, -150]], notes: [{ string: 1, fret: 7 }] }], bars: ['bar -3'], line: 'e|---7------|' },
        { name: 'a return from a held bar', beats: [{ bar: [[0, -100], [60, 0]], notes: [{ string: 1, fret: 7 }] }], bars: ['bar -2 0'], line: 'e|---7--------|' },
        { name: 'a dip, a pull up, and a dive', beats: [{ bar: [[0, 0], [15, -100], [30, 50], [40, 50], [60, -600]], notes: [{ string: 1, fret: 7 }] }], bars: ['bar -2 +1 -12'], line: 'e|---7-------------|' },
        { name: 'a dive in two steps', beats: [{ bar: [[0, 0], [45, -100], [60, -200]], notes: [{ string: 1, fret: 7 }] }], bars: ['bar -4'], line: 'e|---7------|' },
        { name: 'a held bar pushed further', beats: [{ bar: [[0, -100], [60, -200]], notes: [{ string: 1, fret: 7 }] }], bars: ['bar -2 -4'], line: 'e|---7---------|' },
        { name: 'a dive on a chord', beats: [{ bar: dive, notes: [{ string: 1, fret: 7 }, { string: 2, fret: 7 }] }], bars: ['bar -12', 'bar -12'], line: 'e|---7-------|' },
        { name: 'a dive on a tied note', beats: [{ notes: [{ string: 1, fret: 7 }] }, { bar: dive, notes: [{ string: 1, fret: 0, tied: true }] }], bars: ['bar -12'], line: 'e|---7-------|' },
        { name: 'a dive of a pinch harmonic', beats: [{ bar: dive, notes: [{ string: 1, fret: 5, harmonic: 4 }] }], bars: ['bar -12'], line: 'e|---[5]------|' },
        { name: 'a bar that never moves', beats: [{ bar: [[0, 0], [60, 0]], notes: [{ string: 1, fret: 7 }] }], bars: [undefined], line: 'e|---7---|' },
        { name: 'a dive on a muted note', beats: [{ bar: dive, notes: [{ string: 1, fret: 0, dead: true }] }, { notes: [{ string: 1, fret: 5 }] }], bars: [undefined, undefined], line: 'e|---x---5---|' },
      ])('reads $name from gp4 the way alphaTab does', async ({ beats, bars, line }) => {
        const tab = await parseBeats('gp4', beats);
        expect(getBars(tab)).toEqual(bars);
        expect(topLine(tab)).toBe(line);
        expect(tab.tracks[0].notes).toEqual((await parseBeats('gp4', beats, 'bar.gp5')).tracks[0].notes);
      });

      it('starts a dive on a tied note only when that beat starts', async () => {
        const tab = await parseBeats('gp4', [
          { notes: [{ string: 1, fret: 7 }] },
          { bar: [[0, -100], [60, -200]], notes: [{ string: 1, fret: 0, tied: true }] },
        ]);
        expect(tab.tracks[0].notes[0].pitchCurve).toEqual([[0.5, 0], [0.5, -2], [1, -4]]);
      });

      it('moves a trill along with the bar', async () => {
        const tab = await parseBeats('gp4', [{ bar: [[0, 0], [60, -400]], notes: [{ string: 1, fret: 5, trill: [7, 1] }] }]);
        expect(topLine(tab)).toBe('e|---5tr7---|');
        expect(tab.tracks[0].notes[0].pitchCurve).toEqual([
          [0, 0], [0.25, -2], [0.25, 0], [0.5, -2], [0.5, -4], [0.75, -6], [0.75, -4], [1, -6],
        ]);
      });

      it('reads the only bar move GP3 has, a dip', async () => {
        const tab = await parseBeats('gp3', [{ dip: 150, notes: [{ string: 1, fret: 7 }] }, { notes: [{ string: 1, fret: 5, tap: true }] }]);
        expect(getBars(tab)).toEqual(['bar -3 0', undefined]);
        expect(tab.tracks[0].notes[0].pitchCurve).toEqual([[0, 0], [0.5, -3], [1, 0]]);
        expect(tab.tracks[0].notes[1].techniques).toEqual([{ type: 'tapping', symbol: 'T' }]);
      });

      it('reads bar moves from newer formats', async () => {
        const tab = await parseTex('7.1.4{tb (0 -8)} 7.1.4{tb (0 -4 0)} 5.1.4');
        expect(getBars(tab)).toEqual(['bar -4', 'bar -2 0', undefined]);
        // The points in the middle lie on the straight line.
        expect(tab.tracks[0].notes[0].pitchCurve).toEqual([[0, 0], [0.5, -2], [0.5, -2], [1, -4]]);
      });
    });

    it.each<{ name: string; points: string; bar: string; curve: number[][] }>([
      { name: 'returns to rest and goes back down', points: '-8 0 -8', bar: 'bar -4 0 -4', curve: [[0, -4], [0.5, 0], [0.5, 0], [1, -4]] },
      { name: 'returns to rest and goes down half as far', points: '-8 0 -4', bar: 'bar -4 0 -2', curve: [[0, -4], [0.5, 0], [0.5, 0], [1, -2]] },
      { name: 'waits before a dive', points: '0 0 -8', bar: 'bar -4', curve: [[0, 0], [0.5, 0], [0.5, 0], [1, -4]] },
      { name: 'dips', points: '0 -8 0', bar: 'bar -4 0', curve: [[0, 0], [0.5, -4], [0.5, -4], [1, 0]] },
    ])('plays a bar that $name in both forms of newer files', async ({ points, bar, curve }) => {
      for (const hasBarProperties of [false, true]) {
        const tab = await parseTex(`7.1.2{tb (${points})} 5.1.2`, { hasBarProperties });
        const [note] = tab.tracks[0].notes;
        expect(note.techniques?.map(({ symbol }) => symbol)).toEqual([bar]);
        expect(note.pitchCurve).toEqual(curve);
      }
    });

    it('plays a bend that is released and bent again in newer files', async () => {
      for (const [bendMiddle, lowest] of [[0, 0], [50, 1]]) {
        const tab = await parseTex('7.1{b (4 4)}.2', { bendMiddle });
        const [note] = tab.tracks[0].notes;
        expect(topLine(tab)).toContain(`-7b9r${7 + lowest}b9-`);
        expect(note.pitchCurve).toEqual([[0, 2], [0.5, lowest], [0.5, lowest], [1, 2]]);
      }
      const plain = await parseTex('7.1{b (0 1)}.4 7.1{b (0 4)}.4 7.1{b (4 4)}.4');
      expect(plain.tracks[0].notes.map((note) => note.pitchCurve)).toEqual([[[0, 0], [1, 0.5]], [[0, 0], [1, 2]], [[0, 2], [1, 2]]]);
    });

    it('keeps the wider of two vibratos on one note', async () => {
      const tab = await parseTex('5.1{v}.4{vw} 7.1.4{v} 8.1.4');
      expect(tab.tracks[0].notes.map((note) => note.techniques?.map(({ type }) => type))).toEqual([['wide-vibrato'], ['vibrato'], undefined]);
    });

    it('reads bar moves in an export back without mistaking them for repeats', async () => {
      const tab = await parseTex('7.1.4{tb (0 -8 4)} 5.1.4 7.1.4 5.1.4 | 5.1.1');
      const text = buildExportTabText(tab, 'normal');
      expect(text).toContain('bar -4 +2');
      const back = parseAsciiTab(text, 'back.txt');
      expect(back.tracks[0].notes.map(({ fret }) => fret)).toEqual([7, 5, 7, 5, 5]);
      expect(back.playOrder).toBeUndefined();
    });

    it('reads vibrato and harmonics from newer formats', async () => {
      const tab = await parseTex('5.1{v}.4 5.1{vw}.4 7.1{nh}.4 5.1{ph 12}.4 | 5.1{ah 7}.4 5.1{th 12}.4 5.1{sh 12}.4 5.1{fh 12}.4');
      expect(topLine(tab)).toBe('e|---5~--5~~-<7>--[5]--|---[5]--[5]--[5]--[5]--|');
      expect(tab.tracks[0].notes.map((note) => note.techniques?.[0])).toEqual([
        { type: 'vibrato', symbol: '~' },
        { type: 'wide-vibrato', symbol: '~~' },
        { type: 'natural-harmonic', symbol: '<>', semitones: 12 },
        { type: 'pinch-harmonic', symbol: '[]', semitones: 12 },
        { type: 'artificial-harmonic', symbol: '[]', semitones: 19 },
        { type: 'tap-harmonic', symbol: '[]', semitones: 12 },
        { type: 'semi-harmonic', symbol: '[]', semitones: 12 },
        { type: 'feedback-harmonic', symbol: '[]', semitones: 12 },
      ]);
    });
  });

  it('rejects negative read sizes in BinaryReader', () => {
    const reader = new BinaryReader(new Uint8Array([1, 2, 3, 4]).buffer);
    expect(() => reader.skip(-1)).toThrow(/Unexpected end of Guitar Pro file/);
    expect(() => reader.readString(-2)).toThrow(/Unexpected end of Guitar Pro file/);
  });
});
