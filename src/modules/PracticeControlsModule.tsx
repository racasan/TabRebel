import { Repeat, Settings, Timer, Volume2, VolumeX } from 'lucide-react';

export interface PracticeControlsModuleProps {
  isSoundEnabled: boolean;
  isMetronomeEnabled: boolean;
  isOnionSkinEnabled: boolean;
  onToggleSound: () => void;
  onToggleMetronome: () => void;
  onToggleOnionSkin: () => void;
}

export function PracticeControlsModule({
  isSoundEnabled,
  isMetronomeEnabled,
  isOnionSkinEnabled,
  onToggleSound,
  onToggleMetronome,
  onToggleOnionSkin,
}: PracticeControlsModuleProps) {
  return (
    <section className="panel practice-controls-panel" data-module-id="practice-controls">
      <div className="panel-title"><Settings size={18} /><h2>Practice Controls</h2></div>
      <div className="quick-control-grid">
        <button className={isSoundEnabled ? 'quick-toggle active' : 'quick-toggle'} type="button" onClick={onToggleSound}>
          {isSoundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          Sound {isSoundEnabled ? 'On' : 'Off'}
        </button>
        <button className={isMetronomeEnabled ? 'quick-toggle active' : 'quick-toggle'} type="button" onClick={onToggleMetronome}>
          <Timer size={16} />
          Metronome {isMetronomeEnabled ? 'On' : 'Off'}
        </button>
        <button className={isOnionSkinEnabled ? 'quick-toggle active' : 'quick-toggle'} type="button" onClick={onToggleOnionSkin}>
          <Repeat size={16} />
          Onion Skin {isOnionSkinEnabled ? 'On' : 'Off'}
        </button>
      </div>
    </section>
  );
}
