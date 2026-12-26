import { RotateCcw, Settings } from 'lucide-react';
import type { SoundFontLoadStatus } from '../audio/freePatsPlayer';
import {
  GUITAR_TONE_OPTIONS,
  type GuitarTone,
} from '../audio/guitarTone';
import type { AppPreferences, TabStringStyle } from '../storage/preferencesStore';
import type { NeckOrientation, ViewMode } from '../types/tab';
import { SegmentedControl } from './ViewPlayControlModule';

export type { TabStringStyle };
type VisualMode = AppPreferences['visualMode'];

export interface SettingsPageProps {
  defaultTabView: ViewMode;
  guitarTone: GuitarTone;
  soundFontStatus: SoundFontLoadStatus;
  isSoundEnabled: boolean;
  isMetronomeEnabled: boolean;
  isLeftHanded?: boolean;
  neckOrientation: NeckOrientation;
  visualMode: VisualMode;
  tabStringStyle: TabStringStyle;
  guitarVolume: number;
  metronomeVolume: number;
  isOnionSkinEnabled: boolean;
  onionSkinDepth: number;
  isCountInEnabled: boolean;
  isAutoScrollEnabled: boolean;
  countInBars: number;
  onToggleSound: () => void;
  onToggleMetronome: () => void;
  onToggleOnionSkin: () => void;
  onToggleCountIn: () => void;
  onToggleAutoScroll: () => void;
  onToggleLeftHanded?: () => void;
  onDefaultTabViewChange: (viewMode: ViewMode) => void;
  onNeckOrientationChange: (orientation: NeckOrientation) => void;
  onVisualModeChange: (mode: VisualMode) => void;
  onTabStringStyleChange: (style: TabStringStyle) => void;
  onGuitarToneChange: (tone: GuitarTone) => void;
  onGuitarVolumeChange: (volume: number) => void;
  onMetronomeVolumeChange: (volume: number) => void;
  onOnionSkinDepthChange: (depth: number) => void;
  onCountInBarsChange: (bars: number) => void;
  onResetSettings?: () => void;
}

export function SettingsPage({
  defaultTabView,
  guitarTone,
  soundFontStatus,
  isSoundEnabled,
  isMetronomeEnabled,
  isLeftHanded = false,
  neckOrientation,
  visualMode,
  tabStringStyle,
  guitarVolume,
  metronomeVolume,
  isOnionSkinEnabled,
  onionSkinDepth,
  isCountInEnabled,
  isAutoScrollEnabled,
  countInBars,
  onToggleSound,
  onToggleMetronome,
  onToggleOnionSkin,
  onToggleCountIn,
  onToggleAutoScroll,
  onToggleLeftHanded,
  onDefaultTabViewChange,
  onNeckOrientationChange,
  onVisualModeChange,
  onTabStringStyleChange,
  onGuitarToneChange,
  onGuitarVolumeChange,
  onMetronomeVolumeChange,
  onOnionSkinDepthChange,
  onCountInBarsChange,
  onResetSettings,
}: SettingsPageProps) {
  return (
    <section className="page-panel settings-page">
      <div className="page-title">
        <div>
          <p className="eyebrow">Application preferences</p>
          <h2>App Settings</h2>
        </div>
        <Settings size={22} />
      </div>
      <div className="settings-grid">
        <SettingsToggle
          checked={isSoundEnabled}
          description="Play note tones during playback."
          label="Sound"
          onChange={onToggleSound}
        />
        <SettingsToggle
          checked={isMetronomeEnabled}
          description="Keep a steady beat clock during playback."
          label="Metronome"
          onChange={onToggleMetronome}
        />
        <SettingsToggle
          checked={isOnionSkinEnabled}
          description="Show faint previews of upcoming playback steps in Practice."
          label="Practice onion skin"
          onChange={onToggleOnionSkin}
        />
        <SettingsToggle
          checked={isAutoScrollEnabled}
          description="Keep the active playback note visible in every Tab Display."
          label="Auto-scroll"
          onChange={onToggleAutoScroll}
        />
        <SettingsToggle
          checked={isCountInEnabled}
          description="Click before Tiny Loops playback starts."
          label="Count-in"
          onChange={onToggleCountIn}
        />
        <CountInDepthControl value={countInBars} onChange={onCountInBarsChange} />
        {onToggleLeftHanded ? (
          <SettingsToggle
            checked={isLeftHanded}
            description="Mirror the guitar neck horizontally for left-handed players."
            label="Left-handed neck"
            onChange={onToggleLeftHanded}
          />
        ) : null}
        <section className="setting-row">
          <div>
            <h3>Visual mode</h3>
            <p>Switch the app between light and dark surfaces.</p>
          </div>
          <SegmentedControl
            label="Mode"
            value={visualMode}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            onChange={(value) => onVisualModeChange(value as VisualMode)}
          />
        </section>
        <section className="setting-row">
          <div>
            <h3>Default tab view</h3>
            <p>Choose how newly imported tabs open.</p>
          </div>
          <SegmentedControl
            label="Default tab view"
            value={defaultTabView}
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'tabrebel', label: 'TabRebel' },
            ]}
            onChange={(value) => onDefaultTabViewChange(value as ViewMode)}
          />
        </section>
        <section className="setting-row">
          <div>
            <h3>Tab string style</h3>
            <p>Choose dashed traditional strings or continuous solid lines.</p>
          </div>
          <SegmentedControl
            label="Tab string style"
            value={tabStringStyle}
            options={[
              { value: 'traditional', label: 'Traditional' },
              { value: 'solid', label: 'Solid Lines' },
            ]}
            onChange={(value) => onTabStringStyleChange(value as TabStringStyle)}
          />
        </section>
        <section className="setting-row">
          <div>
            <h3>Guitar tone</h3>
            <p>{getGuitarToneDescription(guitarTone, soundFontStatus)}</p>
          </div>
          <SegmentedControl
            label="Guitar tone"
            value={guitarTone}
            options={GUITAR_TONE_OPTIONS}
            onChange={(value) => onGuitarToneChange(value as GuitarTone)}
          />
        </section>
        <VolumeControl label="Guitar volume" value={guitarVolume} onChange={onGuitarVolumeChange} />
        <VolumeControl label="Metronome volume" value={metronomeVolume} onChange={onMetronomeVolumeChange} />
        <DepthControl value={onionSkinDepth} onChange={onOnionSkinDepthChange} />
        <section className="setting-row">
          <div>
            <h3>Neck orientation</h3>
            <p>Choose the guitar neck direction used in Practice.</p>
          </div>
          <SegmentedControl
            label="Neck"
            value={neckOrientation}
            options={[
              { value: 'player', label: 'Player' },
              { value: 'audience', label: 'Audience' },
            ]}
            onChange={(value) => onNeckOrientationChange(value as NeckOrientation)}
          />
        </section>
        {onResetSettings ? (
          <section className="setting-row">
            <div>
              <h3>Reset settings</h3>
              <p>Restore all preferences to their default values without affecting your saved library.</p>
            </div>
            <button className="secondary-action" type="button" onClick={onResetSettings}>
              <RotateCcw size={15} />
              Reset defaults
            </button>
          </section>
        ) : null}
      </div>
    </section>
  );
}

interface SettingsToggleProps {
  checked: boolean;
  description: string;
  label: string;
  onChange: () => void;
}

function SettingsToggle({ checked, description, label, onChange }: SettingsToggleProps) {
  return (
    <section className="setting-row">
      <div>
        <h3>{label}</h3>
        <p>{description}</p>
      </div>
      <button className={checked ? 'setting-toggle-button active' : 'setting-toggle-button'} type="button" onClick={onChange}>
        {checked ? 'On' : 'Off'}
      </button>
    </section>
  );
}

interface VolumeControlProps {
  label: string;
  value: number;
  onChange: (volume: number) => void;
}

function VolumeControl({ label, value, onChange }: VolumeControlProps) {
  return (
    <section className="setting-row volume-setting">
      <div>
        <h3>{label}</h3>
        <p>{value}%</p>
      </div>
      <input
        aria-label={label}
        max="100"
        min="0"
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        step="5"
        type="range"
        value={value}
      />
    </section>
  );
}

function DepthControl({ value, onChange }: { value: number; onChange: (depth: number) => void }) {
  return (
    <section className="setting-row">
      <div>
        <h3>Notes ahead</h3>
        <p>{value} upcoming playback {value === 1 ? 'step' : 'steps'}</p>
      </div>
      <SegmentedControl
        label="Notes ahead"
        value={String(value)}
        options={[1, 2, 3, 4].map((depth) => ({ value: String(depth), label: String(depth) }))}
        onChange={(depth) => onChange(Number(depth))}
      />
    </section>
  );
}

function CountInDepthControl({ value, onChange }: { value: number; onChange: (bars: number) => void }) {
  return (
    <section className="setting-row volume-setting">
      <div>
        <h3>Count-in bars</h3>
        <p>{formatBarCount(value)}</p>
      </div>
      <input
        aria-label="Count-in bars"
        max="4"
        min="1"
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        step="1"
        type="range"
        value={value}
      />
    </section>
  );
}

function formatBarCount(count: number): string {
  return `${count} ${count === 1 ? 'bar' : 'bars'}`;
}

function getGuitarToneDescription(tone: GuitarTone, status: SoundFontLoadStatus): string {
  if (tone === 'synthetic-pluck') {
    return 'Use the compact modeled plucked-string sound.';
  }
  if (status === 'error') {
    return 'Clean guitar is unavailable. TabRebel is using Synthetic Pluck.';
  }
  if (status === 'loading' || status === 'idle') {
    return 'Loading the CC0 FreePats clean electric guitar.';
  }
  return 'Use the CC0 FreePats clean electric guitar.';
}
