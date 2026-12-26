import type { ChordDiagram } from '../types/tab';

const STRING_LABELS = ['low E', 'A', 'D', 'G', 'B', 'high E'];
const STRING_XS = [18, 38, 58, 78, 98, 118];
const GRID_TOP = 30;
const FRET_HEIGHT = 24;
const FRET_COUNT = 5;

function getBaseFret(diagram: ChordDiagram) {
  if (diagram.baseFret) return diagram.baseFret;
  const playedFrets = diagram.frets.filter((fret): fret is number => fret !== null && fret > 0);
  const minimumFret = Math.min(...playedFrets);
  return Number.isFinite(minimumFret) && minimumFret > FRET_COUNT ? minimumFret : 1;
}

function getFretY(fret: number, baseFret: number) {
  const visiblePosition = Math.max(1, Math.min(FRET_COUNT, fret - baseFret + 1));
  return GRID_TOP + (visiblePosition - 0.5) * FRET_HEIGHT;
}

export function getChordDiagramDescription(diagram: ChordDiagram) {
  const strings = diagram.frets.map((fret, index) => {
    const status = fret === null ? 'muted' : fret === 0 ? 'open' : `fret ${fret}`;
    const finger = diagram.fingers?.[index];
    return `${STRING_LABELS[index]} ${status}${finger ? `, finger ${finger}` : ''}`;
  });
  return `${diagram.name} chord: ${strings.join('; ')}`;
}

export interface ChordDiagramCardProps {
  diagram: ChordDiagram;
  compact?: boolean;
}

export function ChordDiagramCard({ diagram, compact = false }: ChordDiagramCardProps) {
  const baseFret = getBaseFret(diagram);
  const description = getChordDiagramDescription(diagram);

  return (
    <article className={`chord-diagram-card${compact ? ' compact' : ''}`} aria-label={`${diagram.name} chord diagram`}>
      <strong>{diagram.name}</strong>
      <svg viewBox="0 0 136 166" role="img" aria-label={description}>
        {diagram.frets.map((fret, index) => (
          <text className="chord-open-marker" x={STRING_XS[index]} y="17" key={`${index}-${fret}`}>
            {fret === null ? '×' : fret === 0 ? 'O' : ''}
          </text>
        ))}
        {STRING_XS.map((x) => (
          <line className="chord-string-line" x1={x} x2={x} y1={GRID_TOP} y2={GRID_TOP + FRET_COUNT * FRET_HEIGHT} key={x} />
        ))}
        {Array.from({ length: FRET_COUNT + 1 }, (_, index) => {
          const y = GRID_TOP + index * FRET_HEIGHT;
          return <line className={index === 0 && baseFret === 1 ? 'chord-nut-line' : 'chord-fret-line'} x1={STRING_XS[0]} x2={STRING_XS[5]} y1={y} y2={y} key={y} />;
        })}
        {diagram.barres?.map((barre) => (
          <line className="chord-barre-line" x1={STRING_XS[barre.fromString]} x2={STRING_XS[barre.toString]} y1={getFretY(barre.fret, baseFret)} y2={getFretY(barre.fret, baseFret)} key={`${barre.fret}-${barre.fromString}-${barre.toString}`} />
        ))}
        {diagram.frets.map((fret, index) => {
          if (fret === null || fret === 0) return null;
          const y = getFretY(fret, baseFret);
          const finger = diagram.fingers?.[index];
          return (
            <g className="chord-fret-marker" key={`${index}-dot`}>
              <circle className="chord-fret-dot" cx={STRING_XS[index]} cy={y} r="9" />
              {finger ? <text className="chord-finger-number" x={STRING_XS[index]} y={y + 4}>{finger}</text> : null}
            </g>
          );
        })}
        {baseFret > 1 ? <text className="chord-fret-number" x="128" y={GRID_TOP + 17}>{baseFret}fr</text> : null}
      </svg>
    </article>
  );
}

export function ChordDiagramStrip({ chordDiagrams }: { chordDiagrams: ChordDiagram[] }) {
  if (chordDiagrams.length === 0) return null;
  return (
    <div className="chord-diagram-strip" aria-label="Imported chord diagrams">
      {chordDiagrams.map((diagram) => (
        <ChordDiagramCard compact diagram={diagram} key={`${diagram.name}-${diagram.frets.join('-')}`} />
      ))}
    </div>
  );
}
