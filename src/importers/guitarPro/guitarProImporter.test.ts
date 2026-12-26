import { describe, expect, it } from 'vitest';
import { BinaryReader } from './binaryReader';
import {
  detectGuitarProVersion,
  isSupportedGuitarProFile,
  parseGuitarProTab,
  parseGuitarProTrackChoices,
} from './guitarProImporter';
import {
  buildSyntheticGuitarProBinary,
  createSyntheticAlphaTabGpBuffer,
  createSyntheticGp3MultiTrackBuffer,
  createSyntheticGp4MultiTrackBuffer,
  createSyntheticGp4SingleTrackBuffer,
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

  it('imports a synthetic GP4 file and excludes dead notes', async () => {
    const tab = await parseGuitarProTab(
      createSyntheticGp4SingleTrackBuffer(10),
      'synthetic_study.gp4',
    );

    expect(tab.sourceFormat).toBe('guitar-pro');
    expect(tab.tempo).toEqual({ bpm: 124, source: 'imported' });
    expect(tab.timeSignatures?.[0]?.measure).toBe(1);
    // 10 measures × 5 playable notes (1 dead note per measure excluded)
    expect(tab.tracks[0].notes).toHaveLength(50);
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
    expect(choices.map((choice) => choice.noteCount)).toEqual([12, 8, 12]);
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

  it('rejects negative read sizes in BinaryReader', () => {
    const reader = new BinaryReader(new Uint8Array([1, 2, 3, 4]).buffer);
    expect(() => reader.skip(-1)).toThrow(/Unexpected end of Guitar Pro file/);
    expect(() => reader.readString(-2)).toThrow(/Unexpected end of Guitar Pro file/);
  });
});
