import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getEffectivePitchShift,
  getNotePitchName,
  resolveTuningOpenMidi,
  STANDARD_TUNING_MIDI,
} from './audio/guitarTuning';
import { buildSyntheticPluckVoiceMessage, getNoteFrequency } from './audio/noteAudio';
import { createSoundFontStep } from './audio/freePatsPlayer';
import { GuitarNeckModule } from './modules/GuitarNeckModule';
import { loadStarterTab, STARTER_TABS } from './practice/starterTabs';
import { buildExportTabText, getExportFileName } from './utils/tabExport';
import {
  clearLibrary,
  exportLibraryJson,
  importLibraryJson,
  loadLibrary,
  recordLibraryPracticeSession,
  saveLibraryItem,
  updateLibraryItemSavedLoops,
} from './storage/libraryStore';
import type { TabNoteEvent } from './types/tab';

function makeNote(overrides: Partial<TabNoteEvent> = {}): TabNoteEvent {
  return {
    id: 'n-1',
    trackId: 'track-1',
    string: 6,
    fret: 0,
    startMs: 0,
    durationMs: 500,
    sourceLine: 0,
    sourceColumn: 4,
    ...overrides,
  };
}

describe('Alternate tunings, capo, and transpose', () => {
  it('resolves Drop D, Eb, and Open G tunings accurately', () => {
    expect(resolveTuningOpenMidi(['e', 'B', 'G', 'D', 'A', 'D'])).toEqual([64, 59, 55, 50, 45, 38]);
    expect(resolveTuningOpenMidi(['Eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb'])).toEqual([63, 58, 54, 49, 44, 39]);
    expect(resolveTuningOpenMidi(['D', 'B', 'G', 'D', 'G', 'D'])).toEqual([62, 59, 55, 50, 43, 38]);
    expect(resolveTuningOpenMidi(undefined, [62, 57, 53, 48, 43, 36])).toEqual([62, 57, 53, 48, 43, 36]);
  });

  it('shifts audio frequency and MIDI keys for alternate tunings and capo/transpose', () => {
    const dropD = resolveTuningOpenMidi(['e', 'B', 'G', 'D', 'A', 'D']);
    // Low D2 = MIDI 38 (~73.42 Hz)
    expect(getNoteFrequency({ string: 6, fret: 0 }, dropD)).toBeCloseTo(73.42, 1);

    // Capo 2 on standard tuning low E = F#2 (MIDI 42)
    const capoShift = getEffectivePitchShift(2, 0);
    expect(capoShift).toBe(2);
    expect(getNotePitchName(6, 0, STANDARD_TUNING_MIDI, capoShift)).toBe('F#');

    const step = createSoundFontStep([makeNote({ string: 6, fret: 0 })], dropD, capoShift);
    expect(step.notes[0]?.key).toBe(40);
  });
});

describe('Technique-aware synthetic pluck voice mapping', () => {
  it('populates bend, slide, legato, vibrato, harmonic, and ghost-note parameters', () => {
    const bendVoice = buildSyntheticPluckVoiceMessage(
      makeNote({ string: 3, fret: 7, techniques: [{ type: 'bend', symbol: 'b', targetFret: 9 }] }),
      80,
    );
    expect(bendVoice.targetFrequency).toBeGreaterThan(bendVoice.frequency);

    const slideVoice = buildSyntheticPluckVoiceMessage(
      makeNote({ string: 4, fret: 5, techniques: [{ type: 'slide-up', symbol: '/' }] }),
      80,
    );
    expect(slideVoice.startFrequency).toBeLessThan(slideVoice.frequency);

    const legatoVoice = buildSyntheticPluckVoiceMessage(
      makeNote({ string: 2, fret: 5, techniques: [{ type: 'hammer-on', symbol: 'h' }, { type: 'vibrato', symbol: '~' }] }),
      80,
    );
    expect(legatoVoice.isLegato).toBe(true);
    expect(legatoVoice.isVibrato).toBe(true);

    const harmonicVoice = buildSyntheticPluckVoiceMessage(
      makeNote({ string: 1, fret: 5, techniques: [{ type: 'natural-harmonic', symbol: '<>' }] }),
      80,
    );
    expect(harmonicVoice.isHarmonic).toBe(true);
    expect(harmonicVoice.frequency).toBeGreaterThan(getNoteFrequency({ string: 1, fret: 5 }) * 2);

    const slidToHarmonic = buildSyntheticPluckVoiceMessage(
      makeNote({
        string: 1,
        fret: 7,
        techniques: [
          { type: 'slide-up', symbol: '/', fromFret: 5 },
          { type: 'artificial-harmonic', symbol: '[]', semitones: 12 },
        ],
      }),
      80,
    );
    expect(slidToHarmonic.isHarmonic).toBe(true);
    expect(slidToHarmonic.frequency).toBeCloseTo(getNoteFrequency({ string: 1, fret: 19 }));
    expect(slidToHarmonic.startFrequency).toBeCloseTo(getNoteFrequency({ string: 1, fret: 17 }));

    const normalVoice = buildSyntheticPluckVoiceMessage(makeNote(), 80);
    const ghostVoice = buildSyntheticPluckVoiceMessage(
      makeNote({ techniques: [{ type: 'ghost-note', symbol: '()' }] }),
      80,
    );
    expect(ghostVoice.gain).toBeLessThan(normalVoice.gain * 0.5);
  });
});

describe('Built-in starter riffs and tab export', () => {
  it('parses all built-in starter tabs cleanly with notes and tuning', () => {
    expect(STARTER_TABS).toHaveLength(3);
    const loaded = STARTER_TABS.map(loadStarterTab);
    loaded.forEach((tab) => {
      expect(tab.tracks[0]?.notes.length).toBeGreaterThan(10);
      expect(tab.flippedTabText.length).toBeGreaterThan(0);
    });
    expect(loaded[2].tracks[0]?.tuning).toEqual(['E', 'B', 'G', 'D', 'A', 'D']);
  });

  it('builds a clean exported text file for Normal and TabRebel views', () => {
    const tab = loadStarterTab(STARTER_TABS[2]);
    const exported = buildExportTabText(tab, 'tabrebel', { capo: 2, transpose: -1 });
    expect(exported).toContain('Drop D Riff Study');
    expect(exported).toContain('View: TabRebel (Low E on top)');
    expect(exported).toContain('Capo: Fret 2');
    expect(exported).toContain('Transpose: -1 semitones');
    expect(exported).toContain(tab.flippedTabText);
    expect(getExportFileName(tab, 'tabrebel')).toBe('drop-d-riff-study-tabrebel.txt');
  });
});

describe('GuitarNeckModule left-handed mode and capo bar', () => {
  it('renders a capo bar and mirrors the nut horizontally in left-handed mode', () => {
    const rightHanded = renderToStaticMarkup(
      <GuitarNeckModule
        activeNotes={[]}
        capo={3}
        isLeftHanded={false}
        orientation="player"
        scaleRoot="C"
        scaleType="off"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
        onNeckOrientationChange={() => undefined}
        showScaleSelector={false}
      />,
    );
    const leftHanded = renderToStaticMarkup(
      <GuitarNeckModule
        activeNotes={[]}
        capo={3}
        isLeftHanded
        orientation="player"
        scaleRoot="C"
        scaleType="off"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
        onNeckOrientationChange={() => undefined}
        showScaleSelector={false}
      />,
    );

    expect(rightHanded).toContain('capo-bar');
    expect(rightHanded).toContain('CAPO 3');
    expect(rightHanded).toContain('class="nut-line" x1="990"');
    expect(leftHanded).toContain('class="nut-line" x1="70"');
  });
});

describe('Saved loops, practice journal, and library backup/clear', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists named saved loops and practice stats and round-trips library JSON backups', () => {
    const tab = loadStarterTab(STARTER_TABS[0]);
    saveLibraryItem(tab, 100, 'tabrebel', 'player', 0);

    updateLibraryItemSavedLoops(tab.id, [
      {
        id: 'loop-1',
        name: 'Main Riff',
        startStepIndex: 0,
        endStepIndex: 7,
        createdAt: '2026-06-10T00:00:00.000Z',
      },
    ]);
    recordLibraryPracticeSession(tab.id, { bpm: 95, durationMs: 60_000 });
    recordLibraryPracticeSession(tab.id, { bpm: 112, durationMs: 90_000 });

    const beforeBackup = loadLibrary()[0];
    expect(beforeBackup.savedLoops).toHaveLength(1);
    expect(beforeBackup.savedLoops?.[0]?.name).toBe('Main Riff');
    expect(beforeBackup.practiceStats).toMatchObject({
      totalPracticeMs: 150_000,
      bestBpm: 112,
      sessionsCount: 2,
    });

    const backupJson = exportLibraryJson();
    const cleared = clearLibrary();
    expect(cleared.ok).toBe(true);
    expect(loadLibrary()).toEqual([]);

    const restored = importLibraryJson(backupJson);
    expect(restored.ok).toBe(true);
    expect(loadLibrary()[0].savedLoops?.[0]?.name).toBe('Main Riff');
    expect(loadLibrary()[0].practiceStats?.bestBpm).toBe(112);

    const badImport = importLibraryJson('{not valid json');
    expect(badImport.ok).toBe(false);
  });
});
