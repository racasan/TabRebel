import type { ImportedTab } from '../types/tab';

export const NO_COMPATIBLE_GUITAR_TRACK_WARNING =
  'Warning: This file was not loaded because no compatible six-string guitar track with note events was found.';

export function getImportRejectionMessage(tab: ImportedTab): string | null {
  if (tab.sourceFormat === 'ascii' && tab.blocks.length === 0) {
    return 'Warning: This file was not loaded because no valid six-string tab block was found.';
  }

  const hasSixStringNotes = tab.tracks.some(
    (track) => track.stringCount === 6 && track.notes.length > 0,
  );
  if (!hasSixStringNotes) {
    return NO_COMPATIBLE_GUITAR_TRACK_WARNING;
  }

  return null;
}
