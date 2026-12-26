import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportedTab } from '../types/tab';
import { ImportedTabSessionHost } from './ImportedTabSessionHost';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeTab(): ImportedTab {
  const text = 'e|--0--3--|\nB|---------|\nG|---------|\nD|---------|\nA|---------|\nE|---------|';
  return {
    id: 'visualization-tab',
    title: 'Visualization Riff',
    sourceFileName: 'visualization.tab',
    sourceFormat: 'ascii',
    originalText: text,
    flippedText: text,
    tabText: text,
    flippedTabText: text,
    supplementalText: '',
    tempo: { bpm: 120, source: 'default' },
    tracks: [{
      id: 'track-1',
      name: 'Guitar',
      tuning: ['E', 'B', 'G', 'D', 'A', 'E'],
      stringCount: 6,
      notes: [{
        id: 'note-1',
        trackId: 'track-1',
        string: 1,
        fret: 0,
        startMs: 0,
        durationMs: 500,
        sourceLine: 0,
        sourceColumn: 4,
      }],
    }],
    blocks: [],
    chordDiagrams: [],
    warnings: [],
    importedAt: '2026-08-04T00:00:00.000Z',
  };
}

function makeProps(overrides: Partial<ComponentProps<typeof ImportedTabSessionHost>> = {}) {
  const tab = makeTab();
  return {
    activePage: 'practice' as const,
    isDesktop: true,
    seed: {
      tab,
      tempo: 120,
      viewMode: 'normal' as const,
      neckOrientation: 'player' as const,
      playbackPosition: 0,
    },
    currentTempo: 120,
    capo: 0,
    transpose: 0,
    isLeftHanded: false,
    viewMode: 'normal' as const,
    neckOrientation: 'player' as const,
    scaleRoot: 'C' as const,
    scaleType: 'major' as const,
    hasPracticeScaleSelection: false,
    tinyLoopsState: 'imported' as const,
    tinyLoopPreset: 'one-bar' as const,
    tinyLoopSelection: null,
    savedLoops: [],
    isTinyLoopSpeedRampEnabled: false,
    speedRampSettings: { increasePercent: 5, loopsPerIncrease: 3, maximumPercent: 125 },
    isAutoScrollEnabled: true,
    isSoundEnabled: false,
    isMetronomeEnabled: false,
    metronomeVolume: 70,
    isPracticeOnionSkinEnabled: false,
    isTinyLoopsOnionSkinEnabled: false,
    onionSkinDepth: 2,
    isCountInEnabled: false,
    countInBars: 1,
    guitarVolume: 70,
    guitarTone: 'synthetic-pluck' as const,
    pendingTrackSelection: false,
    importMessage: '',
    libraryItems: [],
    onFile: vi.fn(async () => undefined),
    onChooseFile: vi.fn(async () => undefined),
    onOpenPasteDialog: vi.fn(),
    onLoadStarterTab: vi.fn(),
    onSave: vi.fn(),
    onOpenLibraryItem: vi.fn(),
    onFavoriteChange: vi.fn(),
    onNavigate: vi.fn(),
    onCurrentTempoChange: vi.fn(),
    onCapoChange: vi.fn(),
    onTransposeChange: vi.fn(),
    onViewModeChange: vi.fn(),
    onNeckOrientationChange: vi.fn(),
    onScaleRootChange: vi.fn(),
    onScaleTypeChange: vi.fn(),
    onTinyLoopPresetChange: vi.fn(),
    onTinyLoopSelectionChange: vi.fn(),
    onSaveLoop: vi.fn(),
    onDeleteSavedLoop: vi.fn(),
    onRecordPractice: vi.fn(),
    onSpeedRampSettingsChange: vi.fn(),
    onToggleSpeedRamp: vi.fn(),
    onToggleMetronome: vi.fn(),
    onTogglePracticeOnionSkin: vi.fn(),
    onToggleTinyLoopsOnionSkin: vi.fn(),
    onToggleSound: vi.fn(),
    onNotePreview: vi.fn(),
    onExportTab: vi.fn(),
    onPrintTab: vi.fn(),
    onOpenSupplemental: vi.fn(),
    ...overrides,
  } satisfies ComponentProps<typeof ImportedTabSessionHost>;
}

function clickButton(container: HTMLElement, label: string) {
  const button = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
    .find((candidate) => candidate.textContent === label);
  expect(button).toBeDefined();
  act(() => button?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

describe('Desktop and web practice visualization selection', () => {
  afterEach(() => document.body.replaceChildren());

  it('lets desktop keep both visualizations or select one lighter view', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(<ImportedTabSessionHost {...makeProps({ isDesktop: true })} />));
    const practiceSelector = container.querySelector('.player-toolbar [aria-label="Practice display selection"]');
    expect(practiceSelector).not.toBeNull();
    expect(practiceSelector?.querySelector('button[aria-label="Both"]')?.textContent).toBe('B');
    expect(practiceSelector?.querySelector('button[aria-label="Guitar Neck"]')?.textContent).toBe('G');
    expect(practiceSelector?.querySelector('button[aria-label="Tab"]')?.textContent).toBe('T');
    expect(container.querySelector('[data-module-id="tab-display"]')).not.toBeNull();
    expect(container.querySelector('[data-module-id="guitar-neck"]')).not.toBeNull();

    clickButton(container, 'T');
    expect(container.querySelector('[data-module-id="tab-display"]')).not.toBeNull();
    expect(container.querySelector('[data-module-id="guitar-neck"]')).toBeNull();

    act(() => root.render(
      <ImportedTabSessionHost
        {...makeProps({ isDesktop: true })}
        activePage="tiny-loops"
      />,
    ));
    const tinyLoopsSelector = container.querySelector(
      '.tiny-loops-page .player-toolbar [aria-label="Practice display selection"]',
    );
    expect(tinyLoopsSelector).not.toBeNull();
    expect(tinyLoopsSelector?.querySelector('button[aria-label="Both"]')?.textContent).toBe('B');
    expect(tinyLoopsSelector?.querySelector('button[aria-label="Guitar Neck"]')?.textContent).toBe('G');
    expect(tinyLoopsSelector?.querySelector('button[aria-label="Tab"]')?.textContent).toBe('T');
    expect(container.querySelector('.tiny-loops-page [data-module-id="tab-display"]')).not.toBeNull();
    expect(container.querySelector('.tiny-loops-page [data-module-id="guitar-neck"]')).toBeNull();

    clickButton(container, 'B');
    expect(container.querySelector('.tiny-loops-page [data-module-id="tab-display"]')).not.toBeNull();
    expect(container.querySelector('.tiny-loops-page [data-module-id="guitar-neck"]')).not.toBeNull();

    act(() => root.unmount());
  });

  it('keeps the web dual-view layout without adding a platform control', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(<ImportedTabSessionHost {...makeProps({ isDesktop: false })} />));
    expect(container.querySelector('[aria-label="Practice display selection"]')).toBeNull();
    expect(container.querySelector('[data-module-id="tab-display"]')).not.toBeNull();
    expect(container.querySelector('[data-module-id="guitar-neck"]')).not.toBeNull();

    act(() => root.unmount());
  });
});
