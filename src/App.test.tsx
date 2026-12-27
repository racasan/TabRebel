import { act, Profiler, StrictMode, type ProfilerOnRenderCallback } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App, { GuitarNeck } from './App';
import {
  buildSyntheticGuitarProBinary,
  createSyntheticGp3NoGuitarBuffer,
  createSyntheticGp4MultiTrackBuffer,
  createSyntheticGp4SingleTrackBuffer,
} from './importers/guitarPro/syntheticGuitarProFixtures';
import {
  loadLibrary,
  saveLibraryItem,
  updateLibraryItemSourceLocation,
} from './storage/libraryStore';
import {
  DEFAULT_APP_PREFERENCES,
  loadAppPreferences,
  saveAppPreferences,
} from './storage/preferencesStore';
import type { ImportedTab, TabNoteEvent } from './types/tab';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function tabNote(overrides: Partial<TabNoteEvent>): TabNoteEvent {
  return {
    id: 'note-1',
    trackId: 'track-ascii-guitar',
    string: 1,
    fret: 0,
    startMs: 0,
    durationMs: 500,
    sourceLine: 0,
    sourceColumn: 0,
    ...overrides,
  };
}

function makeImportedTab(id: string, title: string): ImportedTab {
  const notes: TabNoteEvent[] = [
    tabNote({ id: `${id}-note-1`, measure: 1, beat: 1, startMs: 0, sourceLine: 0, sourceColumn: 4 }),
    tabNote({ id: `${id}-note-2`, measure: 1, beat: 2, startMs: 500, sourceLine: 0, sourceColumn: 7, fret: 3 }),
  ];

  return {
    id,
    title,
    sourceFileName: `${title}.tab`,
    sourceFormat: 'ascii',
    tabText: 'e|--0--3--|\nB|---------|\nG|---------|\nD|---------|\nA|---------|\nE|---------|',
    flippedTabText: 'E|---------|\nA|---------|\nD|---------|\nG|---------|\nB|---------|\ne|--0--3--|',
    supplementalText: '',
    tempo: { bpm: 120, source: 'default' },
    tracks: [
      {
        id: 'track-ascii-guitar',
        name: 'Guitar',
        tuning: ['E', 'B', 'G', 'D', 'A', 'E'],
        stringCount: 6,
        notes,
      },
    ],
    blocks: [],
    chordDiagrams: [],
    warnings: [],
    importedAt: '2026-06-10T00:00:00.000Z',
  };
}

function renderInteractiveApp(onShellRender?: ProfilerOnRenderCallback) {
  const container = document.createElement('div');
  document.body.append(container);
  let root: Root;

  act(() => {
    root = createRoot(container);
    root.render(<App onShellRender={onShellRender} />);
  });

  return {
    container,
    root: root!,
    clickTab(label: string) {
      const tab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(
        (button) => button.textContent === label,
      );
      expect(tab).toBeDefined();
      act(() => tab?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    },
    clickButtonContaining(label: string) {
      const button = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((candidate) =>
        candidate.textContent?.includes(label),
      );
      expect(button).toBeDefined();
      act(() => button?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    },
    clickButtonWithTitle(title: string) {
      const button = container.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
      expect(button).toBeDefined();
      act(() => button?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    },
  };
}

function guitarProFixtureFile(name: string, buffer: ArrayBuffer): File {
  const fileBytes = new Uint8Array(buffer);
  const file = new File([fileBytes], name);
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => fileBytes.buffer.slice(
      fileBytes.byteOffset,
      fileBytes.byteOffset + fileBytes.byteLength,
    ),
  });
  return file;
}

async function dropFile(container: HTMLElement, file: File): Promise<Event> {
  const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(dropEvent, 'dataTransfer', { value: { files: [file] } });
  await act(async () => {
    container.querySelector<HTMLElement>('.drop-zone')?.dispatchEvent(dropEvent);
  });
  return dropEvent;
}

function marqueePointerEvent(type: string, clientX: number, clientY: number): Event {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY });
  Object.defineProperties(event, {
    isPrimary: { value: true },
    pointerId: { value: 1 },
  });
  return event;
}

function testDomRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    bottom: top + height,
    height,
    left,
    right: left + width,
    top,
    width,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}

function installAudioContextSpy() {
  const startedSources: unknown[] = [];

  class FakeAudioContext {
    currentTime = 0;
    sampleRate = 44_100;
    state = 'running';
    destination = {};

    createBuffer(_channels: number, length: number) {
      return {
        getChannelData: () => new Float32Array(length),
      };
    }

    createBufferSource() {
      const source = {
        buffer: null as unknown,
        connect: () => undefined,
        start: () => startedSources.push(source),
      };
      return source;
    }

    createGain() {
      return {
        connect: () => undefined,
        gain: {
          setValueAtTime: () => undefined,
        },
      };
    }

    resume() {
      return Promise.resolve();
    }
  }

  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    value: FakeAudioContext,
  });

  return {
    getStartedSourceCount: () => startedSources.length,
  };
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  HTMLElement.prototype.scrollTo = () => undefined;
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    value: undefined,
  });
  Object.defineProperty(window, 'tabRebelDesktop', {
    configurable: true,
    value: undefined,
  });
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('App startup state', () => {
  it('opens without any sample tab path', () => {
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('No tab loaded');
    expect(markup).not.toContain('Load sample riff');
    expect(markup).not.toContain('sample-riff.txt');
    expect(markup).not.toContain('TabRebel sample riff');
  });

  it('shows a blank guitar neck without scale controls before import', () => {
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('Guitar Neck');
    expect(markup).not.toContain('Scale viewer controls');
    expect(markup).not.toContain('Major Scale');
    expect(markup).not.toContain('scale-marker');
    expect(markup).not.toContain('class="tab-section"');
    expect(markup).not.toContain('class="tab-display"');
  });
});

describe('Desktop and browser file import', () => {
  const asciiTab = 'e|--0--3--|\nB|---------|\nG|---------|\nD|---------|\nA|---------|\nE|---------|';

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    return { promise, reject, resolve };
  }

  function fileWithText(name: string, text: Promise<string>): File {
    const file = new File([''], name);
    Object.defineProperty(file, 'text', { value: () => text });
    return file;
  }

  it.each(['resolves', 'rejects'] as const)('ignores a slow import that %s after a newer one', async (outcome) => {
    const { container, root } = renderInteractiveApp();
    const slow = deferred<string>();

    await dropFile(container, fileWithText('slow.tab', slow.promise));
    await dropFile(container, fileWithText('fast.tab', Promise.resolve(asciiTab)));
    await act(async () => {
      if (outcome === 'resolves') slow.resolve(asciiTab);
      else slow.reject(new Error('Slow file failed.'));
    });

    expect(container.querySelector('.current-tab-summary h2')?.textContent).toBe('fast');
    expect(container.textContent).not.toContain('Slow file failed.');
    act(() => root.unmount());
  });

  it('keeps a library tab that was opened while a file was still loading', async () => {
    saveLibraryItem(makeImportedTab('opened-meanwhile', 'Opened Meanwhile'), 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining } = renderInteractiveApp();
    const slow = deferred<string>();

    await dropFile(container, fileWithText('slow.tab', slow.promise));
    clickButtonContaining('Opened Meanwhile');
    await act(async () => slow.resolve(asciiTab));

    expect(container.querySelector('.current-tab-summary h2')?.textContent).toBe('Opened Meanwhile');
    act(() => root.unmount());
  });

  it('opens the launch file once when React runs effects twice', async () => {
    const getInitialTabFile = vi.fn()
      .mockResolvedValueOnce({ name: 'launch.tab', data: new TextEncoder().encode(asciiTab) })
      .mockResolvedValue(null);
    Object.defineProperty(window, 'tabRebelDesktop', { configurable: true, value: { getInitialTabFile } });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    await act(async () => root.render(<StrictMode><App /></StrictMode>));

    expect(getInitialTabFile).toHaveBeenCalledOnce();
    expect(container.querySelector('.current-tab-summary h2')?.textContent).toBe('launch');
    act(() => root.unmount());
  });

  it('reports launch files and later files that cannot be read', async () => {
    const listeners: Array<(message: string) => void> = [];
    Object.defineProperty(window, 'tabRebelDesktop', {
      configurable: true,
      value: {
        getInitialTabFile: vi.fn().mockRejectedValue(new Error('EACCES')),
        onTabFileError: (listener: (message: string) => void) => {
          listeners.push(listener);
          return () => undefined;
        },
      },
    });
    const { container, root } = renderInteractiveApp();
    await act(async () => undefined);
    expect(container.textContent).toContain('The tab file used to open TabRebel could not be read.');

    act(() => listeners[0]('The selected tab file could not be read.'));
    expect(container.textContent).toContain('The selected tab file could not be read.');
    act(() => root.unmount());
  });

  it('starts with the readable tabs when a stored item is damaged', () => {
    saveLibraryItem(makeImportedTab('good', 'Good Riff'), 120, 'normal', 'player', 0);
    const stored = JSON.parse(localStorage.getItem('tabrebel.library.v1') ?? '[]');
    localStorage.setItem('tabrebel.library.v1', JSON.stringify([{ id: 'bad', title: 'Bad', tab: {} }, ...stored]));
    const { container, root } = renderInteractiveApp();

    expect(container.textContent).toContain('Good Riff');
    expect(container.textContent).toContain('1 damaged saved tab was skipped.');
    act(() => root.unmount());
  });

  it('shows a message when a backup file cannot be read', async () => {
    const { container, root, clickTab } = renderInteractiveApp();
    clickTab('Library');
    const input = container.querySelector<HTMLInputElement>('.library-backup-actions input[type="file"]');
    if (!input) throw new Error('The backup input is missing.');
    Object.defineProperty(input, 'files', {
      value: [fileWithText('backup.json', Promise.reject(new Error('read failed')))],
    });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });

    expect(container.textContent).toContain('The backup file could not be read.');
    act(() => root.unmount());
  });

  it('applies the capo from an imported Guitar Pro file', async () => {
    const { container, root } = renderInteractiveApp();
    await dropFile(container, guitarProFixtureFile('capo.gp4', buildSyntheticGuitarProBinary({
      version: 'gp4',
      title: 'Capo Song',
      tracks: [{ name: 'Guitar', program: 25, capo: 3, measures: [[{ notes: [{ string: 1, fret: 2 }] }]] }],
    })));

    expect(container.querySelector('.current-tab-summary')?.textContent).toContain('Capo 3');
    act(() => root.unmount());
  });

  it('keeps the browser file input when the desktop bridge is absent', () => {
    const { container, root } = renderInteractiveApp();
    expect(container.querySelector<HTMLInputElement>('input[type="file"]')).not.toBeNull();
    expect(container.querySelector<HTMLButtonElement>('button.drop-zone')).toBeNull();
    act(() => root.unmount());
  });

  it('restores persisted application preferences on launch', () => {
    saveAppPreferences({
      ...DEFAULT_APP_PREFERENCES,
      defaultTabView: 'tabrebel',
      guitarVolume: 45,
      isAutoScrollEnabled: false,
      isMetronomeEnabled: true,
      isPracticeOnionSkinEnabled: true,
      isSoundEnabled: false,
      isTinyLoopsOnionSkinEnabled: true,
      metronomeVolume: 35,
      neckOrientation: 'audience',
      onionSkinDepth: 4,
      visualMode: 'dark',
    });
    const { container, root, clickTab } = renderInteractiveApp();

    expect(container.querySelector('.app-shell.theme-dark')).not.toBeNull();
    clickTab('Settings');
    const settingRow = (label: string) => Array.from(
      container.querySelectorAll<HTMLElement>('.setting-row'),
    ).find((row) => row.querySelector('h3')?.textContent === label);

    expect(settingRow('Sound')?.textContent).toContain('Off');
    expect(settingRow('Metronome')?.textContent).toContain('On');
    expect(settingRow('Practice onion skin')?.textContent).toContain('On');
    expect(settingRow('Auto-scroll')?.textContent).toContain('Off');
    expect(settingRow('Default tab view')?.querySelector('button.selected')?.textContent).toBe('TabRebel');
    expect(settingRow('Neck orientation')?.querySelector('button.selected')?.textContent).toBe('Audience');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Guitar volume"]')?.value).toBe('45');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Metronome volume"]')?.value).toBe('35');

    expect(loadAppPreferences()).toEqual(expect.objectContaining({
      defaultTabView: 'tabrebel',
      isAutoScrollEnabled: false,
      visualMode: 'dark',
    }));
    act(() => root.unmount());
  });

  it('loads a native-dialog file through the desktop bridge', async () => {
    const openTabFile = vi.fn().mockResolvedValue({
      name: 'native-test.tab',
      data: new TextEncoder().encode(asciiTab),
    });
    Object.defineProperty(window, 'tabRebelDesktop', {
      configurable: true,
      value: { openTabFile },
    });
    const { container, root } = renderInteractiveApp();

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button.drop-zone')?.click();
    });

    expect(openTabFile).toHaveBeenCalledOnce();
    expect(container.textContent).toContain('native-test');
    expect(container.textContent).not.toContain('No tab loaded');
    act(() => root.unmount());
  });

  it('leaves the current state unchanged when the native dialog is canceled', async () => {
    Object.defineProperty(window, 'tabRebelDesktop', {
      configurable: true,
      value: { openTabFile: vi.fn().mockResolvedValue(null) },
    });
    const { container, root } = renderInteractiveApp();

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button.drop-zone')?.click();
    });

    expect(container.textContent).toContain('No tab loaded');
    expect(container.textContent).toContain('Load a .txt');
    act(() => root.unmount());
  });

  it('shows a safe error when the native dialog rejects', async () => {
    Object.defineProperty(window, 'tabRebelDesktop', {
      configurable: true,
      value: { openTabFile: vi.fn().mockRejectedValue(new Error('Native dialog failed.')) },
    });
    const { container, root } = renderInteractiveApp();

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button.drop-zone')?.click();
    });

    expect(container.textContent).toContain('Native dialog failed.');
    expect(container.textContent).toContain('No tab loaded');
    act(() => root.unmount());
  });

  it('imports a dropped file through the shared browser path', async () => {
    const { container, root } = renderInteractiveApp();
    const file = new File([asciiTab], 'dropped.tab', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => asciiTab });
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, 'dataTransfer', { value: { files: [file] } });

    await act(async () => {
      container.querySelector<HTMLElement>('.drop-zone')?.dispatchEvent(dropEvent);
    });

    expect(dropEvent.defaultPrevented).toBe(true);
    expect(container.textContent).toContain('dropped');
    expect(container.textContent).not.toContain('No tab loaded');
    act(() => root.unmount());
  });

  it('keeps alternate ASCII tuning and physical string mapping when saved', async () => {
    const dropDTab = [
      'e|--1------|',
      'B|---------|',
      'G|---------|',
      'D|---------|',
      'A|---------|',
      'D|--0------|',
    ].join('\n');
    const { container, root, clickButtonContaining } = renderInteractiveApp();
    const file = new File([dropDTab], 'drop-d.tab', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => dropDTab });

    await dropFile(container, file);
    clickButtonContaining('Save to library');

    const savedTab = loadLibrary()[0].tab;
    expect(savedTab.tracks[0].tuning).toEqual(['E', 'B', 'G', 'D', 'A', 'D']);
    expect(savedTab.tracks[0].notes.map((note) => [note.string, note.fret])).toEqual([
      [1, 1],
      [6, 0],
    ]);
    act(() => root.unmount());
  });

  it('warns about an invalid tab and does not load it', async () => {
    const { container, root } = renderInteractiveApp();
    const file = new File(['e|--0--|\nB|--1--|\nG|--0--|'], 'partial.tab', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => 'e|--0--|\nB|--1--|\nG|--0--|' });
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, 'dataTransfer', { value: { files: [file] } });

    await act(async () => {
      container.querySelector<HTMLElement>('.drop-zone')?.dispatchEvent(dropEvent);
    });

    expect(container.textContent).toContain(
      'Warning: This file was not loaded because no valid six-string tab block was found.',
    );
    expect(container.textContent).toContain('No tab loaded');
    expect(container.querySelector('[data-module-id="tab-display"]')).toBeNull();
    act(() => root.unmount());
  });

  it('keeps the current tab loaded when a replacement import is invalid', async () => {
    saveLibraryItem(makeImportedTab('current-valid-tab', 'Current Valid Tab'), 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining } = renderInteractiveApp();
    clickButtonContaining('Current Valid Tab');

    const file = new File(['not guitar tablature'], 'invalid.tab', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => 'not guitar tablature' });
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, 'dataTransfer', { value: { files: [file] } });

    await act(async () => {
      container.querySelector<HTMLElement>('.drop-zone')?.dispatchEvent(dropEvent);
    });

    expect(container.textContent).toContain(
      'Warning: This file was not loaded because no valid six-string tab block was found.',
    );
    expect(container.textContent).toContain('Current Valid Tab');
    expect(container.querySelector('[data-module-id="tab-display"]')).not.toBeNull();
    act(() => root.unmount());
  });

  it('imports a single compatible Guitar Pro track without opening the picker', async () => {
    const { container, root } = renderInteractiveApp();

    await dropFile(container, guitarProFixtureFile('synthetic-single.gp4', createSyntheticGp4SingleTrackBuffer()));

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain('Track: Lead Guitar.');
    expect(container.querySelector('[data-module-id="tab-display"]')).not.toBeNull();
    act(() => root.unmount());
  }, 10_000);

  it('selects, saves, and reopens a non-first Guitar Pro track', async () => {
    const { container, root } = renderInteractiveApp();

    await dropFile(container, guitarProFixtureFile('synthetic-multitrack.gp4', createSyntheticGp4MultiTrackBuffer()));

    const dialog = container.querySelector<HTMLElement>('.guitar-pro-track-dialog');
    const choices = Array.from(dialog?.querySelectorAll<HTMLButtonElement>('.guitar-pro-track-choice') ?? []);
    expect(dialog).not.toBeNull();
    expect(choices).toHaveLength(3);
    expect(choices[0].textContent).toContain('Track 1: Rhythm Guitar');
    expect(choices[0].textContent).toContain('Tuning: e B G D A E');
    expect(choices[0].textContent).toContain('16 notes');
    expect(document.activeElement).toBe(choices[0]);
    expect(dialog?.textContent).not.toContain('Bass');
    expect(dialog?.textContent).not.toContain('Drums');

    act(() => choices[1].click());

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain('Track: Harmonics.');
    const selectedTabText = container.querySelector<HTMLElement>('.tab-display')?.textContent;
    const saveButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.includes('Save to library'),
    );
    act(() => saveButton?.click());

    const saved = loadLibrary();
    expect(saved).toHaveLength(1);
    expect(saved[0].tab.tracks).toHaveLength(1);
    expect(saved[0].tab.tracks[0].name).toBe('Harmonics');
    expect(saved[0].tab.tracks[0].notes).toHaveLength(8);

    act(() => root.unmount());
    const reopened = renderInteractiveApp();
    reopened.clickButtonContaining(saved[0].title);
    expect(reopened.container.querySelector<HTMLElement>('.tab-display')?.textContent).toBe(selectedTabText);
    expect(loadLibrary()[0].tab.tracks[0].name).toBe('Harmonics');
    act(() => reopened.root.unmount());
  });

  it('cancels Guitar Pro track selection without changing practice state', async () => {
    saveLibraryItem(makeImportedTab('current-before-picker', 'Current Before Picker'), 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining, clickButtonWithTitle, clickTab } = renderInteractiveApp();
    clickButtonContaining('Current Before Picker');
    clickButtonWithTitle('Play');

    await dropFile(container, guitarProFixtureFile('synthetic-multitrack.gp4', createSyntheticGp4MultiTrackBuffer()));

    expect(container.querySelector('.guitar-pro-track-dialog')).not.toBeNull();
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Close track selection"]')).not.toBeNull();
    const cancelButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === 'Cancel',
    );
    expect(cancelButton).toBeDefined();
    expect(container.textContent).toContain('Current Before Picker');
    act(() => cancelButton?.click());

    expect(container.querySelector('.guitar-pro-track-dialog')).toBeNull();
    expect(container.textContent).toContain('Current Before Picker');
    expect(container.querySelector<HTMLButtonElement>('button[title="Pause"]')).not.toBeNull();
    expect(loadLibrary()).toHaveLength(1);

    await dropFile(container, guitarProFixtureFile('synthetic-multitrack.gp4', createSyntheticGp4MultiTrackBuffer()));
    expect(container.querySelector('.guitar-pro-track-dialog')).not.toBeNull();
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })));

    expect(container.querySelector('.guitar-pro-track-dialog')).toBeNull();
    expect(container.textContent).toContain('Track selection canceled. No new tab was loaded.');
    expect(container.textContent).toContain('Current Before Picker');
    expect(container.querySelector<HTMLButtonElement>('button[title="Pause"]')).not.toBeNull();
    expect(loadLibrary()).toHaveLength(1);
    clickTab('Tiny Loops');
    expect(container.textContent).toContain('Current Before Picker');
    expect(container.textContent).toContain('Imported Tab Loops');
    act(() => root.unmount());
  });

  it('rejects a Guitar Pro file with no compatible guitar programs without replacing the current tab', async () => {
    saveLibraryItem(makeImportedTab('current-before-rejection', 'Current Before Rejection'), 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining } = renderInteractiveApp();
    clickButtonContaining('Current Before Rejection');

    await dropFile(container, guitarProFixtureFile('piano-only.gp3', createSyntheticGp3NoGuitarBuffer()));

    expect(container.querySelector('.guitar-pro-track-dialog')).toBeNull();
    expect(container.textContent).toContain(
      'Warning: This file was not loaded because no compatible six-string guitar track with note events was found.',
    );
    expect(container.textContent).toContain('Current Before Rejection');
    expect(loadLibrary()).toHaveLength(1);
    act(() => root.unmount());
  });
});

describe('App navigation tabs', () => {
  it('opens keyboard shortcut help from the app header and closes it accessibly', () => {
    const { container, root } = renderInteractiveApp();
    const helpButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Show keyboard shortcuts"]',
    );

    expect(helpButton).not.toBeNull();
    expect(container.querySelector('.keyboard-shortcuts-dialog')).toBeNull();

    act(() => helpButton?.click());

    const dialog = container.querySelector<HTMLElement>('.keyboard-shortcuts-dialog');
    const shortcutKeys = Array.from(dialog?.querySelectorAll('kbd') ?? []).map(
      (key) => key.textContent,
    );
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.textContent).toContain('Keyboard shortcuts');
    expect(dialog?.textContent).toContain('Play or pause');
    expect(dialog?.textContent).toContain('Toggle the metronome');
    expect(dialog?.textContent).toContain('Set the Tiny Loop start');
    expect(shortcutKeys).toEqual(['Space', '←', '→', 'R', 'M', '[', ']', 'Ctrl', 'V']);
    expect(document.activeElement).toBe(
      dialog?.querySelector<HTMLButtonElement>('button[aria-label="Close keyboard shortcuts"]'),
    );

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })));
    expect(container.querySelector('.keyboard-shortcuts-dialog')).toBeNull();

    act(() => helpButton?.click());
    const closeButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Close keyboard shortcuts"]',
    );
    act(() => closeButton?.click());
    expect(container.querySelector('.keyboard-shortcuts-dialog')).toBeNull();

    act(() => root.unmount());
  });

  it('starts on the Practice page with website-style navigation tabs', () => {
    const { container, root } = renderInteractiveApp();

    const brand = container.querySelector('.app-brand');
    expect(brand?.querySelector('h1')?.textContent).toBe('TabRebel');
    expect(brand?.textContent).toContain('Six-string ASCII tab practice');
    expect(Array.from(container.querySelectorAll('[role="tab"]')).map((tab) => tab.textContent)).toEqual([
      'Practice',
      'Library',
      'Tiny Loops',
      'Scales',
      'Chords',
      'Settings',
    ]);
    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Practice',
    );
    expect(container.textContent).toContain('No tab loaded');
    expect(container.textContent).toContain('Practice Controls');
    expect(container.textContent).toContain('Saved Tabs');
    expect(
      Array.from(container.querySelectorAll<HTMLElement>('.side-panel [data-module-id]')).map(
        (module) => module.dataset.moduleId,
      ),
    ).toEqual(['import', 'saved-tabs', 'practice-controls']);
    expect(container.textContent).toContain('Sound On');
    expect(container.textContent).toContain('Metronome Off');
    expect(container.textContent).toContain('Onion Skin Off');
    expect(container.querySelector('[aria-label="Future import formats"]')).toBeNull();
    expect(container.textContent).not.toContain('MusicXML import: future');
    expect(container.textContent).not.toContain('PowerTab import: future');
    expect(container.textContent).not.toContain('String Labels');

    act(() => root.unmount());
  });

  it('preserves the app shell DOM while imported playback advances', () => {
    saveLibraryItem(makeImportedTab('shell-render-probe', 'Shell Render Probe'), 120, 'normal', 'player', 0);
    let shellCommitCount = 0;
    const { container, root, clickButtonContaining, clickButtonWithTitle } = renderInteractiveApp(
      () => {
        shellCommitCount += 1;
      },
    );
    clickButtonContaining('Shell Render Probe');
    const appHeader = container.querySelector('.app-header');
    const pageTabs = container.querySelector('.page-tabs');
    shellCommitCount = 0;

    clickButtonWithTitle('Next note');

    expect(shellCommitCount).toBe(0);
    expect(container.querySelector('.app-header')).toBe(appHeader);
    expect(container.querySelector('.page-tabs')).toBe(pageTabs);
    expect(container.querySelector('.workbench .playback-position')?.textContent).toBe('2 / 2');

    act(() => root.unmount());
  });

  it('shows a safe warning when saving exceeds browser storage quota', () => {
    saveLibraryItem(makeImportedTab('quota-probe', 'Quota Probe'), 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining } = renderInteractiveApp();
    clickButtonContaining('Quota Probe');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full.', 'QuotaExceededError');
    });

    clickButtonContaining('Save to library');
    setItem.mockRestore();

    expect(container.textContent).toContain(
      'The library could not be updated because this device has no available browser storage.',
    );
    expect(loadLibrary().map((item) => item.id)).toEqual(['quota-probe']);

    act(() => root.unmount());
  });

  it('switches between Library, Tiny Loops, Scales, Chords, and Settings pages', () => {
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickTab('Tiny Loops');
    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Tiny Loops',
    );
    expect(container.textContent).toContain('Tiny Loops');
    expect(container.textContent).toContain('Focused loop practice');
    expect(container.textContent).toContain('Import a tab');
    expect(container.textContent).toContain('Choose a saved tab');
    expect(container.querySelector('[data-module-id="guitar-neck"]')).toBeNull();
    expect(container.querySelector('[data-module-id="tab-display"]')).toBeNull();
    expect(container.querySelector('[aria-label="Tiny Loops playback"]')).toBeNull();
    expect(container.textContent).not.toContain('Scale Viewer');
    expect(container.querySelector('.scale-practice-section')).toBeNull();

    clickButtonContaining('Choose a saved tab');
    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Library',
    );
    expect(container.querySelector('.library-page')).not.toBeNull();
    expect(container.textContent).toContain('Search, favorite, back up, and reopen tabs stored on this device.');

    clickTab('Scales');
    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Scales',
    );
    expect(container.textContent).toContain('Scale Practice');
    expect(container.textContent).toContain('Guitar Neck');
    expect(container.textContent).not.toContain('Scale Viewer');
    expect(container.querySelector('.neck-section')).not.toBeNull();
    expect(container.querySelector('.guitar-neck')).not.toBeNull();
    expect(container.querySelector('.neck-board')).not.toBeNull();
    expect(container.querySelector('.scale-practice-section')).toBeNull();
    expect(container.querySelector('.scale-practice-fretboard')).toBeNull();

    clickTab('Chords');
    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Chords',
    );
    expect(container.textContent).toContain('Chords');
    expect(container.textContent).toContain('Guitar Chords');
    expect(container.textContent).toContain('Chords in the key of C');

    clickTab('Settings');
    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Settings',
    );
    expect(container.textContent).toContain('App Settings');
    expect(container.textContent).toContain('Visual mode');
    expect(container.textContent).toContain('Tab string style');
    expect(container.textContent).toContain('Traditional');
    expect(container.textContent).toContain('Solid Lines');
    expect(container.textContent).toContain('Guitar tone');
    expect(container.textContent).toContain('Clean Electric');
    expect(container.textContent).toContain('Synthetic Pluck');
    expect(container.textContent).toContain('Guitar volume');
    expect(container.textContent).toContain('Metronome volume');
    expect(container.textContent).toContain('Practice onion skin');
    expect(container.textContent).toContain('Notes ahead');
    expect(container.textContent).not.toContain('String labels');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Guitar volume"]')?.value).toBe('70');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Metronome volume"]')?.value).toBe('70');
    const guitarTone = Array.from(container.querySelectorAll<HTMLFieldSetElement>('fieldset')).find((fieldset) =>
      fieldset.querySelector('legend')?.textContent === 'Guitar tone',
    );
    expect(guitarTone?.querySelector('button.selected')?.textContent).toBe('Synthetic Pluck');
    const tabStringStyle = Array.from(container.querySelectorAll<HTMLFieldSetElement>('fieldset')).find((fieldset) =>
      fieldset.querySelector('legend')?.textContent === 'Tab string style',
    );
    expect(tabStringStyle?.querySelector('button.selected')?.textContent).toBe('Traditional');
    const notesAhead = Array.from(container.querySelectorAll<HTMLFieldSetElement>('fieldset')).find((fieldset) =>
      fieldset.querySelector('legend')?.textContent === 'Notes ahead',
    );
    expect(Array.from(notesAhead?.querySelectorAll('button') ?? []).map((button) => button.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(notesAhead?.querySelector('button.selected')?.textContent).toBe('2');

    act(() => root.unmount());
  });

  it('searches Library identity fields and synchronizes favorites with Practice', () => {
    const alpha = makeImportedTab('library-search-alpha', 'Alpha Song');
    alpha.artist = 'Jimi Hendrix';
    alpha.sourceFileName = 'wing-study.gp5';
    saveLibraryItem(alpha, 120, 'normal', 'player', 0);
    saveLibraryItem(makeImportedTab('library-search-beta', 'Beta Song'), 100, 'normal', 'player', 0);
    updateLibraryItemSourceLocation('library-search-alpha', 'C:\\Secret\\Archive');

    const { container, root, clickButtonContaining, clickTab } = renderInteractiveApp();
    clickButtonContaining('Manage Library');
    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Library',
    );
    expect(Array.from(container.querySelectorAll('.library-item-open strong')).map(
      (title) => title.textContent,
    )).toEqual(['Alpha Song', 'Beta Song']);

    const search = container.querySelector<HTMLInputElement>('input[aria-label="Search saved tabs"]');
    expect(search).not.toBeNull();
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
        search,
        'HENDRIX',
      );
      search?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('Alpha Song');
    expect(container.textContent).not.toContain('Beta Song');

    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
        search,
        'Secret',
      );
      search?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('No saved tabs match this search.');

    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(search, '');
      search?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const addFavorite = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add Alpha Song to favorites"]',
    );
    act(() => addFavorite?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(loadLibrary().find((item) => item.id === alpha.id)?.isFavorite).toBe(true);

    const favoritesView = Array.from(
      container.querySelectorAll<HTMLButtonElement>('.library-view-control button'),
    ).find((button) => button.textContent === 'Favorites');
    act(() => favoritesView?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(Array.from(container.querySelectorAll('.library-item-open strong')).map(
      (title) => title.textContent,
    )).toEqual(['Alpha Song']);

    clickTab('Practice');
    expect(container.querySelector('[aria-label="Favorite saved tabs"]')?.textContent).toContain('Alpha Song');
    expect(container.querySelector('.saved-tabs-panel button[title="Edit file location"]')).toBeNull();
    expect(container.querySelector('.saved-tabs-panel button[title="Delete saved tab"]')).toBeNull();
    const removeFavorite = container.querySelector<HTMLButtonElement>(
      '.saved-tabs-panel button[aria-label="Remove Alpha Song from favorites"]',
    );
    act(() => removeFavorite?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(loadLibrary().find((item) => item.id === alpha.id)?.isFavorite).toBe(false);
    expect(container.querySelector('[aria-label="Favorite saved tabs"]')).toBeNull();

    clickTab('Library');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Search saved tabs"]')?.value).toBe('');
    expect(
      container.querySelector<HTMLButtonElement>('.library-view-control button[aria-selected="true"]')?.textContent,
    ).toBe('All');

    act(() => root.unmount());
  });

  it('orders the Recent view by last opened and touches a tab opened from Library', () => {
    saveLibraryItem(makeImportedTab('library-recent-alpha', 'Alpha Recent'), 120, 'normal', 'player', 0);
    saveLibraryItem(makeImportedTab('library-recent-beta', 'Beta Recent'), 120, 'normal', 'player', 0);
    const datedItems = loadLibrary().map((item) => ({
      ...item,
      dateLastOpened: item.id === 'library-recent-alpha'
        ? '2026-01-01T00:00:00.000Z'
        : '2026-02-01T00:00:00.000Z',
    }));
    localStorage.setItem('tabrebel.library.v1', JSON.stringify(datedItems));

    const { container, root, clickTab } = renderInteractiveApp();
    clickTab('Library');
    const recentView = Array.from(
      container.querySelectorAll<HTMLButtonElement>('.library-view-control button'),
    ).find((button) => button.textContent === 'Recent');
    act(() => recentView?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(Array.from(container.querySelectorAll('.library-item-open strong')).map(
      (title) => title.textContent,
    )).toEqual(['Beta Recent', 'Alpha Recent']);

    const alphaCard = Array.from(container.querySelectorAll<HTMLElement>('.library-item')).find(
      (card) => card.querySelector('strong')?.textContent === 'Alpha Recent',
    );
    const alphaOpen = alphaCard?.querySelector<HTMLButtonElement>('.primary-action');
    act(() => alphaOpen?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Practice',
    );
    expect(container.textContent).toContain('Alpha Recent');
    expect(loadLibrary().find((item) => item.id === 'library-recent-alpha')?.dateLastOpened)
      .not.toBe('2026-01-01T00:00:00.000Z');

    act(() => root.unmount());
  });

  it('updates practice controls and visual mode from settings', () => {
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Sound On');
    expect(container.textContent).toContain('Sound Off');

    clickTab('Settings');
    const darkMode = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === 'Dark',
    );
    const solidLines = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === 'Solid Lines',
    );
    expect(darkMode).toBeDefined();
    expect(solidLines).toBeDefined();
    act(() => darkMode?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    act(() => solidLines?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(container.querySelector('.app-shell')?.classList.contains('theme-dark')).toBe(true);
    expect(container.querySelector('.app-shell')?.classList.contains('tab-string-style-solid')).toBe(true);

    clickTab('Practice');
    expect(container.textContent).toContain('Sound Off');

    act(() => root.unmount());
  });

  it('switches between the CC0 clean guitar and the synthetic fallback', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Settings');
    expect(container.textContent).toContain('Use the compact modeled plucked-string sound.');

    const cleanTone = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === 'Clean Electric',
    );
    expect(cleanTone).toBeDefined();
    act(() => cleanTone?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(container.textContent).toContain('Clean guitar is unavailable. TabRebel is using Synthetic Pluck.');

    const syntheticTone = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === 'Synthetic Pluck',
    );
    expect(syntheticTone).toBeDefined();
    act(() => syntheticTone?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(syntheticTone?.classList.contains('selected')).toBe(true);
    expect(container.textContent).toContain('Use the compact modeled plucked-string sound.');

    act(() => root.unmount());
  });

  it('updates onion-skin settings from the Settings page', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Settings');
    const onionRow = Array.from(container.querySelectorAll<HTMLElement>('.setting-row')).find((row) =>
      row.textContent?.includes('Practice onion skin'),
    );
    const onionToggle = onionRow?.querySelector<HTMLButtonElement>('button');
    expect(onionToggle).toBeDefined();
    act(() => onionToggle?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(container.textContent).toContain('Practice onion skin');
    expect(onionRow?.textContent).toContain('On');

    const notesAhead = Array.from(container.querySelectorAll<HTMLFieldSetElement>('fieldset')).find((fieldset) =>
      fieldset.querySelector('legend')?.textContent === 'Notes ahead',
    );
    const fourSteps = Array.from(notesAhead?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent === '4',
    );
    expect(fourSteps).toBeDefined();
    act(() => fourSteps?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(notesAhead?.querySelector('button.selected')?.textContent).toBe('4');

    act(() => root.unmount());
  });

  it('updates onion-skin from the Practice page quick controls', () => {
    const { container, root, clickButtonContaining, clickTab } = renderInteractiveApp();

    clickButtonContaining('Onion Skin Off');
    expect(container.textContent).toContain('Onion Skin On');

    clickTab('Settings');
    const onionRow = Array.from(container.querySelectorAll<HTMLElement>('.setting-row')).find((row) =>
      row.textContent?.includes('Practice onion skin'),
    );

    expect(onionRow?.textContent).toContain('On');

    act(() => root.unmount());
  });

  it('updates the shared neck orientation from the Scales page', () => {
    saveLibraryItem(
      makeImportedTab('library-tab-scales-orientation', 'Shared Orientation Riff'),
      100,
      'normal',
      'player',
      0,
    );
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Shared Orientation Riff');
    clickTab('Scales');

    const scalesNeck = () => container.querySelector<SVGElement>('.scales-page .guitar-neck');
    expect(scalesNeck()?.getAttribute('aria-label')).toContain('player view guitar neck');
    expect(container.querySelector('.scales-page .player-toolbar')).toBeNull();
    expect(container.querySelector('.scales-page .neck-section .scale-controls')).not.toBeNull();

    const audienceButton = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        '.scales-page .neck-section .scale-controls .segmented-control button',
      ),
    ).find((button) => button.textContent === 'Audience');
    expect(audienceButton).toBeDefined();
    act(() => audienceButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(scalesNeck()?.getAttribute('aria-label')).toContain('audience view guitar neck');

    clickTab('Practice');
    expect(container.querySelector<SVGElement>('.guitar-neck')?.getAttribute('aria-label')).toContain(
      'audience view guitar neck',
    );

    act(() => root.unmount());
  });

  it('opens the Scales page with C major selected after a tab is loaded', () => {
    saveLibraryItem(makeImportedTab('library-tab-scales-default', 'Scales Default Riff'), 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining, clickTab } = renderInteractiveApp();

    clickButtonContaining('Scales Default Riff');
    expect(container.querySelector('.workbench .scale-marker')).toBeNull();

    clickTab('Scales');

    expect(container.querySelector<HTMLSelectElement>('.scales-page select[aria-label="Root"]')?.value).toBe('C');
    expect(container.querySelector<HTMLSelectElement>('.scales-page select[aria-label="Scale"]')?.value).toBe(
      'major',
    );
    expect(container.querySelectorAll('.scales-page .scale-marker').length).toBeGreaterThan(1);
    expect(container.querySelector<SVGElement>('.scales-page .guitar-neck')?.getAttribute('aria-label')).toContain(
      'showing C Major Scale',
    );

    act(() => root.unmount());
  });

  it('browses chord families and variants by key', () => {
    const { container, root, clickTab } = renderInteractiveApp();
    clickTab('Chords');

    const keySelector = container.querySelector<HTMLSelectElement>('.chords-page select[aria-label="Key or root"]');
    expect(keySelector?.value).toBe('C');
    expect(container.querySelectorAll('.chord-browser-grid .chord-diagram-card')).toHaveLength(7);
    expect(container.querySelector('.chord-browser-grid svg')?.getAttribute('aria-label')).toContain('C chord:');
    expect(container.textContent).toContain('How to read the diagrams');

    act(() => {
      keySelector!.value = 'F#m';
      keySelector!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.textContent).toContain('Chords in the key of F♯m');
    expect(container.textContent).toContain('G♯dim');
    expect(container.textContent).toContain('C♯');

    const variantsButton = Array.from(container.querySelectorAll<HTMLButtonElement>('.chord-browser-controls button'))
      .find((button) => button.textContent === 'Chord variants');
    expect(variantsButton).toBeDefined();
    act(() => variantsButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(container.textContent).toContain('F♯m chord variants');
    expect(container.querySelectorAll('.chord-browser-grid .chord-diagram-card')).toHaveLength(6);
    expect(container.textContent).toContain('F♯m(add9)');
    expect(variantsButton?.classList.contains('selected')).toBe(true);

    act(() => root.unmount());
  });

  it('shows a scale selected on Scales when returning to Practice', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    expect(container.querySelector('.scale-selector-module')).toBeNull();
    expect(container.querySelector<SVGElement>('.guitar-neck')?.getAttribute('aria-label')).toBe(
      'player view guitar neck, frets 0–12',
    );

    clickTab('Scales');
    const rootSelector = container.querySelector<HTMLSelectElement>('.scales-page select[aria-label="Root"]');
    const scaleSelector = container.querySelector<HTMLSelectElement>('.scales-page select[aria-label="Scale"]');
    expect(rootSelector).not.toBeNull();
    expect(scaleSelector).not.toBeNull();

    act(() => {
      rootSelector!.value = 'D';
      rootSelector!.dispatchEvent(new Event('change', { bubbles: true }));
      scaleSelector!.value = 'minor';
      scaleSelector!.dispatchEvent(new Event('change', { bubbles: true }));
    });

    clickTab('Practice');
    expect(container.querySelector('.scale-selector-module')).toBeNull();
    expect(container.querySelector<SVGElement>('.guitar-neck')?.getAttribute('aria-label')).toContain(
      'showing D Minor Scale',
    );
    expect(container.querySelectorAll('.scale-marker').length).toBeGreaterThan(0);

    act(() => root.unmount());
  });

  it('shows the Practice playback toolbar on Scales after Create is pressed', () => {
    saveLibraryItem(
      makeImportedTab('library-tab-scales-toolbar', 'Scale Toolbar Riff'),
      100,
      'normal',
      'player',
      0,
    );
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Scale Toolbar Riff');
    clickTab('Scales');

    const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
    expect(createButton?.textContent).toBe('Create');
    expect(container.querySelector('.scales-page > .neck-section + .scales-create-row')).not.toBeNull();
    expect(container.querySelector<HTMLElement>('.scales-page .player-toolbar')).toBeNull();

    act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const toolbar = container.querySelector<HTMLElement>('.scales-page .player-toolbar');
    expect(toolbar).not.toBeNull();
    expect(toolbar?.textContent).toContain('Metronome');
    expect(toolbar?.querySelector('[aria-label="Playback controls"]')).not.toBeNull();
    expect(toolbar?.querySelectorAll('.step-controls button')).toHaveLength(5);
    expect(toolbar?.querySelector('button[title="Play"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[title="Loop off"]')).not.toBeNull();
    expect(toolbar?.querySelector('input[aria-label="Playback position"]')).toBeNull();
    expect(toolbar?.querySelector('.step-controls > span')).toBeNull();
    expect(toolbar?.querySelector('button[title="Previous note"]')).toBeNull();
    expect(toolbar?.querySelector('button[title="Next note"]')).toBeNull();
    const displaySelector = toolbar?.querySelector('[aria-label="Scale display selection"]');
    expect(displaySelector?.querySelector('button[aria-label="Both"]')?.textContent).toBe('B');
    expect(displaySelector?.querySelector('button[aria-label="Guitar Neck"]')?.textContent).toBe('G');
    expect(displaySelector?.querySelector('button[aria-label="Tab"]')?.textContent).toBe('T');
    expect(container.querySelector('.scales-page .neck-section .segmented-control')?.textContent).toContain('Audience');
    const scalesTabHeading = container.querySelector('.scales-page .tab-heading.view-control-end');
    expect(scalesTabHeading).not.toBeNull();
    expect(scalesTabHeading?.querySelector('.segmented-control')?.textContent).toContain('TabRebel');

    const playButton = toolbar?.querySelector<HTMLButtonElement>('button[title="Play"]');
    expect(playButton).toBeDefined();
    act(() => playButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(container.querySelector('.scales-page .player-toolbar button[title="Pause"]')).not.toBeNull();
    expect(container.querySelector('.scales-create-row')).toBeNull();

    act(() => root.unmount());
  });

  it('shows generated scale notes in the Scales tab display after Create is pressed', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Scales');

    expect(container.querySelector('.scales-page .tab-section')).toBeNull();

    const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
    act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const tabSection = container.querySelector<HTMLElement>('.scales-page .tab-section');
    const tabDisplay = container.querySelector<HTMLElement>('.scales-page .tab-display');
    const playbackOptions = container.querySelector<HTMLElement>('.scales-page .scales-playback-options');
    const playbackToolbar = container.querySelector<HTMLElement>('.scales-page .player-toolbar');
    const generatedMain = container.querySelector<HTMLElement>('.scales-page .scales-generated-main');
    const selectorPanel = container.querySelector<HTMLElement>('.scales-page .scales-selector-panel');
    const guitarNeck = container.querySelector<HTMLElement>('.scales-page .neck-section');
    expect(tabSection).not.toBeNull();
    expect(tabDisplay).not.toBeNull();
    expect(playbackOptions?.textContent).toContain('Tempo');
    expect(generatedMain?.firstElementChild).toBe(selectorPanel);
    expect(selectorPanel?.nextElementSibling).toBe(playbackToolbar);
    expect(playbackToolbar?.querySelectorAll('.step-controls button')).toHaveLength(5);
    expect(playbackToolbar?.querySelector('.step-controls > span')).toBeNull();
    expect(playbackToolbar?.querySelector('.playback-slider')).toBeNull();
    expect(playbackToolbar?.querySelector('button[title="Previous note"]')).toBeNull();
    expect(playbackToolbar?.querySelector('button[title="Next note"]')).toBeNull();
    expect(playbackToolbar?.nextElementSibling).toBe(guitarNeck);
    expect(guitarNeck?.nextElementSibling).toBe(tabSection);
    expect(tabSection?.textContent).toContain('Tab Display');
    expect(tabSection?.querySelector('.technique-hints')).toBeNull();
    expect(guitarNeck?.querySelector('.technique-hints')).toBeNull();
    expect(tabSection?.querySelector('.notes-button')).toBeNull();
    expect(tabSection?.textContent).not.toContain('File notes');
    expect(
      Array.from(tabDisplay?.querySelectorAll('.sticky-string-label') ?? []).map((label) => label.textContent),
    ).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
    expect(tabDisplay?.textContent).toMatch(/[0-9]/);

    const displaySelector = playbackToolbar?.querySelector('[aria-label="Scale display selection"]');
    const clickDisplay = (accessibleLabel: string) => {
      const button = displaySelector?.querySelector<HTMLButtonElement>(`button[aria-label="${accessibleLabel}"]`);
      act(() => button?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    };
    clickDisplay('Tab');
    expect(container.querySelector('.scales-page .neck-section')).toBeNull();
    expect(container.querySelector('.scales-page .tab-section')).not.toBeNull();
    clickDisplay('Guitar Neck');
    expect(container.querySelector('.scales-page .neck-section')).not.toBeNull();
    expect(container.querySelector('.scales-page .tab-section')).toBeNull();
    clickDisplay('Both');
    expect(container.querySelector('.scales-page .neck-section')).not.toBeNull();
    expect(container.querySelector('.scales-page .tab-section')).not.toBeNull();

    const playButton = container.querySelector<HTMLButtonElement>('.scales-page .player-toolbar button[title="Play"]');
    expect(playButton).toBeDefined();
    act(() => playButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(container.querySelector('.scales-page .active-tab-note')).not.toBeNull();
    expect(container.querySelector('.scales-page .guitar-neck .note-marker')).not.toBeNull();

    act(() => root.unmount());
  });

  it('retains a generated Scales practice tab across page navigation', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Scales');
    const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
    act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const generatedText = container.querySelector<HTMLElement>('.scales-page .tab-display')?.textContent;
    expect(generatedText).toMatch(/[0-9]/);
    const tabOnlyButton = container.querySelector<HTMLButtonElement>(
      '.scales-page [aria-label="Scale display selection"] button[aria-label="Tab"]',
    );
    act(() => tabOnlyButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(container.querySelector('.scales-page .neck-section')).toBeNull();

    clickTab('Chords');
    expect(container.querySelector('.scales-page')).toBeNull();
    clickTab('Scales');

    expect(container.querySelector<HTMLElement>('.scales-page .tab-display')?.textContent).toBe(generatedText);
    expect(container.querySelector('.scales-page .neck-section')).toBeNull();
    expect(container.querySelector(
      '.scales-page [aria-label="Scale display selection"] button[aria-label="Tab"].selected',
    )).not.toBeNull();
    expect(container.querySelector('.scales-page .player-toolbar')).not.toBeNull();
    expect(container.querySelector('.scales-create-row')).toBeNull();

    act(() => root.unmount());
  });

  it('clears the generated Scales practice tab and restores Create when the scale changes', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Scales');

    const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
    act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(container.querySelector('.scales-page .tab-section')).not.toBeNull();
    expect(container.querySelector('.scales-page .player-toolbar')).not.toBeNull();
    expect(container.querySelector('.scales-create-row')).toBeNull();

    const scaleSelect = container.querySelector<HTMLSelectElement>('.scales-page select[aria-label="Scale"]');
    expect(scaleSelect).toBeDefined();
    act(() => {
      if (scaleSelect) {
        scaleSelect.value = 'minor';
        scaleSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    expect(container.querySelector('.scales-page .tab-section')).toBeNull();
    expect(container.querySelector('.scales-page .player-toolbar')).toBeNull();
    expect(container.querySelector<HTMLButtonElement>('.scales-create-row button')?.textContent).toBe('Create');

    act(() => root.unmount());
  });

  it('shows tempo controls for generated Scales practice tabs', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Scales');

    expect(container.textContent).not.toContain('Tempo');

    const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
    act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const tempoPanel = Array.from(container.querySelectorAll<HTMLElement>('.scales-page .panel')).find((panel) =>
      panel.textContent?.includes('Tempo'),
    );
    expect(tempoPanel).toBeDefined();
    expect(container.querySelector('.scales-page .scales-tempo-area > .panel')).toBe(tempoPanel);
    expect(tempoPanel?.textContent).toContain('120 BPM');
    expect(tempoPanel?.textContent).toContain('Original 120 BPM');

    const fasterButton = Array.from(tempoPanel?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent === '+1',
    );
    expect(fasterButton).toBeDefined();
    act(() => fasterButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(tempoPanel?.textContent).toContain('121 BPM');

    act(() => root.unmount());
  });

  it('selects Scales practice methods and uses Bars for interval practice', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Scales');

    const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
    act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const playableNoteCount = () => new Set(
      Array.from(
        container.querySelectorAll<HTMLElement>('.scales-page [data-playable-tab-note="true"]'),
        (cell) => cell.dataset.tabNoteId,
      ),
    ).size;
    expect(playableNoteCount()).toBe(32);

    const methodPanel = Array.from(container.querySelectorAll<HTMLElement>('.scales-page .panel')).find((panel) =>
      panel.textContent?.includes('Method'),
    );
    expect(methodPanel).toBeDefined();
    expect(methodPanel?.querySelector('button.selected')?.textContent).toBe('Run');

    const thirdsButton = Array.from(methodPanel?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent === 'Thirds',
    );
    expect(thirdsButton).toBeDefined();
    act(() => thirdsButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(playableNoteCount()).toBe(8);

    const barsPanel = Array.from(container.querySelectorAll<HTMLElement>('.scales-page .panel')).find((panel) =>
      panel.textContent?.includes('Bars'),
    );
    expect(barsPanel).toBeDefined();
    expect(container.querySelector('.scales-page .scales-playback-options .scales-bars-panel')).toBe(barsPanel);

    const fourBarsButton = Array.from(barsPanel?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent === '4',
    );
    expect(fourBarsButton).toBeDefined();
    act(() => fourBarsButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(playableNoteCount()).toBe(32);
    expect(thirdsButton?.classList.contains('selected')).toBe(true);
    expect(fourBarsButton?.classList.contains('selected')).toBe(true);

    act(() => root.unmount());
  });

  it('applies tempo changes to generated Scales playback timing', () => {
    vi.useFakeTimers();
    try {
      const { container, root, clickTab } = renderInteractiveApp();

      clickTab('Scales');

      const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
      act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

      const tempoPanel = Array.from(container.querySelectorAll<HTMLElement>('.scales-page .panel')).find((panel) =>
        panel.textContent?.includes('Tempo'),
      );
      const halfTempoButton = Array.from(tempoPanel?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
        (button) => button.textContent === '1/2',
      );
      expect(halfTempoButton).toBeDefined();
      act(() => halfTempoButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      expect(tempoPanel?.textContent).toContain('60 BPM');

      const activeNoteId = () =>
        container.querySelector<HTMLElement>('.scales-page [data-active-tab-note="true"]')?.dataset.tabNoteId;
      const playButton = container.querySelector<HTMLButtonElement>('.scales-page .player-toolbar button[title="Play"]');
      expect(playButton).toBeDefined();
      act(() => playButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

      const firstActiveNoteId = activeNoteId();
      expect(firstActiveNoteId).toBeDefined();
      act(() => vi.advanceTimersByTime(300));
      expect(activeNoteId()).toBe(firstActiveNoteId);

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('plays generated scale note audio from the Scales playback toolbar', () => {
    const audio = installAudioContextSpy();
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Scales');

    const createButton = container.querySelector<HTMLButtonElement>('.scales-create-row button');
    act(() => createButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const playButton = container.querySelector<HTMLButtonElement>('.scales-page .player-toolbar button[title="Play"]');
    expect(playButton).toBeDefined();
    act(() => playButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(audio.getStartedSourceCount()).toBeGreaterThan(0);

    act(() => root.unmount());
  });

  it('opens saved tab items directly from the Practice page', () => {
    const savedTab = makeImportedTab('library-tab-1', 'Saved Riff');
    savedTab.warnings = ['This imported warning should stay out of the workspace.'];
    saveLibraryItem(savedTab, 100, 'tabrebel', 'audience', 0);
    const { container, root, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Saved Riff');

    expect(container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Practice',
    );
    expect(container.textContent).toContain('Tab Display');
    expect(container.textContent).toContain('Saved Riff');
    expect(container.querySelector('.current-tab-meta')).toBeNull();
    expect(container.querySelector('.warning-list')).toBeNull();
    expect(container.textContent).not.toContain('This imported warning should stay out of the workspace.');
    expect(container.querySelector('.player-toolbar .segmented-control')).toBeNull();
    const neckSwitch = container.querySelector('.neck-section .segmented-control');
    expect(neckSwitch?.textContent).toContain('Player');
    expect(neckSwitch?.textContent).toContain('Audience');
    expect(neckSwitch?.querySelector('button.selected')?.textContent).toBe('Audience');
    const tabSwitch = container.querySelector('.tab-heading-main .segmented-control');
    expect(tabSwitch?.textContent).toContain('Normal');
    expect(tabSwitch?.textContent).toContain('TabRebel');
    expect(tabSwitch?.querySelector('button.selected')?.textContent).toBe('TabRebel');

    act(() => root.unmount());
  });

  it('auto-pages the Practice neck when playback steps cross fret 12', () => {
    vi.useFakeTimers();
    try {
      const tab = makeImportedTab('library-tab-high-frets', 'High Fret Riff');
      tab.tracks[0].notes[0].fret = 12;
      tab.tracks[0].notes[1].fret = 13;
      saveLibraryItem(tab, 120, 'normal', 'player', 0);
      const { container, root, clickButtonContaining, clickButtonWithTitle } = renderInteractiveApp();

      clickButtonContaining('High Fret Riff');
      act(() => vi.advanceTimersByTime(0));
      expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 0–12');

      clickButtonWithTitle('Next note');
      expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 13–24');

      clickButtonWithTitle('Previous note');
      expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 0–12');

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('applies Practice tempo changes to imported-tab playback timing', () => {
    vi.useFakeTimers();
    try {
      saveLibraryItem(
        makeImportedTab('library-tab-practice-tempo', 'Practice Tempo Riff'),
        120,
        'normal',
        'player',
        0,
      );
      const { container, root, clickButtonContaining, clickButtonWithTitle } = renderInteractiveApp();

      clickButtonContaining('Practice Tempo Riff');
      clickButtonContaining('1/2');
      expect(container.textContent).toContain('60 BPM');

      const positionText = () =>
        container.querySelector<HTMLElement>('.workbench .playback-position')?.textContent;

      clickButtonWithTitle('Play');
      expect(positionText()).toBe('1 / 2');
      act(() => vi.advanceTimersByTime(500));
      expect(positionText()).toBe('1 / 2');
      act(() => vi.advanceTimersByTime(500));
      expect(positionText()).toBe('2 / 2');

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps metronome beats independent of long notes and uses the imported time signature', () => {
    vi.useFakeTimers();
    try {
      saveAppPreferences({
        ...DEFAULT_APP_PREFERENCES,
        isMetronomeEnabled: true,
      });
      const tab = makeImportedTab('library-tab-metronome-clock', 'Metronome Clock Riff');
      tab.timeSignatures = [{ measure: 1, numerator: 3, denominator: 4 }];
      tab.tracks[0].notes[0].durationMs = 2_000;
      saveLibraryItem(tab, 120, 'normal', 'player', 0);
      const { container, root, clickButtonContaining, clickButtonWithTitle } = renderInteractiveApp();

      clickButtonContaining('Metronome Clock Riff');
      act(() => vi.advanceTimersByTime(0));
      clickButtonWithTitle('Play');
      expect(container.querySelector('[aria-label="Beat 1 of 3"]')).not.toBeNull();
      expect(container.querySelector('.workbench .playback-position')?.textContent).toBe('1 / 2');
      expect(container.querySelector('button[title="Pause"]')).not.toBeNull();

      act(() => vi.advanceTimersByTime(500));
      expect(container.querySelector('.beat-indicator')?.getAttribute('aria-label')).toBe('Beat 2 of 3');
      expect(container.querySelector('.workbench .playback-position')?.textContent).toBe('1 / 2');

      act(() => vi.advanceTimersByTime(1_000));
      expect(container.querySelector('[aria-label="Beat 1 of 3"]')).not.toBeNull();
      expect(container.querySelector('.workbench .playback-position')?.textContent).toBe('1 / 2');

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('pauses playback when leaving Practice and stays paused when returning', () => {
    saveLibraryItem(makeImportedTab('library-tab-2', 'Looping Riff'), 100, 'normal', 'player', 0);
    const { container, root, clickTab, clickButtonContaining, clickButtonWithTitle } = renderInteractiveApp();

    clickButtonContaining('Looping Riff');

    expect(container.textContent).not.toContain('String labels');

    clickButtonWithTitle('Play');

    expect(container.querySelector<HTMLButtonElement>('button[title="Pause"]')).toBeDefined();

    clickTab('Settings');
    clickTab('Practice');

    expect(container.querySelector<HTMLButtonElement>('button[title="Play"]')).toBeDefined();
    expect(container.querySelector<HTMLButtonElement>('button[title="Pause"]')).toBeNull();

    act(() => root.unmount());
  });

  it('shows Tiny Loops controls for the current imported tab', () => {
    saveLibraryItem(makeImportedTab('library-tab-3', 'Tiny Loop Riff'), 120, 'normal', 'player', 0);
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Tiny Loop Riff');
    clickTab('Tiny Loops');

    expect(container.textContent).toContain('Tiny Loop Riff');
    expect(container.textContent).not.toContain('Scale Viewer');
    expect(container.textContent).toContain('Imported Tab Loops');
    expect(container.textContent).toContain('1 Bar');
    expect(container.textContent).toContain('2 Bars');
    expect(container.textContent).toContain('Phrase');
    expect(container.textContent).not.toContain('Loop Selection');
    expect(container.textContent).not.toContain('Set Left to Playhead');
    expect(container.textContent).not.toContain('Set Right to Playhead');
    expect(container.textContent).toContain('Now practicing');
    expect(container.textContent).toContain('Practice Controls');
    expect(container.textContent).toContain('Tempo');
    expect(container.textContent).toContain('Original 120 BPM');
    expect(container.textContent).toContain('Reset tempo');
    expect(container.textContent).toContain('Speed Ramp');
    expect(container.textContent).toContain('Loops per increase');
    expect(container.textContent).toContain('Increase');
    expect(container.textContent).toContain('Maximum speed');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Loops per increase"]')?.value).toBe('3');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Speed increase percentage points"]')?.value).toBe('5');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Maximum speed percentage"]')?.value).toBe('100');
    expect(container.querySelector('[data-module-id="view-play-control"]')).not.toBeNull();
    expect(
      container.querySelector('.tiny-loops-page button[title="Previous note"]'),
    ).toBeNull();
    expect(
      container.querySelector('.tiny-loops-page button[title="Next note"]'),
    ).toBeNull();
    expect(
      container.querySelector('.tiny-loops-page input[aria-label="Playback position"]'),
    ).toBeNull();
    expect(container.querySelector('.tiny-loops-page .step-controls > span')).toBeNull();
    expect(container.querySelector('.tiny-loop-imported-heading')).not.toBeNull();
    expect(container.querySelector('.tiny-loop-side-panel .tiny-loop-imported-card')).not.toBeNull();
    expect(container.querySelector('.tiny-loops-page .loop-step-count')).toBeNull();
    expect(container.querySelector('.tiny-loop-practice-layout')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Left loop marker"]')).toBeNull();
    expect(container.querySelector('input[aria-label="Right loop marker"]')).toBeNull();
    expect(container.querySelector('[data-module-id="guitar-neck"]')).not.toBeNull();
    expect(container.querySelector('[data-module-id="tab-display"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Tab timeline pan and zoom"]')).not.toBeNull();
    expect(container.querySelector('.tiny-loops-page .notes-button')).toBeNull();
    expect(container.querySelector('.tiny-loops-page')?.textContent).not.toContain('File notes');
    expect(container.querySelector('[aria-label="Imported tab loop selection"]')).toBeNull();
    expect(container.querySelector('.note-marker')).not.toBeNull();
    expect(container.querySelector('[data-active-tab-note="true"]')).not.toBeNull();
    expect(container.querySelector('[data-loop-selected-note="true"]')).not.toBeNull();
    expect(container.textContent).toContain('Metronome Off');
    expect(container.textContent).toContain('Sound On');
    expect(container.textContent).toContain('Onion Skin Off');
    expect(container.textContent).not.toContain('Generated Practice');
    expect(container.textContent).not.toContain('Generate');

    act(() => root.unmount());
  });

  it('ramps Tiny Loops after the configured repetitions and keeps looping at the maximum', () => {
    vi.useFakeTimers();
    try {
      const tab = makeImportedTab('library-tab-speed-ramp', 'Speed Ramp Riff');
      tab.tracks[0].notes = tab.tracks[0].notes.map((note) => ({
        ...note,
        durationMs: 120,
      }));
      saveLibraryItem(tab, 72, 'normal', 'player', 0);
      const { container, root, clickTab, clickButtonContaining, clickButtonWithTitle } = renderInteractiveApp();

      clickButtonContaining('Speed Ramp Riff');
      clickTab('Tiny Loops');

      function setNumberInput(label: string, value: string) {
        const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
        expect(input).not.toBeNull();
        act(() => {
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
            input,
            value,
          );
          input?.dispatchEvent(new Event('input', { bubbles: true }));
        });
      }

      setNumberInput('Loops per increase', '2');
      setNumberInput('Maximum speed percentage', '70');
      const speedRampToggle = container.querySelector<HTMLButtonElement>('.speed-ramp-card button');
      act(() => speedRampToggle?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      expect(container.querySelector('.speed-ramp-progress')?.textContent).toContain('0 of 2 loops');
      expect(container.querySelector('.speed-ramp-progress')?.textContent).toContain('Next: 65%');

      clickButtonWithTitle('Play');
      for (let index = 0; index < 2; index += 1) {
        act(() => vi.advanceTimersByTime(200));
      }
      expect(container.querySelector('.speed-ramp-progress')?.textContent).toContain('1 of 2 loops');
      expect(container.textContent).toContain('72 BPM');

      for (let index = 0; index < 2; index += 1) {
        act(() => vi.advanceTimersByTime(200));
      }
      expect(container.textContent).toContain('78 BPM');
      expect(container.querySelector('.speed-ramp-progress')?.textContent).toContain('Next: 70%');

      for (let loop = 0; loop < 2; loop += 1) {
        for (let step = 0; step < 2; step += 1) {
          act(() => vi.advanceTimersByTime(185));
        }
      }
      expect(container.textContent).toContain('84 BPM');
      expect(container.querySelector('.speed-ramp-progress')?.textContent).toContain('Maximum reached');

      for (let step = 0; step < 4; step += 1) {
        act(() => vi.advanceTimersByTime(172));
      }
      expect(container.textContent).toContain('84 BPM');
      expect(container.querySelector('.tiny-loops-page button[title="Pause"]')).not.toBeNull();

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('persists Speed Ramp settings but starts each launch switched off', () => {
    saveLibraryItem(makeImportedTab('library-tab-ramp-preferences', 'Ramp Preferences'), 120, 'normal', 'player', 0);
    const first = renderInteractiveApp();
    first.clickButtonContaining('Ramp Preferences');
    first.clickTab('Tiny Loops');

    const loopsInput = first.container.querySelector<HTMLInputElement>(
      'input[aria-label="Loops per increase"]',
    );
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
        loopsInput,
        '7',
      );
      loopsInput?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const speedRampToggle = first.container.querySelector<HTMLButtonElement>('.speed-ramp-card button');
    act(() => speedRampToggle?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(first.container.querySelector('.speed-ramp-card button')?.textContent).toBe('On');
    act(() => first.root.unmount());

    const second = renderInteractiveApp();
    second.clickButtonContaining('Ramp Preferences');
    second.clickTab('Tiny Loops');
    expect(second.container.querySelector<HTMLInputElement>(
      'input[aria-label="Loops per increase"]',
    )?.value).toBe('7');
    expect(second.container.querySelector('.speed-ramp-card button')?.textContent).toBe('Off');

    second.clickTab('Practice');
    expect(second.container.textContent).not.toContain('Speed Ramp');
    second.clickTab('Scales');
    expect(second.container.textContent).not.toContain('Speed Ramp');
    act(() => second.root.unmount());
  });

  it('resets ramp progress for tempo, range, restart, toggle, and page-session changes', () => {
    vi.useFakeTimers();
    try {
      const tab = makeImportedTab('library-tab-ramp-resets', 'Ramp Reset Riff');
      tab.tracks[0].notes = tab.tracks[0].notes.map((note) => ({
        ...note,
        durationMs: 100,
      }));
      saveLibraryItem(tab, 120, 'normal', 'player', 0);
      const {
        container,
        root,
        clickTab,
        clickButtonContaining,
        clickButtonWithTitle,
      } = renderInteractiveApp();
      clickButtonContaining('Ramp Reset Riff');
      clickTab('Tiny Loops');

      const rampProgress = () => container.querySelector('.speed-ramp-progress')?.textContent;
      const rampToggle = () => container.querySelector<HTMLButtonElement>('.speed-ramp-card button');
      const completeLoop = () => {
        act(() => vi.advanceTimersByTime(100));
        act(() => vi.advanceTimersByTime(100));
      };

      const maximumInput = container.querySelector<HTMLInputElement>(
        'input[aria-label="Maximum speed percentage"]',
      );
      act(() => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
          maximumInput,
          '150',
        );
        maximumInput?.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => rampToggle()?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      clickButtonWithTitle('Play');
      completeLoop();
      expect(rampProgress()).toContain('1 of 3 loops');

      clickButtonContaining('+1');
      expect(container.textContent).toContain('121 BPM');
      expect(rampProgress()).toContain('0 of 3 loops');
      completeLoop();
      expect(rampProgress()).toContain('1 of 3 loops');

      clickButtonContaining('2 Bars');
      expect(rampProgress()).toContain('0 of 3 loops');
      clickButtonWithTitle('Play');
      completeLoop();
      expect(rampProgress()).toContain('1 of 3 loops');

      act(() => window.dispatchEvent(new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'BracketRight',
      })));
      expect(rampProgress()).toContain('0 of 3 loops');
      clickButtonWithTitle('Play');
      // The loop is now one 100 ms note, so it completes twice in the same time.
      completeLoop();
      expect(rampProgress()).toContain('2 of 3 loops');

      clickButtonWithTitle('Restart playback');
      expect(rampProgress()).toContain('0 of 3 loops');
      act(() => rampToggle()?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      act(() => rampToggle()?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      expect(rampProgress()).toContain('0 of 3 loops');

      clickTab('Practice');
      clickTab('Tiny Loops');
      expect(rampToggle()?.textContent).toBe('On');
      expect(rampProgress()).toContain('0 of 3 loops');
      expect(container.textContent).toContain('121 BPM');

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('turns a Tiny Loops marquee into a paused custom loop at its first selected step', () => {
    vi.useFakeTimers();
    try {
      saveLibraryItem(makeImportedTab('library-tab-marquee', 'Marquee Loop Riff'), 120, 'normal', 'player', 0);
      const { container, root, clickTab, clickButtonContaining, clickButtonWithTitle } = renderInteractiveApp();

      clickButtonContaining('Marquee Loop Riff');
      clickTab('Tiny Loops');
      clickButtonWithTitle('Play');
      expect(container.querySelector('.tiny-loops-page button[title="Pause"]')).not.toBeNull();

      const tabDisplay = container.querySelector<HTMLPreElement>('.tiny-loops-page .tab-display');
      if (!tabDisplay) throw new Error('Tiny Loops Tab Display did not render.');
      Object.defineProperties(tabDisplay, {
        getBoundingClientRect: { value: () => testDomRect(0, 0, 300, 200) },
        setPointerCapture: { value: () => undefined },
        hasPointerCapture: { value: () => true },
        releasePointerCapture: { value: () => undefined },
      });
      const noteCells = Array.from(
        container.querySelectorAll<HTMLElement>('.tiny-loops-page [data-tab-note-id]'),
      );
      noteCells.forEach((element) => {
        const noteId = element.dataset.tabNoteId ?? '';
        Object.defineProperty(element, 'getBoundingClientRect', {
          value: () => noteId.endsWith('note-2')
            ? testDomRect(150, 60, 10, 20)
            : testDomRect(50, 60, 10, 20),
        });
      });

      act(() => {
        tabDisplay.dispatchEvent(marqueePointerEvent('pointerdown', 140, 50));
        tabDisplay.dispatchEvent(marqueePointerEvent('pointermove', 170, 90));
        tabDisplay.dispatchEvent(marqueePointerEvent('pointerup', 170, 90));
      });

      expect(container.querySelector('.tiny-loops-page button[title="Play"]')).not.toBeNull();
      expect(
        container.querySelector<HTMLElement>('.tiny-loops-page [data-loop-start-note="true"]')
          ?.dataset.tabNoteId,
      ).toBe('library-tab-marquee-note-2');
      expect(container.querySelector('.tiny-loop-preset-grid button.selected')).toBeNull();
      expect(container.querySelector('.tiny-loops-page .tab-marquee-selection')).not.toBeNull();

      clickTab('Practice');
      clickTab('Tiny Loops');
      expect(
        container.querySelector<HTMLElement>('.tiny-loops-page [data-loop-start-note="true"]')
          ?.dataset.tabNoteId,
      ).toBe('library-tab-marquee-note-2');
      expect(container.querySelector('.tiny-loops-page .tab-marquee-selection')).not.toBeNull();

      clickButtonContaining('TabRebel');
      expect(container.querySelector('.tiny-loops-page .tab-marquee-selection')).not.toBeNull();

      clickButtonWithTitle('Play');
      act(() => vi.advanceTimersByTime(500));
      expect(
        container.querySelector<HTMLElement>('.tiny-loops-page [data-loop-start-note="true"]')
          ?.dataset.tabNoteId,
      ).toBe('library-tab-marquee-note-2');

      clickButtonContaining('1 Bar');
      expect(container.querySelector('.tiny-loop-preset-grid button.selected')?.textContent).toBe('1 Bar');
      expect(container.querySelector('.tiny-loops-page .tab-marquee-selection')).toBeNull();

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('loops every imported-tab preset through the main playback toolbar', () => {
    vi.useFakeTimers();
    try {
      const tab = makeImportedTab('library-tab-preset-loops', 'Preset Loop Riff');
      const baseNote = tab.tracks[0].notes[0];
      tab.tracks[0].notes = Array.from({ length: 12 }, (_, index) => ({
        ...baseNote,
        id: `preset-loop-note-${index}`,
        measure: Math.floor(index / 2) + 1,
        beat: (index % 2) + 1,
        startMs: index * 100,
        durationMs: 100,
        fret: index % 10,
        sourceColumn: 4 + index * 3,
      }));
      saveLibraryItem(tab, 120, 'normal', 'player', 0);
      const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

      clickButtonContaining('Preset Loop Riff');
      clickTab('Tiny Loops');

      const activeTabNoteId = () =>
        container.querySelector<HTMLElement>('.tiny-loops-page [data-active-tab-note="true"]')
          ?.dataset.tabNoteId;
      const play = () => {
        const button = container.querySelector<HTMLButtonElement>(
          '.tiny-loops-page .player-toolbar button[title="Play"]',
        );
        expect(button).toBeDefined();
        act(() => button?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
        expect(container.querySelector('.tiny-loops-page button[title="Loop on"]')).not.toBeNull();
      };
      const pause = () => {
        const button = container.querySelector<HTMLButtonElement>(
          '.tiny-loops-page .player-toolbar button[title="Pause"]',
        );
        act(() => button?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      };
      const advanceSteps = (count: number) => {
        for (let index = 0; index < count; index += 1) {
          act(() => vi.advanceTimersByTime(100));
        }
      };

      clickButtonContaining('1 Bar');
      play();
      advanceSteps(2);
      expect(activeTabNoteId()).toBe('preset-loop-note-0');
      pause();

      clickButtonContaining('2 Bars');
      play();
      advanceSteps(4);
      expect(activeTabNoteId()).toBe('preset-loop-note-0');
      pause();

      clickButtonContaining('Phrase');
      play();
      advanceSteps(8);
      expect(activeTabNoteId()).toBe('preset-loop-note-0');
      pause();

      clickButtonContaining('Section');
      play();
      advanceSteps(12);
      expect(activeTabNoteId()).toBe('preset-loop-note-0');
      expect(container.querySelector('.tiny-loops-page button[title="Pause"]')).not.toBeNull();

      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('sets Tiny Loops custom boundaries from the keyboard', () => {
    const tab = makeImportedTab('library-tab-keyboard-loop', 'Keyboard Loop Riff');
    const baseNote = tab.tracks[0].notes[0];
    tab.tracks[0].notes = Array.from({ length: 4 }, (_, index) => ({
      ...baseNote,
      id: `keyboard-loop-note-${index}`,
      beat: index + 1,
      startMs: index * 100,
      sourceColumn: 4 + index * 3,
    }));
    saveLibraryItem(tab, 120, 'normal', 'player', 0);
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Keyboard Loop Riff');
    clickTab('Tiny Loops');

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      code: 'BracketRight',
    })));
    expect(container.querySelectorAll('[data-loop-selected-note="true"]')).toHaveLength(1);
    expect(container.querySelector('.tiny-loop-preset-grid button.selected')).toBeNull();

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      code: 'ArrowRight',
    })));
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      code: 'BracketRight',
    })));
    expect(container.querySelectorAll('[data-loop-selected-note="true"]')).toHaveLength(2);

    act(() => root.unmount());
  });

  it('treats four playback steps as one visual bar for legacy tabs without measure metadata', () => {
    vi.useFakeTimers();
    try {
      const tab = makeImportedTab('library-tab-legacy-bars', 'Legacy Bar Riff');
      const baseNote = tab.tracks[0].notes[0];
      tab.tracks[0].notes = Array.from({ length: 20 }, (_, index) => ({
        ...baseNote,
        id: `legacy-bar-note-${index}`,
        measure: undefined,
        beat: undefined,
        startMs: index * 100,
        durationMs: 100,
        sourceColumn: 4 + index * 4,
      }));
      saveLibraryItem(tab, 120, 'normal', 'player', 0);
      const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

      clickButtonContaining('Legacy Bar Riff');
      clickTab('Tiny Loops');
      clickButtonContaining('1 Bar');

      const playButton = container.querySelector<HTMLButtonElement>(
        '.tiny-loops-page .player-toolbar button[title="Play"]',
      );
      act(() => playButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      for (let index = 0; index < 4; index += 1) {
        act(() => vi.advanceTimersByTime(100));
      }

      expect(
        container.querySelector<HTMLElement>('.tiny-loops-page [data-active-tab-note="true"]')
          ?.dataset.tabNoteId,
      ).toBe('legacy-bar-note-0');
      expect(container.querySelector('.tiny-loops-page button[title="Pause"]')).not.toBeNull();
      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });

  it('previews imported Tiny Loops on the neck and tab independently from Practice', () => {
    saveLibraryItem(makeImportedTab('library-tab-onion', 'Onion Loop Riff'), 120, 'normal', 'player', 0);
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Onion Loop Riff');
    clickTab('Tiny Loops');

    expect(container.textContent).toContain('Onion Skin Off');
    expect(container.querySelector('.neck-onion-note')).toBeNull();
    expect(container.querySelector('.onion-skin-note')).toBeNull();

    clickButtonContaining('Onion Skin Off');
    expect(container.textContent).toContain('Onion Skin On');
    expect(container.querySelector('.neck-onion-depth-1')).not.toBeNull();
    expect(container.querySelector('.onion-skin-depth-1')).not.toBeNull();

    clickTab('Settings');
    const practiceOnionRow = Array.from(container.querySelectorAll<HTMLElement>('.setting-row')).find((row) =>
      row.textContent?.includes('Practice onion skin'),
    );
    expect(practiceOnionRow?.textContent).toContain('Off');

    const notesAhead = Array.from(container.querySelectorAll<HTMLFieldSetElement>('fieldset')).find((fieldset) =>
      fieldset.querySelector('legend')?.textContent === 'Notes ahead',
    );
    const fourSteps = Array.from(notesAhead?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent === '4',
    );
    act(() => fourSteps?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    clickTab('Tiny Loops');
    expect(container.textContent).toContain('Onion Skin On');

    act(() => root.unmount());
  });

  it('keeps the full-size neck graphic present for a wide Guitar Pro import', () => {
    const guitarProTab = makeImportedTab('guitar-pro-wide', 'Wide Guitar Pro Riff');
    const wideLine = `e|${'-7-'.repeat(180)}|`;
    guitarProTab.sourceFileName = 'wide-riff.gp5';
    guitarProTab.sourceFormat = 'guitar-pro';
    guitarProTab.tabText = [wideLine, 'B|---|', 'G|---|', 'D|---|', 'A|---|', 'E|---|'].join('\n');
    saveLibraryItem(guitarProTab, 120, 'normal', 'player', 0);
    const { container, root, clickTab, clickButtonContaining } = renderInteractiveApp();

    clickButtonContaining('Wide Guitar Pro Riff');
    clickTab('Tiny Loops');

    expect(container.querySelector('.tiny-loops-page .guitar-neck')).not.toBeNull();
    expect(container.querySelector('.tiny-loops-page .neck-board')).not.toBeNull();
    expect(container.querySelector('.tiny-loops-page .string-line')).not.toBeNull();
    expect(container.querySelector('.tiny-loops-page .fret-line')).not.toBeNull();

    act(() => root.unmount());
  });

  it('edits, cancels, saves, and removes a saved tab file location', () => {
    saveLibraryItem(makeImportedTab('library-location-1', 'Location Riff'), 100, 'normal', 'player', 0);
    const { container, root, clickTab } = renderInteractiveApp();
    clickTab('Library');
    const editButton = () => container.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit file location for Location Riff"]',
    );

    act(() => editButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    let input = container.querySelector<HTMLInputElement>('input[id^="library-tab-location-"]');
    expect(input).not.toBeNull();
    act(() => {
      if (!input) return;
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
        input,
        'C:\\Tabs\\Draft.gp4',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const cancelButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.includes('Cancel'),
    );
    act(() => cancelButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(loadLibrary()[0].sourceLocation).toBeUndefined();

    act(() => editButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    input = container.querySelector<HTMLInputElement>('input[id^="library-tab-location-"]');
    act(() => {
      if (!input) return;
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
        input,
        '  C:\\Tabs\\Location Riff.gp4  ',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => input?.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(loadLibrary()[0].sourceLocation).toBe('C:\\Tabs\\Location Riff.gp4');
    expect(container.textContent).toContain('C:\\Tabs\\Location Riff.gp4');

    act(() => editButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    input = container.querySelector<HTMLInputElement>('input[id^="library-tab-location-"]');
    act(() => {
      if (!input) return;
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(input, '   ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => input?.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(loadLibrary()[0].sourceLocation).toBeUndefined();
    expect(container.textContent).not.toContain('C:\\Tabs\\Location Riff.gp4');

    act(() => root.unmount());
  });

  it('deletes saved tabs from Library', () => {
    saveLibraryItem(makeImportedTab('library-delete-1', 'Delete Riff'), 100, 'normal', 'player', 0);
    const { container, root, clickTab } = renderInteractiveApp();
    clickTab('Library');

    const deleteButton = container.querySelector<HTMLButtonElement>('button[aria-label="Delete Delete Riff"]');
    act(() => deleteButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(loadLibrary()).toEqual([]);
    expect(container.textContent).not.toContain('Delete Riff');
    expect(container.textContent).toContain('No saved tabs yet.');

    act(() => root.unmount());
  });

  it('reloads a saved file location from browser storage', () => {
    saveLibraryItem(makeImportedTab('library-location-2', 'Persistent Riff'), 100, 'normal', 'player', 0);
    updateLibraryItemSourceLocation('library-location-2', 'D:\\Guitar\\Persistent Riff.tab');

    const { container, root, clickTab } = renderInteractiveApp();
    clickTab('Library');

    expect(container.textContent).toContain('Persistent Riff');
    expect(container.textContent).toContain('D:\\Guitar\\Persistent Riff.tab');

    act(() => root.unmount());
  });

  it('shows import actions in the empty Tiny Loops state', () => {
    const { container, root, clickTab } = renderInteractiveApp();

    clickTab('Tiny Loops');

    expect(container.textContent).not.toContain('Generated Practice');
    expect(container.textContent).not.toContain('Generate');
    expect(container.textContent).toContain('Import a tab');
    expect(container.textContent).toContain('Choose a saved tab');
    expect(container.textContent).not.toContain('Imported Tab Loops');
    expect(container.querySelector('[data-module-id="guitar-neck"]')).toBeNull();
    expect(container.querySelector('[data-module-id="tab-display"]')).toBeNull();
    expect(container.querySelector('.scale-practice-section')).toBeNull();
    expect(container.querySelector('.scale-practice-fretboard')).toBeNull();

    act(() => root.unmount());
  });

});

describe('GuitarNeck', () => {
  it('uses the reference neck layout with the 12th fret on the left and open fret on the right', () => {
    const markup = renderToStaticMarkup(
      <GuitarNeck
        activeNotes={[]}
        orientation="player"
        scaleRoot="C"
        scaleType="minor"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
      />,
    );

    expect(markup).toContain('class="neck-board" x="70" y="36" width="920" height="168"');
    expect(markup).toContain('<text class="fret-label" x="70" y="222">12</text>');
    expect(markup).toContain('<text class="fret-label" x="990" y="222">0</text>');
    expect(markup).toContain('class="scale-marker root"');
  });

  it('draws open-string notes on the nut instead of outside the neck', () => {
    const markup = renderToStaticMarkup(
      <GuitarNeck
        activeNotes={[tabNote({ string: 1, fret: 0 })]}
        orientation="player"
        scaleRoot="C"
        scaleType="off"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
      />,
    );

    expect(markup).toContain('<g class="note-marker"><circle cx="990"');
    expect(markup).not.toContain('<g class="note-marker"><circle cx="1006"');
  });

  it('draws onion-skin notes behind active neck notes with depth classes', () => {
    const markup = renderToStaticMarkup(
      <GuitarNeck
        activeNotes={[tabNote({ id: 'active', string: 1, fret: 0 })]}
        onionSkinNotes={[
          { depth: 1, notes: [tabNote({ id: 'next', string: 2, fret: 3 })] },
          { depth: 2, notes: [tabNote({ id: 'later', string: 3, fret: 5 })] },
        ]}
        orientation="player"
        scaleRoot="C"
        scaleType="off"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
      />,
    );

    expect(markup).toContain('class="neck-onion-note neck-onion-depth-1"');
    expect(markup).toContain('class="neck-onion-note neck-onion-depth-2"');
    expect(markup.indexOf('neck-onion-note')).toBeLessThan(markup.indexOf('note-marker'));
  });

  it('uses the same board dimensions while displaying frets 13 through 24', () => {
    const markup = renderToStaticMarkup(
      <GuitarNeck
        activeNotes={[tabNote({ string: 1, fret: 13 })]}
        orientation="player"
        scaleRoot="C"
        scaleType="off"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
      />,
    );

    expect(markup).toContain('class="neck-board" x="70" y="36" width="920" height="168"');
    expect(markup).toContain('viewBox="0 0 1040 228"');
    expect(markup).toContain('aria-label="player view guitar neck, frets 13–24"');
    expect(markup).toContain('<text class="fret-label" x="70" y="222">24</text>');
    expect(markup).toContain('<text class="fret-label" x="990" y="222">12</text>');
  });

  it('keeps high-page fret direction aligned with audience orientation', () => {
    const markup = renderToStaticMarkup(
      <GuitarNeck
        activeNotes={[tabNote({ string: 1, fret: 13 })]}
        orientation="audience"
        scaleRoot="C"
        scaleType="off"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
      />,
    );

    expect(markup).toContain('<text class="fret-label" x="70" y="222">12</text>');
    expect(markup).toContain('<text class="fret-label" x="990" y="222">24</text>');
    expect(markup).toContain('<g class="note-marker"><circle cx="108.33333333333333"');
  });

  it('auto-follows active notes while preserving a manual page until the next step', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const renderNeck = (note: TabNoteEvent) => (
      <GuitarNeck
        activeNotes={[note]}
        orientation="audience"
        scaleRoot="C"
        scaleType="off"
        onScaleRootChange={() => undefined}
        onScaleTypeChange={() => undefined}
      />
    );

    act(() => root.render(renderNeck(tabNote({ id: 'low-step', fret: 7 }))));
    const highPageButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === '13–24',
    );
    act(() => highPageButton?.click());
    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 13–24');

    act(() => root.render(renderNeck(tabNote({ id: 'high-step', fret: 15 }))));
    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 13–24');
    act(() => root.render(renderNeck(tabNote({ id: 'next-low-step', fret: 5 }))));
    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 0–12');

    act(() => root.unmount());
  });

  it('switches fret pages in one commit without a stale off-page frame', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    let commitCount = 0;
    const renderNeck = (note: TabNoteEvent) => (
      <Profiler id="guitar-neck" onRender={() => { commitCount += 1; }}>
        <GuitarNeck
          activeNotes={[note]}
          orientation="audience"
          scaleRoot="C"
          scaleType="off"
          onScaleRootChange={() => undefined}
          onScaleTypeChange={() => undefined}
        />
      </Profiler>
    );

    act(() => root.render(renderNeck(tabNote({ id: 'fret-12', fret: 12 }))));
    expect(commitCount).toBe(1);

    commitCount = 0;
    act(() => root.render(renderNeck(tabNote({ id: 'fret-13', fret: 13, startMs: 500 }))));

    expect(commitCount).toBe(1);
    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 13–24');
    expect(container.querySelector('.neck-off-page-notes')).toBeNull();

    act(() => root.unmount());
  });

  it('keeps split chords on the current page without adding an off-page row', () => {
    const onNoteClick = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    const splitChord = [
      tabNote({ id: 'low-note', string: 6, fret: 10 }),
      tabNote({ id: 'high-note', string: 2, fret: 15 }),
    ];

    act(() => {
      root.render(
        <GuitarNeck
          activeNotes={splitChord}
          orientation="audience"
          scaleRoot="C"
          scaleType="off"
          onNoteClick={onNoteClick}
          onScaleRootChange={() => undefined}
          onScaleTypeChange={() => undefined}
        />,
      );
    });

    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 0–12');
    expect(container.querySelectorAll('.note-marker')).toHaveLength(1);
    expect(container.textContent).not.toContain('Outside view');
    expect(container.textContent).not.toContain('String 2 · Fret 15');

    const highPageButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === '13–24',
    );
    act(() => highPageButton?.click());
    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 13–24');
    expect(container.querySelectorAll('.note-marker')).toHaveLength(1);
    expect(container.textContent).not.toContain('String 6 · Fret 10');
    act(() => container.querySelector<SVGGElement>('.note-marker')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    ));
    expect(onNoteClick).toHaveBeenCalledWith(expect.objectContaining({ string: 2, fret: 15 }));

    act(() => root.unmount());
  });

  it('omits notes above fret 24 from the neck and does not let onion skin change pages', () => {
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <GuitarNeck
          activeNotes={[tabNote({ id: 'too-high', string: 1, fret: 25 })]}
          onionSkinNotes={[{ depth: 1, notes: [tabNote({ id: 'future-high', fret: 15 })] }]}
          orientation="audience"
          scaleRoot="C"
          scaleType="off"
          onScaleRootChange={() => undefined}
          onScaleTypeChange={() => undefined}
        />,
      );
    });

    expect(container.querySelector('.guitar-neck')?.getAttribute('aria-label')).toContain('frets 0–12');
    expect(container.textContent).not.toContain('Outside view');
    expect(container.textContent).not.toContain('String 1 · Fret 25');
    expect(container.querySelector('.note-marker')).toBeNull();
    expect(container.querySelector('.neck-onion-note')).toBeNull();

    const highPageButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === '13–24',
    );
    act(() => highPageButton?.click());
    expect(container.querySelector('.neck-onion-note')).not.toBeNull();

    act(() => root.unmount());
  });

  it('keeps high-page scale marker fret numbers when previewed', () => {
    const onNoteClick = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <GuitarNeck
          activeNotes={[]}
          orientation="player"
          scaleRoot="C"
          scaleType="major"
          onNoteClick={onNoteClick}
          onScaleRootChange={() => undefined}
          onScaleTypeChange={() => undefined}
        />,
      );
    });
    const highPageButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === '13–24',
    );
    act(() => highPageButton?.click());
    const scaleMarker = container.querySelector<SVGGElement>('.scale-marker');
    act(() => scaleMarker?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onNoteClick).toHaveBeenCalledWith(expect.objectContaining({
      fret: expect.any(Number),
    }));
    expect(onNoteClick.mock.calls[0][0].fret).toBeGreaterThanOrEqual(13);
    expect(onNoteClick.mock.calls[0][0].fret).toBeLessThanOrEqual(24);

    act(() => root.unmount());
  });

  it('previews active and scale notes when their neck markers are clicked', () => {
    const onNoteClick = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <GuitarNeck
          activeNotes={[tabNote({ string: 1, fret: 7 })]}
          orientation="player"
          scaleRoot="C"
          scaleType="major"
          onNoteClick={onNoteClick}
          onScaleRootChange={() => undefined}
          onScaleTypeChange={() => undefined}
        />,
      );
    });

    const activeMarker = container.querySelector<SVGGElement>('.note-marker');
    act(() => activeMarker?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onNoteClick).toHaveBeenCalledWith(expect.objectContaining({ string: 1, fret: 7 }));

    const scaleMarker = container.querySelector<SVGGElement>('.scale-marker');
    act(() => scaleMarker?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onNoteClick).toHaveBeenCalledWith(expect.objectContaining({
      string: expect.any(Number),
      fret: expect.any(Number),
    }));

    act(() => root.unmount());
  });
});

describe('Modal dialogs and Speed Ramp input regressions', () => {
  it('allows typing multi-digit Speed Ramp percentages without mid-typing clamping and normalizes on blur', () => {
    saveLibraryItem(makeImportedTab('library-tab-ramp-typing', 'Typing Ramp Riff'), 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining, clickTab } = renderInteractiveApp();
    clickButtonContaining('Typing Ramp Riff');
    clickTab('Tiny Loops');

    const maximumInput = container.querySelector<HTMLInputElement>(
      'input[aria-label="Maximum speed percentage"]',
    );
    if (!maximumInput) throw new Error('Maximum speed input did not render.');

    const setInputValue = (value: string) => {
      act(() => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
          maximumInput,
          value,
        );
        maximumInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };

    setInputValue('1');
    expect(maximumInput.value).toBe('1');
    setInputValue('15');
    expect(maximumInput.value).toBe('15');
    setInputValue('150');
    expect(maximumInput.value).toBe('150');

    setInputValue('5');
    expect(maximumInput.value).toBe('5');
    act(() => {
      maximumInput.focus();
      maximumInput.blur();
    });
    expect(maximumInput.value).toBe('25');

    act(() => root.unmount());
  });

  it('closes SupplementalTextDialog on Escape and blocks Space playback shortcuts while modals are open', () => {
    const tab = makeImportedTab('library-tab-modal-shortcuts', 'Modal Shortcuts Riff');
    tab.supplementalText = 'Capo 2';
    saveLibraryItem(tab, 120, 'normal', 'player', 0);
    const { container, root, clickButtonContaining } = renderInteractiveApp();
    clickButtonContaining('Modal Shortcuts Riff');

    clickButtonContaining('File notes');
    expect(container.querySelector('.file-notes-dialog')).not.toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'Space', key: ' ' }));
    });
    expect(container.querySelector('button[title="Pause"]')).toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
    });
    expect(container.querySelector('.file-notes-dialog')).toBeNull();

    act(() => root.unmount());
  });
});
