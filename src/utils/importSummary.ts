import type { ImportedTab } from '../types/tab';

export function getImportSuccessMessage(tab: ImportedTab, displayName: string): string {
  if (tab.sourceFormat === 'guitar-pro') {
    const track = tab.tracks[0];
    const noteCount = track?.notes.length ?? 0;
    const warningText = tab.warnings.length === 0 ? '' : ` ${tab.warnings.length} import note${tab.warnings.length === 1 ? '' : 's'} to review.`;

    return [
      `Imported ${displayName}.`,
      `Track: ${track?.name || 'Six-string guitar'}.`,
      `Tempo: ${tab.tempo.bpm} BPM.`,
      `Notes: ${noteCount}.`,
    ].join(' ') + warningText;
  }

  return tab.blocks.length > 0
    ? `Imported ${displayName} with ${tab.blocks.length} tab block${tab.blocks.length === 1 ? '' : 's'}.`
    : `Imported ${displayName}, but no six-string tab block was found.`;
}
