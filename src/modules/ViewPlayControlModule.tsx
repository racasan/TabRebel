import {
  ChevronLeft,
  ChevronRight,
  ListRestart,
  Pause,
  Play,
  Repeat,
  Square,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useMetronomeClock } from '../audio/metronome';
import type { PlaybackEngineState } from '../playback/playbackEngine';

export interface MetronomeClockSettings {
  audible: boolean;
  beatUnit?: number;
  beatsPerMeasure: number;
  resetKey: number;
  running: boolean;
  tempo: number;
  volume?: number;
}

export interface ViewPlayControlModuleProps {
  displayControl?: ReactNode;
  isMetronomeEnabled: boolean;
  metronomeClock: MetronomeClockSettings;
  isPlaybackActive?: boolean;
  isSoundEnabled: boolean;
  playback: PlaybackEngineState;
  positionDisplay?: 'inline' | 'toolbar';
  showPosition?: boolean;
  showSlider?: boolean;
  showStepNavigation?: boolean;
  onPlay?: () => void;
  onRestart?: () => void;
  onToggleMetronome: () => void;
  onToggleSound: () => void;
}

export function ViewPlayControlModule({
  displayControl,
  isMetronomeEnabled,
  metronomeClock,
  isPlaybackActive,
  isSoundEnabled,
  playback,
  positionDisplay = 'inline',
  showPosition = true,
  showSlider = true,
  showStepNavigation = true,
  onPlay,
  onRestart,
  onToggleMetronome,
  onToggleSound,
}: ViewPlayControlModuleProps) {
  const playbackPosition = formatPlaybackPosition(
    playback.currentStepIndex,
    playback.steps.length,
  );

  return (
    <div
      className={[
        'player-toolbar',
        positionDisplay === 'toolbar' ? 'position-in-toolbar' : '',
        displayControl ? 'has-display-control' : '',
      ].filter(Boolean).join(' ')}
      data-module-id="view-play-control"
    >
      {positionDisplay === 'toolbar' ? (
        <div className="playback-progress">
          <output className="playback-position">{playbackPosition}</output>
          <PlaybackSlider
            currentIndex={playback.currentStepIndex}
            onSeek={playback.seek}
            stepCount={playback.steps.length}
          />
        </div>
      ) : null}
      {displayControl ? (
        <div className="toolbar-display-control">{displayControl}</div>
      ) : null}
      <MetronomeControl
        clock={metronomeClock}
        enabled={isMetronomeEnabled}
        onToggle={onToggleMetronome}
      />
      <PlaybackControls
        stepCount={playback.steps.length}
        currentIndex={playback.currentStepIndex}
        isPlaying={isPlaybackActive ?? playback.isPlaying}
        isLoopEnabled={playback.isLoopEnabled}
        onPause={playback.pause}
        onPlay={onPlay ?? playback.play}
        onRestart={onRestart ?? playback.restart}
        onSeek={playback.seek}
        isSoundEnabled={isSoundEnabled}
        onToggleSound={onToggleSound}
        onStepBackward={playback.stepBackward}
        onStepForward={playback.stepForward}
        onStop={playback.stop}
        onToggleLoop={playback.toggleLoop}
        showPosition={positionDisplay === 'inline' && showPosition}
        showSlider={positionDisplay === 'inline' && showSlider}
        showStepNavigation={showStepNavigation}
      />
    </div>
  );
}

interface MetronomeControlProps {
  clock: MetronomeClockSettings;
  enabled: boolean;
  onToggle: () => void;
}

function MetronomeControl({ clock, enabled, onToggle }: MetronomeControlProps) {
  const { beatNumber, beatsPerMeasure } = useMetronomeClock(clock);

  return (
    <section className="metronome-panel">
      <div className="metronome-title"><Timer size={18} /><span>Metronome</span></div>
      <button
        aria-keyshortcuts="M"
        className={enabled ? 'metronome-toggle active' : 'metronome-toggle'}
        title="Toggle metronome"
        type="button"
        onClick={onToggle}
      >
        {enabled ? 'On' : 'Off'}
      </button>
      <div
        className="beat-indicator"
        aria-label={`Beat ${beatNumber} of ${beatsPerMeasure}`}
        style={{ gridTemplateColumns: `repeat(${Math.min(8, beatsPerMeasure)}, 28px)` }}
      >
        {Array.from({ length: beatsPerMeasure }, (_, index) => index + 1).map((beat) => (
          <span className={['beat-dot', beat === beatNumber && enabled ? 'active' : '', beat === 1 ? 'strong' : 'weak'].filter(Boolean).join(' ')} key={beat}>
            {beat}
          </span>
        ))}
      </div>
    </section>
  );
}

interface PlaybackControlsProps {
  stepCount: number;
  currentIndex: number;
  isPlaying: boolean;
  isLoopEnabled: boolean;
  onPause: () => void;
  onPlay: () => void;
  onRestart: () => void;
  onSeek: (index: number) => void;
  isSoundEnabled: boolean;
  onToggleSound: () => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  showPosition?: boolean;
  showSlider?: boolean;
  showStepNavigation?: boolean;
}

export function PlaybackControls({
  stepCount, currentIndex, isPlaying, isLoopEnabled, onPause, onPlay, onRestart, onSeek,
  isSoundEnabled, onToggleSound, onStepBackward, onStepForward, onStop, onToggleLoop,
  showPosition = true,
  showSlider = true,
  showStepNavigation = true,
}: PlaybackControlsProps) {
  const lastIndex = Math.max(0, stepCount - 1);

  return (
    <div className="step-controls" aria-label="Playback controls">
      <button aria-keyshortcuts="R" type="button" onClick={onRestart} disabled={stepCount === 0} title="Restart playback"><ListRestart size={16} /></button>
      <button aria-keyshortcuts="Space" type="button" onClick={isPlaying ? onPause : onPlay} disabled={stepCount === 0} title={isPlaying ? 'Pause' : 'Play'}>
        {isPlaying ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button type="button" onClick={onStop} disabled={stepCount === 0} title="Stop"><Square size={14} /></button>
      <button type="button" onClick={onToggleSound} title={isSoundEnabled ? 'Sound on' : 'Sound off'}>
        {isSoundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
      <button type="button" className={isLoopEnabled ? 'transport-active' : ''} onClick={onToggleLoop} title={isLoopEnabled ? 'Loop on' : 'Loop off'}><Repeat size={16} /></button>
      {showStepNavigation ? (
        <button aria-keyshortcuts="ArrowLeft" type="button" onClick={onStepBackward} disabled={currentIndex === 0} title="Previous note"><ChevronLeft size={16} /></button>
      ) : null}
      {showPosition ? <span>{formatPlaybackPosition(currentIndex, stepCount)}</span> : null}
      {showStepNavigation ? (
        <button aria-keyshortcuts="ArrowRight" type="button" onClick={onStepForward} disabled={currentIndex >= lastIndex} title="Next note"><ChevronRight size={16} /></button>
      ) : null}
      {showSlider ? (
        <PlaybackSlider currentIndex={currentIndex} onSeek={onSeek} stepCount={stepCount} />
      ) : null}
    </div>
  );
}

function PlaybackSlider({
  currentIndex,
  onSeek,
  stepCount,
}: {
  currentIndex: number;
  onSeek: (index: number) => void;
  stepCount: number;
}) {
  return (
    <input
      aria-label="Playback position"
      className="playback-slider"
      type="range"
      min="0"
      max={Math.max(0, stepCount - 1)}
      value={currentIndex}
      disabled={stepCount === 0}
      onChange={(event) => onSeek(Number(event.currentTarget.value))}
    />
  );
}

function formatPlaybackPosition(currentIndex: number, stepCount: number): string {
  return stepCount === 0 ? '0 / 0' : `${currentIndex + 1} / ${stepCount}`;
}

interface SegmentedControlProps {
  compact?: boolean;
  label: string;
  value: string;
  options: Array<{
    accessibleLabel?: string;
    label: string;
    title?: string;
    value: string;
  }>;
  onChange: (value: string) => void;
}

export function SegmentedControl({ compact = false, label, value, options, onChange }: SegmentedControlProps) {
  return (
    <fieldset className={compact ? 'segmented-control compact' : 'segmented-control'}>
      <legend className={compact ? 'visually-hidden' : undefined}>{label}</legend>
      <div>
        {options.map((option) => (
          <button
            aria-label={option.accessibleLabel}
            key={option.value}
            type="button"
            className={value === option.value ? 'selected' : ''}
            title={option.title}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
