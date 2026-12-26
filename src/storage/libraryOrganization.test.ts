import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '../types/tab';
import {
  getLibraryViewItems,
  getPracticeLibrarySections,
  searchLibrary,
  sortLibraryAlphabetically,
  sortLibraryByRecent,
} from './libraryOrganization';

function libraryItem(overrides: Partial<LibraryItem> & Pick<LibraryItem, 'id' | 'title'>): LibraryItem {
  return {
    artist: undefined,
    dateImported: '2026-01-01T00:00:00.000Z',
    dateLastOpened: '2026-01-01T00:00:00.000Z',
    isFavorite: false,
    lastNeckOrientation: 'player',
    lastPlaybackPosition: 0,
    lastUsedTempo: 120,
    lastViewMode: 'normal',
    originalTempo: 120,
    sourceFileName: `${overrides.title}.tab`,
    sourceFormat: 'ascii',
    tab: {} as LibraryItem['tab'],
    ...overrides,
  };
}

describe('library organization', () => {
  it('searches title, artist, and source filename case-insensitively', () => {
    const items = [
      libraryItem({
        id: 'one',
        title: 'Little Wing',
        artist: 'Jimi Hendrix',
        sourceFileName: 'practice-one.gp5',
        sourceLocation: 'C:\\Secret\\Archive',
      }),
      libraryItem({ id: 'two', title: 'Blackbird', artist: 'The Beatles' }),
    ];

    expect(searchLibrary(items, 'LITTLE').map((item) => item.id)).toEqual(['one']);
    expect(searchLibrary(items, 'hendrix').map((item) => item.id)).toEqual(['one']);
    expect(searchLibrary(items, 'ONE.GP5').map((item) => item.id)).toEqual(['one']);
    expect(searchLibrary(items, 'Secret')).toEqual([]);
  });

  it('sorts All and Favorites alphabetically with numeric title ordering', () => {
    const items = [
      libraryItem({ id: 'ten', title: 'Song 10', isFavorite: true }),
      libraryItem({ id: 'two', title: 'song 2', isFavorite: true }),
      libraryItem({ id: 'alpha', title: 'Another Song' }),
    ];

    expect(sortLibraryAlphabetically(items).map((item) => item.id)).toEqual([
      'alpha',
      'two',
      'ten',
    ]);
    expect(getLibraryViewItems(items, 'favorites').map((item) => item.id)).toEqual([
      'two',
      'ten',
    ]);
  });

  it('sorts Recent newest first and limits the view to ten items before searching', () => {
    const items = Array.from({ length: 12 }, (_, index) => libraryItem({
      id: `item-${index}`,
      title: `Song ${index}`,
      dateLastOpened: `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
    }));

    expect(sortLibraryByRecent(items)[0].id).toBe('item-11');
    expect(getLibraryViewItems(items, 'recent')).toHaveLength(10);
    expect(getLibraryViewItems(items, 'recent', 'Song 0')).toEqual([]);
  });

  it('builds three alphabetical favorites and three distinct recent non-favorites', () => {
    const items = [
      libraryItem({ id: 'favorite-z', title: 'Zulu', isFavorite: true }),
      libraryItem({ id: 'favorite-a', title: 'Alpha', isFavorite: true }),
      libraryItem({ id: 'favorite-b', title: 'Bravo', isFavorite: true }),
      libraryItem({ id: 'favorite-extra', title: 'Charlie', isFavorite: true }),
      ...Array.from({ length: 4 }, (_, index) => libraryItem({
        id: `recent-${index}`,
        title: `Recent ${index}`,
        dateLastOpened: `2026-02-0${index + 1}T00:00:00.000Z`,
      })),
    ];

    const sections = getPracticeLibrarySections(items);

    expect(sections.favorites.map((item) => item.id)).toEqual([
      'favorite-a',
      'favorite-b',
      'favorite-extra',
    ]);
    expect(sections.recent.map((item) => item.id)).toEqual([
      'recent-3',
      'recent-2',
      'recent-1',
    ]);
    expect(new Set([...sections.favorites, ...sections.recent].map((item) => item.id)).size).toBe(6);
  });
});
