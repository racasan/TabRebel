import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLegacyAsciiTabId, parseAsciiTab } from '../parsing/asciiTab';
import {
  deleteLibraryItem,
  exportLibraryJson,
  importLibraryJson,
  loadLibrary,
  saveLibraryItem,
  takeLibraryLoadWarning,
  updateLibraryItemFavorite,
  updateLibraryItemSavedLoops,
  updateLibraryItemSourceLocation,
} from './libraryStore';
import type { ImportedTab } from '../types/tab';

function makeTab(id: string, title: string): ImportedTab {
  return {
    id,
    title,
    sourceFileName: `${title}.txt`,
    sourceFormat: 'ascii',
    tabText: 'e|--0--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|',
    flippedTabText: 'E|-----|\nA|-----|\nD|-----|\nG|-----|\nB|-----|\ne|--0--|',
    supplementalText: '',
    tempo: { bpm: 120, source: 'default' },
    tracks: [],
    blocks: [],
    chordDiagrams: [],
    warnings: [],
    importedAt: '2026-06-10T00:00:00.000Z',
  };
}

describe('libraryStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves newest library items first and reloads them', () => {
    saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);
    const result = saveLibraryItem(
      makeTab('tab-2', 'Second'),
      90,
      'tabrebel',
      'audience',
      3,
    );

    const items = loadLibrary();

    expect(result.ok).toBe(true);
    expect(result.items).toEqual(items);
    expect(items.map((item) => item.title)).toEqual(['Second', 'First']);
    expect(items[0]).toMatchObject({
      id: 'tab-2',
      isFavorite: false,
      lastUsedTempo: 90,
      lastViewMode: 'tabrebel',
      lastNeckOrientation: 'audience',
      lastPlaybackPosition: 3,
    });
  });

  it('replaces an existing item when saving the same tab again', () => {
    saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);
    saveLibraryItem(makeTab('tab-1', 'First Revised'), 100, 'tabrebel', 'player', 4);

    const items = loadLibrary();

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: 'First Revised',
      lastUsedTempo: 100,
      lastPlaybackPosition: 4,
    });
  });

  it('deletes saved items', () => {
    saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);

    deleteLibraryItem('tab-1');

    expect(loadLibrary()).toEqual([]);
  });

  it('adds, trims, updates, and removes an optional source location', () => {
    saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);

    updateLibraryItemSourceLocation('tab-1', '  C:\\Tabs\\First.gp4  ');
    expect(loadLibrary()[0].sourceLocation).toBe('C:\\Tabs\\First.gp4');

    updateLibraryItemSourceLocation('tab-1', 'D:\\Practice\\First.gp4');
    expect(loadLibrary()[0].sourceLocation).toBe('D:\\Practice\\First.gp4');

    updateLibraryItemSourceLocation('tab-1', '   ');
    expect(loadLibrary()[0]).not.toHaveProperty('sourceLocation');
  });

  it('preserves the source location when normal practice state is saved again', () => {
    const tab = makeTab('tab-1', 'First');
    saveLibraryItem(tab, 120, 'normal', 'player', 0);
    updateLibraryItemSourceLocation('tab-1', 'C:\\Tabs\\First.gp4');

    saveLibraryItem(tab, 90, 'tabrebel', 'audience', 4);

    expect(loadLibrary()[0]).toMatchObject({
      sourceLocation: 'C:\\Tabs\\First.gp4',
      lastUsedTempo: 90,
      lastViewMode: 'tabrebel',
      lastNeckOrientation: 'audience',
      lastPlaybackPosition: 4,
    });
  });

  it('persists favorites and preserves them when practice state is saved again', () => {
    const tab = makeTab('tab-1', 'First');
    saveLibraryItem(tab, 120, 'normal', 'player', 0);

    updateLibraryItemFavorite('tab-1', true);
    expect(loadLibrary()[0].isFavorite).toBe(true);

    saveLibraryItem(tab, 90, 'tabrebel', 'audience', 4);
    expect(loadLibrary()[0]).toMatchObject({
      isFavorite: true,
      lastUsedTempo: 90,
      lastPlaybackPosition: 4,
    });

    updateLibraryItemFavorite('tab-1', false);
    expect(loadLibrary()[0].isFavorite).toBe(false);
  });

  it('loads legacy library entries with defaults for optional metadata', () => {
    const result = saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const item = result.value;
    const { isFavorite: _isFavorite, ...legacyItem } = item;
    localStorage.setItem('tabrebel.library.v1', JSON.stringify([
      { ...legacyItem, sourceLocation: undefined },
    ]));

    expect(loadLibrary()[0]).toMatchObject({ title: 'First', isFavorite: false });
    expect(loadLibrary()[0]).not.toHaveProperty('sourceLocation');
  });

  it('returns updated snapshots from every mutation without reparsing storage', () => {
    const saved = saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);
    expect(saved.items).toHaveLength(1);

    const favorited = updateLibraryItemFavorite('tab-1', true);
    expect(favorited.items[0].isFavorite).toBe(true);

    const relocated = updateLibraryItemSourceLocation('tab-1', 'C:\\Tabs\\First.gp4');
    expect(relocated.items[0].sourceLocation).toBe('C:\\Tabs\\First.gp4');

    const deleted = deleteLibraryItem('tab-1');
    expect(deleted.items).toEqual([]);
  });

  it('recovers from malformed legacy storage when the next item is saved', () => {
    localStorage.setItem('tabrebel.library.v1', '{not-json');

    expect(loadLibrary()).toEqual([]);
    const result = saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);

    expect(result.ok).toBe(true);
    expect(loadLibrary()).toHaveLength(1);
  });

  it('returns a typed quota failure and preserves the previous snapshot', () => {
    saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full.', 'QuotaExceededError');
    });

    const result = saveLibraryItem(makeTab('tab-2', 'Second'), 90, 'normal', 'player', 0);
    setItem.mockRestore();

    expect(result).toMatchObject({
      ok: false,
      items: [{ id: 'tab-1' }],
      error: { kind: 'quota' },
    });
  });

  it('returns a typed serialization failure without changing stored items', () => {
    saveLibraryItem(makeTab('tab-1', 'First'), 120, 'normal', 'player', 0);
    const cyclicTab = makeTab('tab-2', 'Cyclic') as ImportedTab & { cycle?: unknown };
    cyclicTab.cycle = cyclicTab;

    const result = saveLibraryItem(cyclicTab, 90, 'normal', 'player', 0);

    expect(result).toMatchObject({
      ok: false,
      items: [{ id: 'tab-1' }],
      error: { kind: 'serialization' },
    });
    expect(loadLibrary().map((item) => item.id)).toEqual(['tab-1']);
  });
});

describe('libraryStore data safety', () => {
  const riff = (fret: number) => [
    `e|--${fret}h9--x--|`, 'B|--------|', 'G|--------|', 'D|--------|', 'A|--------|', 'E|--------|',
  ].join('\n');
  const loop = (id: string) => ({ id, name: id, startStepIndex: 0, endStepIndex: 1, createdAt: '2026-01-01T00:00:00.000Z' });

  /** Drops the in-memory cache, so the next load reads what was really stored. */
  function reloadFromStorage() {
    const raw = localStorage.getItem('tabrebel.library.v1') ?? '[]';
    localStorage.setItem('tabrebel.library.v1', `${raw} `);
    return loadLibrary();
  }

  beforeEach(() => {
    localStorage.clear();
    takeLibraryLoadWarning();
  });

  it('keeps two pasted tabs of the same length as separate items', () => {
    saveLibraryItem(parseAsciiTab(riff(5), 'Pasted tab.txt'), 120, 'normal', 'player', 0);
    saveLibraryItem(parseAsciiTab(riff(7), 'Pasted tab.txt'), 120, 'normal', 'player', 0);

    expect(reloadFromStorage().map((item) => item.tab.tracks[0].notes[0].fret)).toEqual([7, 5]);
  });

  it('restores the playing order of repeats and drops a damaged one', () => {
    const playOrder = { measures: [1, 1, 2], measureStartsMs: [0, 500, 1000] };
    saveLibraryItem({ ...parseAsciiTab(riff(5), 'good.txt'), playOrder }, 120, 'normal', 'player', 0);
    expect(reloadFromStorage()[0].tab.playOrder).toEqual(playOrder);

    const asciiOrder = { measures: [1, 1] };
    const repeatMarks = [{ bar: 1, count: 2 }, { bar: 'x' }] as unknown as ImportedTab['repeatMarks'];
    saveLibraryItem({ ...parseAsciiTab(riff(6), 'ascii.txt'), playOrder: asciiOrder, repeatMarks }, 120, 'normal', 'player', 0);
    const ascii = reloadFromStorage().find((item) => item.tab.sourceFileName === 'ascii.txt')?.tab;
    expect(ascii?.playOrder).toEqual(asciiOrder);
    expect(ascii?.repeatMarks).toEqual([{ bar: 1, count: 2 }]);

    const damaged = { ...playOrder, measures: [1, 3] };
    saveLibraryItem({ ...parseAsciiTab(riff(7), 'damaged.txt'), playOrder: damaged }, 120, 'normal', 'player', 0);
    const items = reloadFromStorage();
    expect(items.find((item) => item.tab.sourceFileName === 'damaged.txt')?.tab.playOrder).toBeUndefined();
  });

  it('restores the pitch curve of a bend and drops a damaged one', () => {
    const tab = parseAsciiTab(riff(5), 'bend.txt');
    const [first, second, ...others] = tab.tracks[0].notes;
    const notes = [
      { ...first, pitchCurve: [[0, 0], [1, 2]] as Array<[number, number]> },
      { ...second, pitchCurve: [[0, null]] as unknown as Array<[number, number]> },
      ...others,
    ];
    saveLibraryItem({ ...tab, tracks: [{ ...tab.tracks[0], notes }] }, 120, 'normal', 'player', 0);
    const restored = reloadFromStorage()[0].tab.tracks[0].notes;
    expect(restored[0].pitchCurve).toEqual([[0, 0], [1, 2]]);
    expect(restored[0].techniques).toBeUndefined();
    expect(restored[1].pitchCurve).toBeUndefined();
  });

  it('restores how a harmonic sounds and drops a damaged one', () => {
    const tab = parseAsciiTab(riff(5), 'harmonic.txt');
    const [first, second, ...others] = tab.tracks[0].notes;
    const harmonic = { type: 'pinch-harmonic' as const, symbol: '[]', semitones: 12 };
    const notes = [
      { ...first, techniques: [harmonic] },
      { ...second, techniques: [{ ...harmonic, semitones: 'high' as unknown as number }] },
      ...others,
    ];
    saveLibraryItem({ ...tab, tracks: [{ ...tab.tracks[0], notes }] }, 120, 'normal', 'player', 0);
    const restored = reloadFromStorage()[0].tab.tracks[0].notes;
    expect(restored[0].techniques).toEqual([harmonic]);
    expect(restored[1].techniques).toBeUndefined();
  });

  it('stores tabs compactly and restores them unchanged', () => {
    const text = Array.from({ length: 20 }, () => riff(5)).join('\n\n');
    const tab = parseAsciiTab(text, 'song.txt');
    saveLibraryItem(tab, 120, 'normal', 'player', 0);

    const storedLength = localStorage.getItem('tabrebel.library.v1')?.length ?? 0;
    expect(storedLength).toBeLessThan(JSON.stringify(tab).length / 2);

    const withoutNoteIds = (value: ImportedTab) => ({
      ...value,
      tracks: value.tracks.map((track) => ({
        ...track,
        notes: track.notes.map(({ id: _id, ...note }) => note),
      })),
    });
    const restored = reloadFromStorage()[0].tab;
    expect(withoutNoteIds(restored)).toEqual(withoutNoteIds(tab));
    expect(new Set(restored.tracks[0].notes.map((note) => note.id)).size).toBe(tab.tracks[0].notes.length);
  });

  it('loads libraries saved in the old format and moves them to content-based ids', () => {
    const tab = parseAsciiTab(riff(5), 'Pasted tab.txt');
    const legacyId = createLegacyAsciiTabId('Pasted tab.txt', riff(5));
    localStorage.setItem('tabrebel.library.v1', JSON.stringify([{
      id: legacyId,
      title: 'Old',
      savedLoops: [loop('kept')],
      tab: { ...tab, id: legacyId, originalText: riff(5), flippedText: 'x', notes: tab.tracks[0].notes },
    }]));

    const [item] = loadLibrary();
    expect(item.id).toBe(tab.id);
    expect(item.tab).toEqual(tab);
    expect(item.savedLoops).toHaveLength(1);
  });

  it('skips damaged items, keeps the readable ones, and leaves a recovery copy', () => {
    saveLibraryItem(parseAsciiTab(riff(5), 'good.txt'), 120, 'normal', 'player', 0);
    const [good] = JSON.parse(localStorage.getItem('tabrebel.library.v1') ?? '[]');
    const damaged = { id: 'a', title: 'A', tab: {} };
    const raw = JSON.stringify([damaged, { ...good, savedLoops: 'nope' }]);
    localStorage.setItem('tabrebel.library.v1', raw);

    const items = loadLibrary();
    expect(items.map((item) => item.sourceFileName)).toEqual(['good.txt']);
    expect(items[0].savedLoops).toBeUndefined();
    expect(localStorage.getItem('tabrebel.library.v1.recovery')).toBe(JSON.stringify([damaged]));
    expect(takeLibraryLoadWarning()).toContain('1 damaged saved tab was skipped.');
    expect(takeLibraryLoadWarning()).toBeNull();
  });

  it('keeps a copy of an unreadable library before a new one replaces it', () => {
    localStorage.setItem('tabrebel.library.v1', '{not-json');

    expect(loadLibrary()).toEqual([]);
    saveLibraryItem(parseAsciiTab(riff(5), 'new.txt'), 120, 'normal', 'player', 0);

    expect(localStorage.getItem('tabrebel.library.v1.recovery')).toBe('{not-json');
    expect(takeLibraryLoadWarning()).toContain('could not be read');
  });

  it('rejects a backup that contains only damaged items', () => {
    const result = importLibraryJson(JSON.stringify({ items: [{ id: 'a', title: 'A', tab: {} }] }));

    expect(result).toMatchObject({ ok: false, items: [], error: { kind: 'invalid-backup' } });
  });

  it('keeps newer local work and both sets of loops when restoring an older backup', () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00.000Z') });
    try {
      const tab = parseAsciiTab(riff(5), 'song.txt');
      saveLibraryItem(tab, 90, 'normal', 'player', 0);
      updateLibraryItemSavedLoops(tab.id, [loop('old')]);
      const backup = exportLibraryJson();

      vi.setSystemTime(new Date('2026-02-01T00:00:00.000Z'));
      saveLibraryItem(tab, 130, 'normal', 'player', 0);
      updateLibraryItemSavedLoops(tab.id, [loop('new')]);

      const result = importLibraryJson(backup);
      expect(result.ok).toBe(true);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].lastUsedTempo).toBe(130);
      expect(result.items[0].savedLoops?.map((entry) => entry.id)).toEqual(['new', 'old']);
    } finally {
      vi.useRealTimers();
    }
  });
});
