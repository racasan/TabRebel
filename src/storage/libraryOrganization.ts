import type { LibraryItem } from '../types/tab';

export type LibraryView = 'all' | 'recent' | 'favorites';

export interface PracticeLibrarySections {
  favorites: LibraryItem[];
  recent: LibraryItem[];
}

export const RECENT_LIBRARY_LIMIT = 10;
export const PRACTICE_LIBRARY_SECTION_LIMIT = 3;

function normalizeSearchText(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase();
}

function compareAlphabetically(left: LibraryItem, right: LibraryItem): number {
  return left.title.localeCompare(right.title, undefined, {
    numeric: true,
    sensitivity: 'base',
  }) || (left.artist ?? '').localeCompare(right.artist ?? '', undefined, {
    numeric: true,
    sensitivity: 'base',
  }) || left.sourceFileName.localeCompare(right.sourceFileName, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

function getOpenedTime(item: LibraryItem): number {
  const parsed = Date.parse(item.dateLastOpened);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortLibraryAlphabetically(items: LibraryItem[]): LibraryItem[] {
  return [...items].sort(compareAlphabetically);
}

export function sortLibraryByRecent(items: LibraryItem[]): LibraryItem[] {
  return [...items].sort((left, right) => (
    getOpenedTime(right) - getOpenedTime(left) || compareAlphabetically(left, right)
  ));
}

export function searchLibrary(items: LibraryItem[], query: string): LibraryItem[] {
  const normalizedQuery = normalizeSearchText(query.trim());
  if (!normalizedQuery) return [...items];

  return items.filter((item) => [
    item.title,
    item.artist ?? '',
    item.sourceFileName,
  ].some((value) => normalizeSearchText(value).includes(normalizedQuery)));
}

export function getLibraryViewItems(
  items: LibraryItem[],
  view: LibraryView,
  query = '',
): LibraryItem[] {
  const viewItems = view === 'recent'
    ? sortLibraryByRecent(items).slice(0, RECENT_LIBRARY_LIMIT)
    : sortLibraryAlphabetically(
      view === 'favorites' ? items.filter((item) => item.isFavorite) : items,
    );

  return searchLibrary(viewItems, query);
}

export function getPracticeLibrarySections(items: LibraryItem[]): PracticeLibrarySections {
  const favorites = sortLibraryAlphabetically(
    items.filter((item) => item.isFavorite),
  ).slice(0, PRACTICE_LIBRARY_SECTION_LIMIT);
  const recent = sortLibraryByRecent(
    items.filter((item) => !item.isFavorite),
  ).slice(0, PRACTICE_LIBRARY_SECTION_LIMIT);

  return { favorites, recent };
}
