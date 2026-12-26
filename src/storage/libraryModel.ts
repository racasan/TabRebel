import type {
  ImportedTab,
  LibraryItem,
  NeckOrientation,
  PracticeHistoryEntry,
  PracticeStats,
  SavedLoop,
  ViewMode,
} from '../types/tab';
import { unpackImportedTab } from './libraryCodec';

const MAX_PRACTICE_HISTORY_ENTRIES = 30;

export function normalizeLibraryItems(value: unknown): LibraryItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(readLibraryItem)
    .filter((item): item is LibraryItem => item !== null);
}

export function createSavedLibraryItem(
  items: LibraryItem[],
  tab: ImportedTab,
  lastUsedTempo: number,
  lastViewMode: ViewMode,
  lastNeckOrientation: NeckOrientation,
  lastPlaybackPosition: number,
  now = new Date().toISOString(),
): { item: LibraryItem; items: LibraryItem[] } {
  const previous = items.find((item) => item.id === tab.id);
  const item: LibraryItem = {
    id: tab.id,
    title: tab.title,
    artist: tab.artist,
    isFavorite: previous?.isFavorite ?? false,
    sourceFileName: tab.sourceFileName,
    ...(previous?.sourceLocation ? { sourceLocation: previous.sourceLocation } : {}),
    sourceFormat: tab.sourceFormat,
    originalTempo: tab.tempo.bpm,
    lastUsedTempo,
    lastPlaybackPosition,
    lastViewMode,
    lastNeckOrientation,
    dateImported: previous?.dateImported ?? now,
    dateLastOpened: now,
    ...(previous?.savedLoops && previous.savedLoops.length > 0 ? { savedLoops: previous.savedLoops } : {}),
    ...(previous?.practiceStats ? { practiceStats: previous.practiceStats } : {}),
    tab,
  };
  return { item, items: [item, ...items.filter((entry) => entry.id !== tab.id)] };
}

export function setLibraryFavorite(items: LibraryItem[], id: string, isFavorite: boolean) {
  const nextItems = items.map((item) => item.id === id ? { ...item, isFavorite } : item);
  return { item: nextItems.find((item) => item.id === id) ?? null, items: nextItems };
}

export function setLibrarySourceLocation(items: LibraryItem[], id: string, sourceLocation: string) {
  const normalizedLocation = sourceLocation.trim();
  const nextItems = items.map((item) => {
    if (item.id !== id) return item;
    const { sourceLocation: _sourceLocation, ...itemWithoutLocation } = item;
    return normalizedLocation
      ? { ...itemWithoutLocation, sourceLocation: normalizedLocation }
      : itemWithoutLocation;
  });
  return { item: nextItems.find((item) => item.id === id) ?? null, items: nextItems };
}

export function setLibrarySavedLoops(
  items: LibraryItem[],
  id: string,
  savedLoops: SavedLoop[],
) {
  const normalized = normalizeSavedLoops(savedLoops);
  const nextItems = items.map((item) => {
    if (item.id !== id) return item;
    const { savedLoops: _previous, ...rest } = item;
    return normalized.length > 0 ? { ...rest, savedLoops: normalized } : rest;
  });
  return { item: nextItems.find((item) => item.id === id) ?? null, items: nextItems };
}

export function appendLibraryPracticeSession(
  items: LibraryItem[],
  id: string,
  session: { bpm: number; durationMs: number; date?: string },
) {
  const safeDurationMs = Math.max(0, Math.round(Number.isFinite(session.durationMs) ? session.durationMs : 0));
  const safeBpm = Math.max(1, Math.round(Number.isFinite(session.bpm) ? session.bpm : 120));
  const date = session.date ?? new Date().toISOString();

  const nextItems = items.map((item) => {
    if (item.id !== id) return item;
    const previous = item.practiceStats;
    const nextEntry: PracticeHistoryEntry = {
      date,
      bpm: safeBpm,
      durationMs: safeDurationMs,
    };
    const nextHistory = [nextEntry, ...(previous?.history ?? [])].slice(0, MAX_PRACTICE_HISTORY_ENTRIES);
    const nextStats: PracticeStats = {
      totalPracticeMs: (previous?.totalPracticeMs ?? 0) + safeDurationMs,
      bestBpm: Math.max(previous?.bestBpm ?? 0, safeBpm),
      sessionsCount: (previous?.sessionsCount ?? 0) + 1,
      lastPracticedAt: date,
      history: nextHistory,
    };
    return {
      ...item,
      practiceStats: nextStats,
    };
  });

  return { item: nextItems.find((item) => item.id === id) ?? null, items: nextItems };
}

export function mergeImportedLibraryItems(
  existingItems: LibraryItem[],
  incomingItems: LibraryItem[],
): { items: LibraryItem[]; importedCount: number } {
  const mergedById = new Map<string, LibraryItem>();
  existingItems.forEach((item) => mergedById.set(item.id, item));
  incomingItems.forEach((item) => {
    const existing = mergedById.get(item.id);
    mergedById.set(item.id, existing ? mergeLibraryItem(existing, item) : item);
  });

  const merged = Array.from(mergedById.values())
    .sort((left, right) => getOpenedTime(right) - getOpenedTime(left));

  return {
    items: merged,
    importedCount: incomingItems.length,
  };
}

// Restoring a backup must not discard newer local work, so the most recently opened copy
// wins and the loops, favorite, and practice history of both copies are kept.
function mergeLibraryItem(existing: LibraryItem, incoming: LibraryItem): LibraryItem {
  const [newer, older] = getOpenedTime(incoming) > getOpenedTime(existing)
    ? [incoming, existing]
    : [existing, incoming];
  const newerLoops = newer.savedLoops ?? [];
  const newerLoopIds = new Set(newerLoops.map((loop) => loop.id));
  const savedLoops = [
    ...newerLoops,
    ...(older.savedLoops ?? []).filter((loop) => !newerLoopIds.has(loop.id)),
  ];
  const practiceStats = (older.practiceStats?.totalPracticeMs ?? 0) > (newer.practiceStats?.totalPracticeMs ?? 0)
    ? older.practiceStats
    : newer.practiceStats;

  return {
    ...newer,
    isFavorite: newer.isFavorite || older.isFavorite,
    ...(newer.sourceLocation || older.sourceLocation
      ? { sourceLocation: newer.sourceLocation ?? older.sourceLocation }
      : {}),
    ...(savedLoops.length > 0 ? { savedLoops } : {}),
    ...(practiceStats ? { practiceStats } : {}),
  };
}

function getOpenedTime(item: LibraryItem): number {
  return Date.parse(item.dateLastOpened) || 0;
}

export function formatPracticeDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  if (totalSeconds < 60) return `${Math.max(1, totalSeconds)}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

function normalizeSavedLoops(value: unknown): SavedLoop[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is SavedLoop => {
      if (!entry || typeof entry !== 'object') return false;
      const loop = entry as Partial<SavedLoop>;
      return (
        typeof loop.id === 'string' &&
        typeof loop.name === 'string' &&
        loop.name.trim().length > 0 &&
        typeof loop.startStepIndex === 'number' &&
        Number.isInteger(loop.startStepIndex) &&
        loop.startStepIndex >= 0 &&
        typeof loop.endStepIndex === 'number' &&
        Number.isInteger(loop.endStepIndex) &&
        loop.endStepIndex >= loop.startStepIndex
      );
    })
    .map((loop) => ({
      id: loop.id,
      name: loop.name.trim(),
      startStepIndex: loop.startStepIndex,
      endStepIndex: loop.endStepIndex,
      createdAt: typeof loop.createdAt === 'string' ? loop.createdAt : new Date().toISOString(),
    }));
}

function normalizePracticeStats(value: unknown): PracticeStats | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const stats = value as Partial<PracticeStats>;
  const totalPracticeMs = typeof stats.totalPracticeMs === 'number' && Number.isFinite(stats.totalPracticeMs)
    ? Math.max(0, Math.round(stats.totalPracticeMs))
    : 0;
  const bestBpm = typeof stats.bestBpm === 'number' && Number.isFinite(stats.bestBpm)
    ? Math.max(0, Math.round(stats.bestBpm))
    : 0;
  const sessionsCount = typeof stats.sessionsCount === 'number' && Number.isFinite(stats.sessionsCount)
    ? Math.max(0, Math.round(stats.sessionsCount))
    : 0;
  if (sessionsCount === 0 && totalPracticeMs === 0 && bestBpm === 0) return undefined;
  const history = Array.isArray(stats.history)
    ? stats.history
        .filter((entry): entry is PracticeHistoryEntry => (
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof entry.date === 'string' &&
          typeof entry.bpm === 'number' &&
          Number.isFinite(entry.bpm) &&
          typeof entry.durationMs === 'number' &&
          Number.isFinite(entry.durationMs)
        ))
        .slice(0, MAX_PRACTICE_HISTORY_ENTRIES)
    : [];

  return {
    totalPracticeMs,
    bestBpm,
    sessionsCount,
    lastPracticedAt: typeof stats.lastPracticedAt === 'string' ? stats.lastPracticedAt : new Date().toISOString(),
    history,
  };
}

function readLibraryItem(value: unknown): LibraryItem | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<LibraryItem>;
  if (typeof item.id !== 'string' || typeof item.title !== 'string') return null;
  const tab = unpackImportedTab(item.tab);
  if (!tab) return null;

  const { savedLoops, practiceStats, sourceLocation, ...rest } = item;
  const normalizedSavedLoops = normalizeSavedLoops(savedLoops);
  const normalizedStats = normalizePracticeStats(practiceStats);

  return {
    ...rest,
    id: item.id === item.tab?.id ? tab.id : item.id,
    title: item.title,
    artist: typeof item.artist === 'string' ? item.artist : undefined,
    isFavorite: item.isFavorite === true,
    sourceFileName: typeof item.sourceFileName === 'string' ? item.sourceFileName : tab.sourceFileName,
    ...(typeof sourceLocation === 'string' ? { sourceLocation } : {}),
    sourceFormat: tab.sourceFormat,
    originalTempo: readPositiveNumber(item.originalTempo, tab.tempo.bpm),
    lastUsedTempo: readPositiveNumber(item.lastUsedTempo, tab.tempo.bpm),
    lastPlaybackPosition: Number.isInteger(item.lastPlaybackPosition)
      ? Math.max(0, item.lastPlaybackPosition ?? 0)
      : 0,
    lastViewMode: item.lastViewMode === 'tabrebel' ? 'tabrebel' : 'normal',
    lastNeckOrientation: item.lastNeckOrientation === 'audience' ? 'audience' : 'player',
    dateImported: typeof item.dateImported === 'string' ? item.dateImported : tab.importedAt,
    dateLastOpened: typeof item.dateLastOpened === 'string' ? item.dateLastOpened : tab.importedAt,
    ...(normalizedSavedLoops.length > 0 ? { savedLoops: normalizedSavedLoops } : {}),
    ...(normalizedStats ? { practiceStats: normalizedStats } : {}),
    tab,
  };
}

function readPositiveNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}
