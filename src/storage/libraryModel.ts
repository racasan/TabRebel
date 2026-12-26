import type {
  ImportedTab,
  LibraryItem,
  NeckOrientation,
  PracticeHistoryEntry,
  PracticeStats,
  SavedLoop,
  ViewMode,
} from '../types/tab';

const MAX_PRACTICE_HISTORY_ENTRIES = 30;

export function normalizeLibraryItems(value: unknown): LibraryItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isLibraryItem)
    .map((item) => {
      const normalizedSavedLoops = normalizeSavedLoops(item.savedLoops);
      const normalizedStats = normalizePracticeStats(item.practiceStats);
      const normalizedViewMode: ViewMode =
        item.lastViewMode === 'tabrebel'
          ? 'tabrebel'
          : 'normal';

      return {
        ...item,
        isFavorite: item.isFavorite === true,
        lastViewMode: normalizedViewMode,
        ...(normalizedSavedLoops.length > 0 ? { savedLoops: normalizedSavedLoops } : {}),
        ...(normalizedStats ? { practiceStats: normalizedStats } : {}),
      };
    });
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
  incomingItems.forEach((item) => mergedById.set(item.id, item));

  const merged = Array.from(mergedById.values()).sort((left, right) => {
    const leftTime = Date.parse(left.dateLastOpened) || 0;
    const rightTime = Date.parse(right.dateLastOpened) || 0;
    return rightTime - leftTime;
  });

  return {
    items: merged,
    importedCount: incomingItems.length,
  };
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

function isLibraryItem(value: unknown): value is LibraryItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<LibraryItem>;
  return typeof item.id === 'string'
    && typeof item.title === 'string'
    && typeof item.tab === 'object'
    && item.tab !== null;
}
