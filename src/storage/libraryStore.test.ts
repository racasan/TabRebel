import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteLibraryItem,
  loadLibrary,
  saveLibraryItem,
  updateLibraryItemFavorite,
  updateLibraryItemSourceLocation,
} from './libraryStore';
import type { ImportedTab } from '../types/tab';

function makeTab(id: string, title: string): ImportedTab {
  return {
    id,
    title,
    sourceFileName: `${title}.txt`,
    sourceFormat: 'ascii',
    originalText: 'e|--0--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|',
    flippedText: 'E|-----|\nA|-----|\nD|-----|\nG|-----|\nB|-----|\ne|--0--|',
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
