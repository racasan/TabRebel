import { useState, type KeyboardEvent } from 'react';
import { Repeat } from 'lucide-react';
import type { SpeedRampSettings } from '../practice/speedRamp';

const SETTING_LIMITS: Record<keyof SpeedRampSettings, { min: number; max: number }> = {
  loopsPerIncrease: { min: 1, max: 20 },
  increasePercent: { min: 1, max: 25 },
  maximumPercent: { min: 25, max: 200 },
};

interface SpeedRampModuleProps {
  completedLoops: number;
  isEnabled: boolean;
  isMaximumReached: boolean;
  nextPercent: number | null;
  onSettingsChange: (settings: SpeedRampSettings) => void;
  onToggle: () => void;
  settings: SpeedRampSettings;
}

export function SpeedRampModule({
  completedLoops,
  isEnabled,
  isMaximumReached,
  nextPercent,
  onSettingsChange,
  onToggle,
  settings,
}: SpeedRampModuleProps) {
  const [drafts, setDrafts] = useState<Partial<Record<keyof SpeedRampSettings, string>>>({});

  function getDisplayValue(key: keyof SpeedRampSettings): string {
    return drafts[key] ?? String(settings[key]);
  }

  function handleChange(key: keyof SpeedRampSettings, rawValue: string) {
    setDrafts((current) => ({ ...current, [key]: rawValue }));
    const trimmed = rawValue.trim();
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    const limits = SETTING_LIMITS[key];
    if (Number.isFinite(parsed) && parsed >= limits.min && parsed <= limits.max) {
      onSettingsChange({
        ...settings,
        [key]: Math.round(parsed),
      });
    }
  }

  function handleBlur(key: keyof SpeedRampSettings) {
    const rawValue = drafts[key];
    setDrafts((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    if (rawValue === undefined || rawValue.trim() === '') return;
    const parsed = Number(rawValue.trim());
    if (Number.isFinite(parsed)) {
      onSettingsChange({
        ...settings,
        [key]: parsed,
      });
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }
  }

  return (
    <section className="tiny-loop-card speed-ramp-card" aria-labelledby="speed-ramp-heading">
      <div className="section-heading">
        <div className="section-title">
          <Repeat size={18} />
          <h3 id="speed-ramp-heading">Speed Ramp</h3>
        </div>
        <button
          aria-pressed={isEnabled}
          className={isEnabled ? 'setting-toggle-button active' : 'setting-toggle-button'}
          onClick={onToggle}
          type="button"
        >
          {isEnabled ? 'On' : 'Off'}
        </button>
      </div>

      <div className="speed-ramp-inputs">
        <label>
          <span>Loops per increase</span>
          <input
            aria-label="Loops per increase"
            max="20"
            min="1"
            onBlur={() => handleBlur('loopsPerIncrease')}
            onChange={(event) => handleChange('loopsPerIncrease', event.target.value)}
            onKeyDown={handleKeyDown}
            type="number"
            value={getDisplayValue('loopsPerIncrease')}
          />
        </label>
        <label>
          <span>Increase</span>
          <span className="speed-ramp-number">
            <input
              aria-label="Speed increase percentage points"
              max="25"
              min="1"
              onBlur={() => handleBlur('increasePercent')}
              onChange={(event) => handleChange('increasePercent', event.target.value)}
              onKeyDown={handleKeyDown}
              type="number"
              value={getDisplayValue('increasePercent')}
            />
            <span>pp</span>
          </span>
        </label>
        <label>
          <span>Maximum speed</span>
          <span className="speed-ramp-number">
            <input
              aria-label="Maximum speed percentage"
              max="200"
              min="25"
              onBlur={() => handleBlur('maximumPercent')}
              onChange={(event) => handleChange('maximumPercent', event.target.value)}
              onKeyDown={handleKeyDown}
              type="number"
              value={getDisplayValue('maximumPercent')}
            />
            <span>%</span>
          </span>
        </label>
      </div>

      <div className="speed-ramp-progress" aria-live="polite">
        {!isEnabled ? (
          <span>Enable to increase speed after completed loops.</span>
        ) : isMaximumReached ? (
          <strong>Maximum reached</strong>
        ) : (
          <>
            <strong>{completedLoops} of {settings.loopsPerIncrease} loops</strong>
            <span>Next: {nextPercent}%</span>
          </>
        )}
      </div>
    </section>
  );
}
