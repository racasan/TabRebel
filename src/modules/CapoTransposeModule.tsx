import { Minus, Music2, Plus, RotateCcw } from 'lucide-react';
import { clampCapo, clampTranspose } from '../audio/guitarTuning';

export interface CapoTransposeModuleProps {
  capo: number;
  transpose: number;
  onCapoChange: (capo: number) => void;
  onTransposeChange: (transpose: number) => void;
}

export function CapoTransposeModule({
  capo,
  transpose,
  onCapoChange,
  onTransposeChange,
}: CapoTransposeModuleProps) {
  const safeCapo = clampCapo(capo);
  const safeTranspose = clampTranspose(transpose);
  const isModified = safeCapo !== 0 || safeTranspose !== 0;

  return (
    <section className="panel capo-transpose-panel" data-module-id="capo-transpose">
      <div className="panel-title-row">
        <div className="panel-title">
          <Music2 size={18} />
          <h2>Capo &amp; Transpose</h2>
        </div>
        {isModified ? (
          <button
            aria-label="Reset capo and transpose"
            className="icon-button"
            title="Reset capo and transpose"
            type="button"
            onClick={() => {
              onCapoChange(0);
              onTransposeChange(0);
            }}
          >
            <RotateCcw size={15} />
          </button>
        ) : null}
      </div>

      <div className="pitch-shift-controls">
        <div className="pitch-shift-row">
          <span className="pitch-shift-label">Capo</span>
          <div className="pitch-shift-stepper">
            <button
              aria-label="Decrease capo fret"
              disabled={safeCapo <= 0}
              type="button"
              onClick={() => onCapoChange(clampCapo(safeCapo - 1))}
            >
              <Minus size={14} />
            </button>
            <strong className="pitch-shift-value">
              {safeCapo === 0 ? 'Off' : `Fret ${safeCapo}`}
            </strong>
            <button
              aria-label="Increase capo fret"
              disabled={safeCapo >= 12}
              type="button"
              onClick={() => onCapoChange(clampCapo(safeCapo + 1))}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="pitch-shift-row">
          <span className="pitch-shift-label">Transpose</span>
          <div className="pitch-shift-stepper">
            <button
              aria-label="Transpose down one semitone"
              disabled={safeTranspose <= -6}
              type="button"
              onClick={() => onTransposeChange(clampTranspose(safeTranspose - 1))}
            >
              <Minus size={14} />
            </button>
            <strong className="pitch-shift-value">
              {safeTranspose === 0
                ? '0 st'
                : `${safeTranspose > 0 ? `+${safeTranspose}` : safeTranspose} st`}
            </strong>
            <button
              aria-label="Transpose up one semitone"
              disabled={safeTranspose >= 6}
              type="button"
              onClick={() => onTransposeChange(clampTranspose(safeTranspose + 1))}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
