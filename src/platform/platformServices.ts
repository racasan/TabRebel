export type AppPage = 'practice' | 'library' | 'tiny-loops' | 'scales' | 'chords' | 'settings';

export const APP_PAGES: Array<{ id: AppPage; label: string }> = [
  { id: 'practice', label: 'Practice' },
  { id: 'library', label: 'Library' },
  { id: 'tiny-loops', label: 'Tiny Loops' },
  { id: 'scales', label: 'Scales' },
  { id: 'chords', label: 'Chords' },
  { id: 'settings', label: 'Settings' },
];

export function isElectronDesktop(): boolean {
  return typeof window !== 'undefined' && Boolean(window.tabRebelDesktop);
}
