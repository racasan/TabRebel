import type { ImportedTab, LibraryItem, NeckOrientation, SavedLoop, ViewMode } from '../types/tab';
import {
  appendLibraryPracticeSession,
  createSavedLibraryItem,
  mergeImportedLibraryItems,
  normalizeLibraryItems,
  setLibraryFavorite,
  setLibrarySavedLoops,
  setLibrarySourceLocation,
} from './libraryModel';
import { packImportedTab } from './libraryCodec';

const STORAGE_KEY = 'tabrebel.library.v1';
const RECOVERY_STORAGE_KEY = 'tabrebel.library.v1.recovery';

let cachedRaw: string | null = null;
let cachedItems: LibraryItem[] | null = null;
let loadWarning: string | null = null;
const serializedTabs = new WeakMap<ImportedTab, string>();

export type LibraryWriteErrorKind = 'quota' | 'serialization' | 'storage' | 'invalid-backup';

export interface LibraryWriteError {
  kind: LibraryWriteErrorKind;
  message: string;
}

export type LibraryMutationResult<T> =
  | {
      ok: true;
      value: T;
      items: LibraryItem[];
    }
  | {
      ok: false;
      items: LibraryItem[];
      error: LibraryWriteError;
    };

export function loadLibrary(): LibraryItem[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    cachedRaw = null;
    cachedItems = null;
    return [];
  }
  if (raw === cachedRaw && cachedItems !== null) {
    return [...cachedItems];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  if (!Array.isArray(parsed)) {
    cachedRaw = null;
    cachedItems = null;
    loadWarning = moveLibraryToRecovery(raw)
      ? 'The saved library could not be read. A copy was kept in browser storage, and a new library was started.'
      : 'The saved library could not be read.';
    return [];
  }

  const normalized = normalizeLibraryItems(parsed);
  const skippedCount = parsed.length - normalized.length;
  if (skippedCount > 0) {
    const subject = skippedCount === 1 ? '1 damaged saved tab was' : `${skippedCount} damaged saved tabs were`;
    const skippedItems = parsed.filter((item) => normalizeLibraryItems([item]).length === 0);
    const wasCopied = copyLibraryToRecovery(JSON.stringify(skippedItems));
    loadWarning = `${subject} skipped.${wasCopied ? ' A copy was kept in browser storage.' : ''}`;
  }
  cachedRaw = raw;
  cachedItems = normalized;
  return [...normalized];
}

/** Returns the message from the last damaged library load once, then clears it. */
export function takeLibraryLoadWarning(): string | null {
  const warning = loadWarning;
  loadWarning = null;
  return warning;
}

function copyLibraryToRecovery(raw: string): boolean {
  try {
    localStorage.setItem(RECOVERY_STORAGE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

// Storage may not have room for two copies, so the original is removed first.
function moveLibraryToRecovery(raw: string): boolean {
  localStorage.removeItem(STORAGE_KEY);
  if (copyLibraryToRecovery(raw)) return true;
  try {
    localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    // Storage is unavailable, so neither copy can be written.
  }
  return false;
}

export function saveLibraryItem(
  tab: ImportedTab,
  lastUsedTempo: number,
  lastViewMode: ViewMode,
  lastNeckOrientation: NeckOrientation,
  lastPlaybackPosition: number,
): LibraryMutationResult<LibraryItem> {
  const library = loadLibrary();
  const { item, items } = createSavedLibraryItem(
    library, tab, lastUsedTempo, lastViewMode, lastNeckOrientation, lastPlaybackPosition,
  );
  return writeLibrary(items, library, item);
}

export function updateLibraryItemFavorite(
  id: string,
  isFavorite: boolean,
): LibraryMutationResult<LibraryItem | null> {
  const library = loadLibrary();
  const result = setLibraryFavorite(library, id, isFavorite);
  return writeLibrary(result.items, library, result.item);
}

export function updateLibraryItemSourceLocation(
  id: string,
  sourceLocation: string,
): LibraryMutationResult<LibraryItem | null> {
  const library = loadLibrary();
  const result = setLibrarySourceLocation(library, id, sourceLocation);
  return writeLibrary(result.items, library, result.item);
}

export function updateLibraryItemSavedLoops(
  id: string,
  savedLoops: SavedLoop[],
): LibraryMutationResult<LibraryItem | null> {
  const library = loadLibrary();
  const result = setLibrarySavedLoops(library, id, savedLoops);
  return writeLibrary(result.items, library, result.item);
}

export function recordLibraryPracticeSession(
  id: string,
  session: { bpm: number; durationMs: number; date?: string },
): LibraryMutationResult<LibraryItem | null> {
  const library = loadLibrary();
  if (!library.some((item) => item.id === id)) {
    return { ok: true, value: null, items: library };
  }
  const result = appendLibraryPracticeSession(library, id, session);
  return writeLibrary(result.items, library, result.item);
}

export function deleteLibraryItem(id: string): LibraryMutationResult<string> {
  const library = loadLibrary();
  const items = library.filter((item) => item.id !== id);
  return writeLibrary(items, library, id);
}

export function clearLibrary(): LibraryMutationResult<number> {
  const library = loadLibrary();
  const result = writeLibrary([], library, library.length);
  if (result.ok) localStorage.removeItem(RECOVERY_STORAGE_KEY);
  return result;
}

export function exportLibraryJson(): string {
  const items = loadLibrary();
  return JSON.stringify(
    {
      version: 1,
      app: 'TabRebel',
      exportedAt: new Date().toISOString(),
      items,
    },
    null,
    2,
  );
}

export function importLibraryJson(rawJson: string): LibraryMutationResult<number> {
  const library = loadLibrary();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      items: library,
      error: {
        kind: 'invalid-backup',
        message: 'The selected file is not valid JSON.',
      },
    };
  }

  const candidateItems = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : null);

  if (!candidateItems) {
    return {
      ok: false,
      items: library,
      error: {
        kind: 'invalid-backup',
        message: 'The selected file does not contain a TabRebel library backup.',
      },
    };
  }

  const normalizedIncoming = normalizeLibraryItems(candidateItems);
  if (normalizedIncoming.length === 0 && candidateItems.length > 0) {
    return {
      ok: false,
      items: library,
      error: {
        kind: 'invalid-backup',
        message: 'No valid saved tabs were found in that backup file.',
      },
    };
  }

  const merged = mergeImportedLibraryItems(library, normalizedIncoming);
  return writeLibrary(merged.items, library, merged.importedCount);
}

function writeLibrary<T>(
  items: LibraryItem[],
  previousItems: LibraryItem[],
  value: T,
): LibraryMutationResult<T> {
  let serialized: string;
  try {
    serialized = `[${items.map(serializeLibraryItem).join(',')}]`;
  } catch (error) {
    return {
      ok: false,
      items: previousItems,
      error: {
        kind: 'serialization',
        message: getErrorMessage(error, 'The library data could not be serialized.'),
      },
    };
  }

  try {
    localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedItems = items;
    return { ok: true, value, items };
  } catch (error) {
    return {
      ok: false,
      items: previousItems,
      error: {
        kind: isQuotaExceededError(error) ? 'quota' : 'storage',
        message: getErrorMessage(error, 'The library could not be written to local storage.'),
      },
    };
  }
}

// Most writes only change an item's metadata, so the large tab payload is serialized once.
function serializeLibraryItem(item: LibraryItem): string {
  const { tab, ...metadata } = item;
  let serializedTab = serializedTabs.get(tab);
  if (serializedTab === undefined) {
    serializedTab = JSON.stringify(packImportedTab(tab));
    serializedTabs.set(tab, serializedTab);
  }
  return `${JSON.stringify(metadata).slice(0, -1)},"tab":${serializedTab}}`;
}

function isQuotaExceededError(error: unknown): boolean {
  return error instanceof DOMException && (
    error.name === 'QuotaExceededError'
    || error.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || error.code === 22
    || error.code === 1014
  );
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
