import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChordDiagramCard, getChordDiagramDescription } from './ChordDiagramModule';

describe('ChordDiagramCard', () => {
  it('renders open, muted, fingered, shifted, and barre notation', () => {
    const diagram = {
      name: 'F♯m',
      frets: [2, 4, 4, 2, 2, 2],
      fingers: [1, 3, 4, 1, 1, 1],
      baseFret: 2,
      barres: [{ fret: 2, fromString: 0, toString: 5, finger: 1 }],
    };
    const markup = renderToStaticMarkup(<ChordDiagramCard diagram={diagram} />);

    expect(markup).toContain('chord-barre-line');
    expect(markup).toContain('chord-finger-number');
    expect(markup).toContain('2fr');
    expect(markup).toContain('low E fret 2, finger 1');
  });

  it('keeps basic imported diagrams compatible when optional metadata is absent', () => {
    const diagram = { name: 'C', frets: [null, 3, 2, 0, 1, 0] };
    const markup = renderToStaticMarkup(<ChordDiagramCard compact diagram={diagram} />);

    expect(markup).toContain('×');
    expect(markup).toContain('O');
    expect(markup).not.toContain('chord-finger-number');
    expect(getChordDiagramDescription(diagram)).toContain('low E muted; A fret 3');
  });
});
