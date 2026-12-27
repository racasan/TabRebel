import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Guitar } from 'lucide-react';
import { resolveTuningOpenMidi } from '../audio/guitarTuning';
import {
  getAutoFretPage,
  getDoubleFretInlays,
  getFretBoundaryValues,
  getFretInlayPositions,
  getFretPositionInWindow,
  getNeckFretWindow,
  getNeckStringRows,
  getScaleMarkersForRange,
  isFretInWindow,
  SCALE_OPTIONS,
  SCALE_ROOTS,
  type NeckFretPage,
  type ScaleRoot,
  type ScaleType,
} from '../components/guitarNeckModel';
import type { NeckOrientation, TabNoteEvent } from '../types/tab';
import type { GuitarNotePosition } from '../audio/guitarAudio';
import type { OnionSkinNoteDepth } from '../utils/tabHighlight';
import { getTechniqueMarker } from '../utils/tabTechniques';
import { TechniqueHints } from './TechniqueHints';
import { SegmentedControl } from './ViewPlayControlModule';

export interface ScaleSelectorModuleProps {
  scaleRoot: ScaleRoot;
  scaleType: ScaleType;
  onScaleRootChange: (root: ScaleRoot) => void;
  onScaleTypeChange: (type: ScaleType) => void;
}

export function ScaleSelectorModule({ scaleRoot, scaleType, onScaleRootChange, onScaleTypeChange }: ScaleSelectorModuleProps) {
  return (
    <div className="scale-selector-module" aria-label="Scale viewer controls" data-module-id="scale-selector">
      <label>
        Root
        <select aria-label="Root" value={scaleRoot} onChange={(event) => onScaleRootChange(event.target.value as ScaleRoot)}>
          {SCALE_ROOTS.map((root) => <option value={root} key={root}>{root}</option>)}
        </select>
      </label>
      <label>
        Scale
        <select aria-label="Scale" value={scaleType} onChange={(event) => onScaleTypeChange(event.target.value as ScaleType)}>
          {SCALE_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
        </select>
      </label>
    </div>
  );
}

export interface GuitarNeckModuleProps extends ScaleSelectorModuleProps {
  activeNotes: TabNoteEvent[];
  capo?: number;
  isLeftHanded?: boolean;
  onionSkinNotes?: OnionSkinNoteDepth[];
  orientation: NeckOrientation;
  pitchShiftSemitones?: number;
  tuning?: readonly string[];
  tuningMidi?: readonly number[];
  onNoteClick?: (note: GuitarNotePosition) => void;
  onNeckOrientationChange?: (orientation: NeckOrientation) => void;
  showScaleSelector?: boolean;
  showTechniqueHints?: boolean;
}

function getActiveStepKey(activeNotes: TabNoteEvent[]): string {
  return activeNotes
    .map((note) => `${note.id}:${note.string}:${note.fret}:${note.startMs}`)
    .sort()
    .join('|');
}

const StaticNeckLayer = memo(function StaticNeckLayer({
  capo,
  fretPage,
  isLeftHanded,
  onNoteClick,
  orientation,
  scaleRoot,
  scaleType,
  tuning,
  soundingTuningMidi,
}: {
  capo: number;
  fretPage: NeckFretPage;
  isLeftHanded: boolean;
  onNoteClick?: (note: GuitarNotePosition) => void;
  orientation: NeckOrientation;
  scaleRoot: ScaleRoot;
  scaleType: ScaleType;
  tuning?: readonly string[];
  soundingTuningMidi: readonly number[];
}) {
  const left = 70;
  const right = 990;
  const top = 36;
  const bottom = 204;
  const fretSpan = 12;
  const fretWindow = getNeckFretWindow(fretPage);
  const stringRows = getNeckStringRows(tuning);
  const stringYs = stringRows.map((_, index) => top + (index * (bottom - top)) / 5);
  const yByString = new Map(stringRows.map((row, index) => [row.string, stringYs[index]]));
  const isNutOnRight = orientation === 'player' ? !isLeftHanded : isLeftHanded;
  const positionX = (position: number) => {
    const clamped = Math.max(0, Math.min(position, fretSpan));
    const x = left + (clamped / fretSpan) * (right - left);
    return isNutOnRight ? right - (x - left) : x;
  };
  const markerX = (fret: number) => {
    if (fret < 0) return isNutOnRight ? right + 16 : left - 16;
    return positionX(getFretPositionInWindow(fret, fretPage) ?? 0);
  };
  const boundaryX = (fret: number) => positionX(fret - fretWindow.boundaryStart);
  const scaleMarkers = getScaleMarkersForRange(
    scaleRoot,
    scaleType,
    Math.max(fretWindow.startFret, capo),
    fretWindow.endFret,
    soundingTuningMidi,
  );
  const showCapoBar = capo > 0 && fretPage === 'low' && capo <= 12;

  return (
    <>
      <rect className="neck-board" x={left} y={top} width={right - left} height={bottom - top} />
      {getFretInlayPositions(fretPage).map((fret) => (
        <circle
          className="fret-inlay"
          cx={markerX(fret)}
          cy={(top + bottom) / 2}
          r="10"
          key={fret}
        />
      ))}
      {getDoubleFretInlays(fretPage).map((inlay) => {
        const upperY = yByString.get(inlay.upperString) ?? (top + bottom) / 2;
        const lowerY = yByString.get(inlay.lowerString) ?? (top + bottom) / 2;
        return (
          <circle
            className="fret-inlay"
            cx={markerX(inlay.fret)}
            cy={(upperY + lowerY) / 2}
            r="10"
            key={`${inlay.fret}-${inlay.upperString}-${inlay.lowerString}`}
          />
        );
      })}
      {getFretBoundaryValues(fretPage).map((fret) => (
        <g key={fret}>
          <line
            className={fret === 0 ? 'nut-line' : 'fret-line'}
            x1={boundaryX(fret)}
            x2={boundaryX(fret)}
            y1={top}
            y2={bottom}
          />
          <text className="fret-label" x={boundaryX(fret)} y={222}>{fret}</text>
        </g>
      ))}
      {showCapoBar ? (
        <g className="capo-bar" aria-label={`Capo on fret ${capo}`}>
          <rect
            className="capo-bar-beam"
            x={markerX(capo) - 5}
            y={top - 6}
            width={10}
            height={bottom - top + 12}
            rx={4}
          />
          <text className="capo-bar-label" x={markerX(capo)} y={top - 12}>
            {`CAPO ${capo}`}
          </text>
        </g>
      ) : null}
      {stringRows.map((row, index) => (
        <g key={row.string}>
          <text className="string-label" x={24} y={stringYs[index] + 5}>{row.label}</text>
          <line
            className="string-line"
            x1={left}
            x2={right}
            y1={stringYs[index]}
            y2={stringYs[index]}
            strokeWidth={4 - index * 0.35}
          />
        </g>
      ))}
      {scaleMarkers.map((marker) => {
        const y = yByString.get(marker.string) ?? stringYs[0];
        const x = markerX(marker.fret);
        return (
          <g
            className={`${marker.isRoot ? 'scale-marker root' : 'scale-marker'}${onNoteClick ? ' playable-neck-note' : ''}`}
            data-playable-neck-note={onNoteClick ? 'true' : undefined}
            key={`${marker.string}-${marker.fret}-${marker.note}`}
            onClick={onNoteClick ? () => onNoteClick({ string: marker.string, fret: marker.fret - capo }) : undefined}
          >
            <circle cx={x} cy={y} r="13" />
            <text x={x} y={y + 5}>{marker.note}</text>
          </g>
        );
      })}
    </>
  );
});

export function GuitarNeckModule({
  activeNotes,
  capo = 0,
  isLeftHanded = false,
  onionSkinNotes = [],
  orientation,
  pitchShiftSemitones = capo,
  tuning,
  tuningMidi,
  onNoteClick,
  scaleRoot,
  scaleType,
  onNeckOrientationChange,
  onScaleRootChange,
  onScaleTypeChange,
  showScaleSelector = true,
  showTechniqueHints = true,
}: GuitarNeckModuleProps) {
  const width = 1040;
  const height = 228;
  const fretSpan = 12;
  const left = 70;
  const right = 990;
  const top = 36;
  const bottom = 204;
  const resolvedTuningMidi = useMemo(() => resolveTuningOpenMidi(tuning, tuningMidi), [tuning, tuningMidi]);
  // Scale markers sit on real frets, so only the transposition changes what they sound like.
  const transpose = pitchShiftSemitones - capo;
  const soundingTuningMidi = useMemo(
    () => resolvedTuningMidi.map((midi) => midi + transpose),
    [resolvedTuningMidi, transpose],
  );
  // Tab frets count from the capo.
  const getNeckFret = (note: GuitarNotePosition) => (note.fret < 0 ? note.fret : note.fret + capo);
  const activeNeckPositions = activeNotes.map((note) => ({ fret: getNeckFret(note) }));
  const stringRows = getNeckStringRows(tuning);
  const stringYs = stringRows.map((_, index) => top + (index * (bottom - top)) / 5);
  const yByString = new Map(stringRows.map((row, index) => [row.string, stringYs[index]]));
  const isNutOnRight = orientation === 'player' ? !isLeftHanded : isLeftHanded;
  const noteClickRef = useRef(onNoteClick);
  noteClickRef.current = onNoteClick;
  const handleNoteClick = useCallback((note: GuitarNotePosition) => {
    noteClickRef.current?.(note);
  }, []);
  const stableNoteClick = onNoteClick ? handleNoteClick : undefined;
  const activeStepKey = getActiveStepKey(activeNotes);
  const [fretPageState, setFretPageState] = useState<NeckFretPage>(() => (
    getAutoFretPage(activeNeckPositions, 'low')
  ));
  const manualStepKeyRef = useRef<string | null>(null);
  if (manualStepKeyRef.current !== null && manualStepKeyRef.current !== activeStepKey) {
    manualStepKeyRef.current = null;
  }
  let fretPage = fretPageState;
  if (manualStepKeyRef.current === null) {
    const nextPage = getAutoFretPage(activeNeckPositions, fretPageState);
    if (nextPage !== fretPageState) {
      fretPage = nextPage;
      setFretPageState(nextPage);
    }
  }
  const fretWindow = getNeckFretWindow(fretPage);
  const scaleLabel = SCALE_OPTIONS.find((option) => option.id === scaleType)?.label ?? 'Off';
  const visibleActiveNotes = activeNotes.filter((note) => isFretInWindow(getNeckFret(note), fretPage));

  function positionX(position: number) {
    const clamped = Math.max(0, Math.min(position, fretSpan));
    const x = left + (clamped / fretSpan) * (right - left);
    return isNutOnRight ? right - (x - left) : x;
  }

  function markerX(fret: number) {
    if (fret < 0) return isNutOnRight ? right + 16 : left - 16;
    return positionX(getFretPositionInWindow(fret, fretPage) ?? 0);
  }

  const handedLabel = isLeftHanded ? 'left-handed ' : '';
  const capoLabel = capo > 0 ? `, capo fret ${capo}` : '';

  return (
    <section className="neck-section" aria-label="Guitar neck display" data-module-id="guitar-neck">
      <div className="section-heading">
        <div className="section-title"><Guitar size={18} /><h2>Guitar Neck</h2></div>
        {showTechniqueHints ? <TechniqueHints activeNotes={activeNotes} /> : null}
        <div className="scale-controls" aria-label="Guitar neck controls">
          {onNeckOrientationChange ? (
            <SegmentedControl
              compact
              label="Neck"
              value={orientation}
              options={[{ value: 'player', label: 'Player' }, { value: 'audience', label: 'Audience' }]}
              onChange={(value) => onNeckOrientationChange(value as NeckOrientation)}
            />
          ) : null}
          <SegmentedControl
            compact
            label="Frets"
            value={fretPage}
            options={[{ value: 'low', label: '0–12' }, { value: 'high', label: '13–24' }]}
            onChange={(value) => {
              manualStepKeyRef.current = activeStepKey;
              setFretPageState(value as NeckFretPage);
            }}
          />
          {showScaleSelector ? (
            <ScaleSelectorModule
              scaleRoot={scaleRoot}
              scaleType={scaleType}
              onScaleRootChange={onScaleRootChange}
              onScaleTypeChange={onScaleTypeChange}
            />
          ) : null}
        </div>
      </div>
      <div>
        <svg
          className="guitar-neck"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${handedLabel}${orientation} view guitar neck, frets ${fretWindow.label}${capoLabel}${scaleType === 'off' ? '' : ` showing ${scaleRoot} ${scaleLabel}`}`}
        >
          <StaticNeckLayer
            capo={capo}
            fretPage={fretPage}
            isLeftHanded={isLeftHanded}
            onNoteClick={stableNoteClick}
            orientation={orientation}
            scaleRoot={scaleRoot}
            scaleType={scaleType}
            tuning={tuning}
            soundingTuningMidi={soundingTuningMidi}
          />
          {onionSkinNotes.flatMap(({ depth, notes }) => notes.filter(
            (note) => isFretInWindow(getNeckFret(note), fretPage),
          ).map((note) => {
            const y = yByString.get(note.string) ?? stringYs[0];
            const x = markerX(getNeckFret(note));
            return (
              <g
                className={`neck-onion-note neck-onion-depth-${depth}${stableNoteClick ? ' playable-neck-note' : ''}`}
                data-playable-neck-note={stableNoteClick ? 'true' : undefined}
                key={`${depth}-${note.id}`}
                onClick={stableNoteClick ? () => stableNoteClick(note) : undefined}
              >
                <circle cx={x} cy={y} r="15" />
                <text x={x} y={y + 5}>{getTechniqueMarker(note, resolvedTuningMidi, pitchShiftSemitones)}</text>
              </g>
            );
          }))}
          {visibleActiveNotes.map((note) => {
            const y = yByString.get(note.string) ?? stringYs[0];
            const x = markerX(getNeckFret(note));
            return (
              <g
                className={`note-marker${stableNoteClick ? ' playable-neck-note' : ''}`}
                data-playable-neck-note={stableNoteClick ? 'true' : undefined}
                key={note.id}
                onClick={stableNoteClick ? () => stableNoteClick(note) : undefined}
              >
                <circle cx={x} cy={y} r="15" />
                <text x={x} y={y + 5}>{getTechniqueMarker(note, resolvedTuningMidi, pitchShiftSemitones)}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
