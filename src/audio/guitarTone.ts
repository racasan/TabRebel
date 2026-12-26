export type GuitarTone = 'freepats-clean' | 'synthetic-pluck';

export const DEFAULT_GUITAR_TONE: GuitarTone = 'synthetic-pluck';

export const GUITAR_TONE_OPTIONS: Array<{ value: GuitarTone; label: string }> = [
  { value: 'freepats-clean', label: 'Clean Electric' },
  { value: 'synthetic-pluck', label: 'Synthetic Pluck' },
];
