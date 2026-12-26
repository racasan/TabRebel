import { getTuningDisplayLabels } from '../audio/guitarTuning';
import type { ImportedTab, ViewMode } from '../types/tab';
import { getDisplayNotesForTabView } from './tabHighlight';
import { getTabMarksByRow } from './tabMarks';

export function buildExportTabText(
  tab: ImportedTab,
  viewMode: ViewMode,
  options?: {
    capo?: number;
    transpose?: number;
  },
): string {
  const track = tab.tracks[0];
  const tuning = getTuningDisplayLabels(track?.tuning).join(' ');
  const capo = options?.capo ?? 0;
  const transpose = options?.transpose ?? 0;
  const headerLines = [
    tab.title,
    tab.artist ? `Artist: ${tab.artist}` : null,
    `View: ${viewMode === 'tabrebel' ? 'TabRebel (Low E on top)' : 'Normal (High e on top)'}`,
    `Tuning: ${tuning}`,
    `Tempo: ${tab.tempo.bpm} BPM`,
    capo > 0 ? `Capo: Fret ${capo}` : null,
    transpose !== 0 ? `Transpose: ${transpose > 0 ? `+${transpose}` : transpose} semitones` : null,
  ].filter((line): line is string => line !== null);

  const chordLines = tab.chordDiagrams && tab.chordDiagrams.length > 0
    ? [
        '',
        `Chords: ${tab.chordDiagrams.map((chord) => `${chord.name} (${chord.frets.map((fret) => fret ?? 'x').join('')})`).join('  ')}`,
      ]
    : [];

  const tabText = viewMode === 'normal' ? tab.tabText : tab.flippedTabText;
  const marksByRow = getTabMarksByRow(tabText, getDisplayNotesForTabView(track?.notes ?? [], viewMode), tab.repeatMarks);
  const body = tabText
    .split('\n')
    .flatMap((line, row) => [...(marksByRow.get(row) ?? []), line])
    .join('\n');
  return [...headerLines, ...chordLines, '', body, ''].join('\n');
}

export function getExportFileName(tab: ImportedTab, viewMode: ViewMode): string {
  const safeBase = tab.title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'tabrebel-tab';
  const suffix = viewMode === 'tabrebel' ? '-tabrebel' : '-normal';
  return `${safeBase}${suffix}.txt`;
}

export function downloadTextFile(fileName: string, content: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
