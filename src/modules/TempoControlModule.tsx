import { Gauge } from 'lucide-react';

export interface TempoControlModuleProps {
  currentTempo: number;
  originalTempo: number;
  onTempoChange: (tempo: number) => void;
}

export function TempoControlModule({ currentTempo, originalTempo, onTempoChange }: TempoControlModuleProps) {
  const multiplier = Math.round((currentTempo / originalTempo) * 100);

  return (
    <section className="panel tempo-panel" data-module-id="tempo-control">
      <div className="panel-title"><Gauge size={18} /><h2>Tempo</h2></div>
      <div className="tempo-readout">
        <strong>{currentTempo} BPM</strong>
        <span>Original {originalTempo} BPM</span>
        <span>{multiplier}% speed</span>
      </div>
      <div className="tempo-grid">
        <button type="button" onClick={() => onTempoChange(Math.max(30, currentTempo - 1))}>-1</button>
        <button type="button" onClick={() => onTempoChange(Math.min(260, currentTempo + 1))}>+1</button>
        <button type="button" onClick={() => onTempoChange(Math.max(30, Math.round(originalTempo / 2)))}>1/2</button>
        <button type="button" onClick={() => onTempoChange(Math.max(30, Math.round(originalTempo / 4)))}>1/4</button>
      </div>
      <button className="secondary-action" type="button" onClick={() => onTempoChange(originalTempo)}>Reset tempo</button>
    </section>
  );
}
