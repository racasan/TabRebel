import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadLastImportDirectory, saveLastImportDirectory } from './importDirectory';

const temporaryDirectories: string[] = [];

function makeTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'tabrebel-import-directory-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  temporaryDirectories.forEach((directory) => {
    rmSync(directory, { recursive: true, force: true });
  });
  temporaryDirectories.length = 0;
});

describe('last import directory', () => {
  it('saves and restores the directory containing an imported file', () => {
    const root = makeTemporaryDirectory();
    const tabsDirectory = join(root, 'tabs');
    const statePath = join(root, 'last-import-directory.json');
    mkdirSync(tabsDirectory);

    expect(saveLastImportDirectory(statePath, join(tabsDirectory, 'song.gp5'))).toBe(
      resolve(tabsDirectory),
    );
    expect(loadLastImportDirectory(statePath)).toBe(resolve(tabsDirectory));
  });

  it('ignores malformed state and folders that no longer exist', () => {
    const root = makeTemporaryDirectory();
    const statePath = join(root, 'last-import-directory.json');

    writeFileSync(statePath, '{invalid', 'utf8');
    expect(loadLastImportDirectory(statePath)).toBeUndefined();

    writeFileSync(statePath, JSON.stringify({
      lastImportDirectory: join(root, 'missing'),
    }), 'utf8');
    expect(loadLastImportDirectory(statePath)).toBeUndefined();
  });
});
