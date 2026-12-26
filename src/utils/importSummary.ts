import type { ImportedTab } from '../types/tab';

export function getImportSuccessMessage(tab: ImportedTab, displayName: string): string {
  if (tab.sourceFormat === 'guitar-pro') {
    const track = tab.tracks[0];
    const noteCount = track?.notes.length ?? 0;
    return [
      `Imported ${displayName}.`,
      `Track: ${track?.name || 'Six-string guitar'}.`,
      `Tempo: ${tab.tempo.bpm} BPM.`,
      `Notes: ${noteCount}.`,
      ...tab.warnings,
    ].join(' ');
  }

  return [
    `Imported ${displayName} with ${tab.blocks.length} tab block${tab.blocks.length === 1 ? '' : 's'}.`,
    ...tab.warnings,
  ].join(' ');
}
