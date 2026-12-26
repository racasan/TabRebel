import { Repeat } from 'lucide-react';
import type { GeneratedExerciseMode } from '../practice/generatedPractice';

export const SCALE_BAR_OPTIONS = [1, 2, 3, 4] as const;
export const SCALE_METHOD_OPTIONS: Array<{ value: GeneratedExerciseMode; label: string }> = [
  { value: 'scale-run', label: 'Run' },
  { value: 'interval-thirds', label: 'Thirds' },
  { value: 'four-note-sequence', label: 'Sequence' },
];

interface ScaleBarsModuleProps {
  disabled: boolean;
  selectedBars: number;
  onBarsChange: (bars: number) => void;
}

export function ScaleBarsModule({ disabled, selectedBars, onBarsChange }: ScaleBarsModuleProps) {
  return (
    <section className="panel scales-bars-panel" data-module-id="scale-details">
      <div className="panel-title"><Repeat size={18} /><h2>Bars</h2></div>
      <div className="bars-grid" aria-label="Generated scale bars">
        {SCALE_BAR_OPTIONS.map((barCount) => (
          <button className={selectedBars === barCount ? 'selected' : ''} key={barCount} type="button" onClick={() => onBarsChange(barCount)} aria-pressed={selectedBars === barCount} disabled={disabled}>
            {barCount}
          </button>
        ))}
      </div>
    </section>
  );
}

interface ScaleMethodModuleProps {
  selectedMode: GeneratedExerciseMode;
  onModeChange: (mode: GeneratedExerciseMode) => void;
}

export function ScaleMethodModule({ selectedMode, onModeChange }: ScaleMethodModuleProps) {
  return (
    <section className="panel scales-method-panel" data-module-id="scale-details">
      <div className="panel-title"><Repeat size={18} /><h2>Method</h2></div>
      <div className="method-grid" aria-label="Generated scale method">
        {SCALE_METHOD_OPTIONS.map((option) => (
          <button className={selectedMode === option.value ? 'selected' : ''} key={option.value} type="button" onClick={() => onModeChange(option.value)} aria-pressed={selectedMode === option.value}>
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}
