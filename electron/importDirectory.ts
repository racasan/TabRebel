import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

interface ImportDirectoryState {
  lastImportDirectory: string;
}

export function loadLastImportDirectory(statePath: string): string | undefined {
  try {
    const stored = JSON.parse(readFileSync(statePath, 'utf8')) as unknown;
    if (!isImportDirectoryState(stored)) return undefined;

    const directory = resolve(stored.lastImportDirectory);
    if (!isAbsolute(stored.lastImportDirectory) || !statSync(directory).isDirectory()) {
      return undefined;
    }
    return directory;
  } catch {
    return undefined;
  }
}

export function saveLastImportDirectory(statePath: string, selectedFilePath: string): string {
  const directory = dirname(resolve(selectedFilePath));
  const state: ImportDirectoryState = { lastImportDirectory: directory };
  writeFileSync(statePath, JSON.stringify(state), 'utf8');
  return directory;
}

function isImportDirectoryState(value: unknown): value is ImportDirectoryState {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<ImportDirectoryState>;
  return typeof candidate.lastImportDirectory === 'string' &&
    candidate.lastImportDirectory.trim().length > 0;
}
