import type { ChordBarre, ChordDiagram } from '../types/tab';

export type ChordBrowserKey = 'C' | 'G' | 'D' | 'A' | 'E' | 'Am' | 'Em' | 'Bm' | 'F#m' | 'C#m';
export type ChordBrowserView = 'family' | 'variants';

export interface LibraryChordDiagram extends ChordDiagram { id: string }
export interface ChordKeyOption {
  id: ChordBrowserKey;
  label: string;
  quality: 'major' | 'minor';
}

export const CHORD_KEY_OPTIONS: ChordKeyOption[] = [
  { id: 'C', label: 'C', quality: 'major' },
  { id: 'G', label: 'G', quality: 'major' },
  { id: 'D', label: 'D', quality: 'major' },
  { id: 'A', label: 'A', quality: 'major' },
  { id: 'E', label: 'E', quality: 'major' },
  { id: 'Am', label: 'Am', quality: 'minor' },
  { id: 'Em', label: 'Em', quality: 'minor' },
  { id: 'Bm', label: 'Bm', quality: 'minor' },
  { id: 'F#m', label: 'F♯m', quality: 'minor' },
  { id: 'C#m', label: 'C♯m', quality: 'minor' },
];

type BarreInput = [fret: number, fromString: number, toString: number, finger?: number];

function d(id: string, name: string, frets: Array<number | null>, fingers: Array<number | null>, baseFret = 1, barres: BarreInput[] = []): LibraryChordDiagram {
  return { id, name, frets, fingers, baseFret, barres: barres.map(([fret, fromString, toString, finger]): ChordBarre => ({ fret, fromString, toString, finger })) };
}

const SHAPES: Record<string, LibraryChordDiagram> = {
  C: d('C-open', 'C', [null,3,2,0,1,0], [null,3,2,null,1,null]),
  C7: d('C7-open', 'C7', [null,3,2,3,1,0], [null,3,2,4,1,null]),
  Cmaj7: d('Cmaj7-open', 'Cmaj7', [null,3,2,0,0,0], [null,3,2,null,null,null]),
  C6: d('C6-open', 'C6', [null,3,2,2,1,0], [null,3,2,2,1,null]),
  Csus2: d('Csus2-open', 'Csus2', [null,3,0,0,1,3], [null,2,null,null,1,3]),
  Csus4: d('Csus4-open', 'Csus4', [null,3,3,0,1,1], [null,3,4,null,1,1], 1, [[1,4,5,1]]),
  G: d('G-open', 'G', [3,2,0,0,0,3], [2,1,null,null,null,3]),
  G7: d('G7-open', 'G7', [3,2,0,0,0,1], [3,2,null,null,null,1]),
  Gmaj7: d('Gmaj7-open', 'Gmaj7', [3,2,0,0,0,2], [3,2,null,null,null,1]),
  G6: d('G6-open', 'G6', [3,2,0,0,0,0], [2,1,null,null,null,null]),
  Gsus2: d('Gsus2-open', 'Gsus2', [3,0,0,0,3,3], [2,null,null,null,3,4]),
  Gsus4: d('Gsus4-open', 'Gsus4', [3,3,0,0,1,3], [2,3,null,null,1,4]),
  D: d('D-open', 'D', [null,null,0,2,3,2], [null,null,null,1,3,2]),
  D7: d('D7-open', 'D7', [null,null,0,2,1,2], [null,null,null,2,1,3]),
  Dmaj7: d('Dmaj7-open', 'Dmaj7', [null,null,0,2,2,2], [null,null,null,1,1,1], 1, [[2,3,5,1]]),
  D6: d('D6-open', 'D6', [null,null,0,2,0,2], [null,null,null,1,null,2]),
  Dsus2: d('Dsus2-open', 'Dsus2', [null,null,0,2,3,0], [null,null,null,1,3,null]),
  Dsus4: d('Dsus4-open', 'Dsus4', [null,null,0,2,3,3], [null,null,null,1,3,4]),
  A: d('A-open', 'A', [null,0,2,2,2,0], [null,null,1,2,3,null]),
  A7: d('A7-open', 'A7', [null,0,2,0,2,0], [null,null,2,null,3,null]),
  Amaj7: d('Amaj7-open', 'Amaj7', [null,0,2,1,2,0], [null,null,2,1,3,null]),
  A6: d('A6-open', 'A6', [null,0,2,2,2,2], [null,null,1,1,1,1], 1, [[2,2,5,1]]),
  Asus2: d('Asus2-open', 'Asus2', [null,0,2,2,0,0], [null,null,1,2,null,null]),
  Asus4: d('Asus4-open', 'Asus4', [null,0,2,2,3,0], [null,null,1,2,3,null]),
  E: d('E-open', 'E', [0,2,2,1,0,0], [null,2,3,1,null,null]),
  E7: d('E7-open', 'E7', [0,2,0,1,0,0], [null,2,null,1,null,null]),
  Emaj7: d('Emaj7-open', 'Emaj7', [0,2,1,1,0,0], [null,3,1,2,null,null]),
  E6: d('E6-open', 'E6', [0,2,2,1,2,0], [null,2,3,1,4,null]),
  Esus2: d('Esus2-open', 'Esus2', [0,2,4,4,0,0], [null,1,3,4,null,null]),
  Esus4: d('Esus4-open', 'Esus4', [0,2,2,2,0,0], [null,1,2,3,null,null]),
  Am: d('Am-open', 'Am', [null,0,2,2,1,0], [null,null,2,3,1,null]),
  Am7: d('Am7-open', 'Am7', [null,0,2,0,1,0], [null,null,2,null,1,null]),
  Am6: d('Am6-open', 'Am6', [null,0,2,2,1,2], [null,null,2,3,1,4]),
  Am9: d('Am9-position-5', 'Am9', [null,0,5,5,5,7], [null,null,1,1,1,3], 5, [[5,2,4,1]]),
  'Am(add9)': d('Am-add9-open', 'Am(add9)', [null,0,2,4,1,0], [null,null,2,4,1,null]),
  'Am-alt': d('Am-barre-5', 'Am (barre)', [5,7,7,5,5,5], [1,3,4,1,1,1], 5, [[5,0,5,1]]),
  Em: d('Em-open', 'Em', [0,2,2,0,0,0], [null,2,3,null,null,null]),
  Em7: d('Em7-open', 'Em7', [0,2,0,0,0,0], [null,2,null,null,null,null]),
  Em6: d('Em6-open', 'Em6', [0,2,2,0,2,0], [null,2,3,null,4,null]),
  Em9: d('Em9-open', 'Em9', [0,2,0,0,0,2], [null,1,null,null,null,2]),
  'Em(add9)': d('Em-add9-open', 'Em(add9)', [0,2,4,0,0,0], [null,1,3,null,null,null]),
  'Em-alt': d('Em-position-7', 'Em (alternate)', [null,7,9,9,8,7], [null,1,3,4,2,1], 7, [[7,1,5,1]]),
  Bm: d('Bm-barre-2', 'Bm', [null,2,4,4,3,2], [null,1,3,4,2,1], 2, [[2,1,5,1]]),
  Bm7: d('Bm7-barre-2', 'Bm7', [null,2,4,2,3,2], [null,1,3,1,2,1], 2, [[2,1,5,1]]),
  Bm6: d('Bm6-open', 'Bm6', [null,2,0,1,0,2], [null,2,null,1,null,3]),
  Bm9: d('Bm9-open', 'Bm9', [null,2,0,2,2,2], [null,1,null,2,3,4]),
  'Bm(add9)': d('Bm-add9-open', 'Bm(add9)', [null,2,0,4,3,2], [null,1,null,4,3,2]),
  'Bm-alt': d('Bm-barre-7', 'Bm (barre)', [7,9,9,7,7,7], [1,3,4,1,1,1], 7, [[7,0,5,1]]),
  'F#m': d('Fsharp-minor-barre-2', 'F♯m', [2,4,4,2,2,2], [1,3,4,1,1,1], 2, [[2,0,5,1]]),
  'F#m7': d('Fsharp-minor7-barre-2', 'F♯m7', [2,4,2,2,2,2], [1,3,1,1,1,1], 2, [[2,0,5,1]]),
  'F#m6': d('Fsharp-minor6-barre-2', 'F♯m6', [2,4,4,2,4,2], [1,2,3,1,4,1], 2, [[2,0,5,1]]),
  'F#m9': d('Fsharp-minor9-barre-2', 'F♯m9', [2,4,2,2,2,4], [1,3,1,1,1,4], 2, [[2,0,4,1]]),
  'F#m(add9)': d('Fsharp-minor-add9', 'F♯m(add9)', [2,4,4,2,2,4], [1,2,3,1,1,4], 2, [[2,0,4,1]]),
  'F#m-alt': d('Fsharp-minor-position-9', 'F♯m (alternate)', [null,9,11,11,10,9], [null,1,3,4,2,1], 9, [[9,1,5,1]]),
  'C#m': d('Csharp-minor-barre-4', 'C♯m', [null,4,6,6,5,4], [null,1,3,4,2,1], 4, [[4,1,5,1]]),
  'C#m7': d('Csharp-minor7-barre-4', 'C♯m7', [null,4,6,4,5,4], [null,1,3,1,2,1], 4, [[4,1,5,1]]),
  'C#m6': d('Csharp-minor6-position-2', 'C♯m6', [null,4,2,3,2,null], [null,4,1,2,1,null], 2, [[2,2,4,1]]),
  'C#m9': d('Csharp-minor9-position-2', 'C♯m9', [null,4,2,4,4,4], [null,2,1,3,3,3], 2, [[4,3,5,3]]),
  'C#m(add9)': d('Csharp-minor-add9', 'C♯m(add9)', [null,4,6,8,5,null], [null,1,2,4,3,null], 4),
  'C#m-alt': d('Csharp-minor-position-9', 'C♯m (barre)', [9,11,11,9,9,9], [1,3,4,1,1,1], 9, [[9,0,5,1]]),
  Dm: d('Dm-open', 'Dm', [null,null,0,2,3,1], [null,null,null,2,3,1]),
  F: d('F-barre-1', 'F', [1,3,3,2,1,1], [1,3,4,2,1,1], 1, [[1,0,5,1]]),
  Bdim: d('B-diminished', 'Bdim', [null,2,3,4,3,null], [null,1,2,4,3,null]),
  'F#dim': d('Fsharp-diminished', 'F♯dim', [null,null,4,2,1,2], [null,null,4,2,1,3]),
  'C#dim': d('Csharp-diminished', 'C♯dim', [null,4,5,6,5,null], [null,1,2,4,3,null], 4),
  'G#dim': d('Gsharp-diminished', 'G♯dim', [null,null,3,4,3,4], [null,null,1,3,2,4], 3),
  'D#dim': d('Dsharp-diminished', 'D♯dim', [null,6,7,5,7,null], [null,2,3,1,4,null], 5),
  B: d('B-barre-2', 'B', [null,2,4,4,4,2], [null,1,3,3,3,1], 2, [[2,1,5,1],[4,2,4,3]]),
  'C#': d('Csharp-major-barre-4', 'C♯', [null,4,6,6,6,4], [null,1,3,3,3,1], 4, [[4,1,5,1],[6,2,4,3]]),
  'G#': d('Gsharp-major-barre-4', 'G♯', [4,6,6,5,4,4], [1,3,4,2,1,1], 4, [[4,0,5,1]]),
  'G#m': d('Gsharp-minor-barre-4', 'G♯m', [4,6,6,4,4,4], [1,3,4,1,1,1], 4, [[4,0,5,1]]),
};

const KEY_FAMILIES: Record<ChordBrowserKey, string[]> = {
  C: ['C','Dm','Em','F','G','Am','Bdim'],
  G: ['G','Am','Bm','C','D','Em','F#dim'],
  D: ['D','Em','F#m','G','A','Bm','C#dim'],
  A: ['A','Bm','C#m','D','E','F#m','G#dim'],
  E: ['E','F#m','G#m','A','B','C#m','D#dim'],
  Am: ['Am','Bdim','C','Dm','E','F','G'],
  Em: ['Em','F#dim','G','Am','B','C','D'],
  Bm: ['Bm','C#dim','D','Em','F#m','G','A'],
  'F#m': ['F#m','G#dim','A','Bm','C#','D','E'],
  'C#m': ['C#m','D#dim','E','F#m','G#','A','B'],
};

const MAJOR_SUFFIXES = ['', '7', 'maj7', '6', 'sus2', 'sus4'];
const MINOR_SUFFIXES = ['', '7', '6', '9', '(add9)', '-alt'];

export function getChordKeyOption(key: ChordBrowserKey) {
  return CHORD_KEY_OPTIONS.find((option) => option.id === key) ?? CHORD_KEY_OPTIONS[0];
}

export function getChordsForBrowser(key: ChordBrowserKey, view: ChordBrowserView): LibraryChordDiagram[] {
  if (view === 'family') return KEY_FAMILIES[key].map((name) => SHAPES[name]);
  const option = getChordKeyOption(key);
  const root = option.quality === 'minor' ? key.slice(0, -1) : key;
  const names = (option.quality === 'major' ? MAJOR_SUFFIXES : MINOR_SUFFIXES)
    .map((suffix) => `${root}${option.quality === 'minor' ? 'm' : ''}${suffix}`);
  return names.map((name) => SHAPES[name]);
}

export function validateChordLibrary() {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  for (const diagram of Object.values(SHAPES)) {
    if (seenIds.has(diagram.id)) errors.push(`Duplicate chord id: ${diagram.id}`);
    seenIds.add(diagram.id);
    if (diagram.frets.length !== 6) errors.push(`${diagram.id} must have six frets`);
    if (diagram.fingers?.length !== 6) errors.push(`${diagram.id} must have six finger entries`);
    diagram.fingers?.forEach((finger) => {
      if (finger !== null && (finger < 1 || finger > 4)) errors.push(`${diagram.id} has invalid finger ${finger}`);
    });
    diagram.barres?.forEach((barre) => {
      if (barre.fromString < 0 || barre.toString > 5 || barre.fromString >= barre.toString) errors.push(`${diagram.id} has an invalid barre range`);
      if (barre.finger !== undefined && (barre.finger < 1 || barre.finger > 4)) errors.push(`${diagram.id} has invalid barre finger ${barre.finger}`);
    });
  }
  for (const option of CHORD_KEY_OPTIONS) {
    for (const view of ['family', 'variants'] as const) {
      if (getChordsForBrowser(option.id, view).some((diagram) => diagram === undefined)) errors.push(`${option.id} ${view} references a missing shape`);
    }
  }
  return errors;
}
