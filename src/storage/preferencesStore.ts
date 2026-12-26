import { DEFAULT_GUITAR_TONE, type GuitarTone } from '../audio/guitarTone';
import {
  DEFAULT_SPEED_RAMP_SETTINGS,
  normalizeSpeedRampSettings,
} from '../practice/speedRamp';
import type { NeckOrientation, ViewMode } from '../types/tab';

const STORAGE_KEY = 'tabrebel.preferences.v1';

export type VisualMode = 'light' | 'dark';
export type TabStringStyle = 'traditional' | 'solid';

export interface AppPreferences {
  countInBars: number;
  defaultTabView: ViewMode;
  guitarTone: GuitarTone;
  guitarVolume: number;
  isAutoScrollEnabled: boolean;
  isCountInEnabled: boolean;
  isLeftHanded: boolean;
  isMetronomeEnabled: boolean;
  isPracticeOnionSkinEnabled: boolean;
  isSoundEnabled: boolean;
  isTinyLoopsOnionSkinEnabled: boolean;
  metronomeVolume: number;
  neckOrientation: NeckOrientation;
  onionSkinDepth: number;
  speedRampIncreasePercent: number;
  speedRampLoopsPerIncrease: number;
  speedRampMaximumPercent: number;
  tabStringStyle: TabStringStyle;
  visualMode: VisualMode;
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  countInBars: 1,
  defaultTabView: 'normal',
  guitarTone: DEFAULT_GUITAR_TONE,
  guitarVolume: 70,
  isAutoScrollEnabled: true,
  isCountInEnabled: false,
  isLeftHanded: false,
  isMetronomeEnabled: false,
  isPracticeOnionSkinEnabled: false,
  isSoundEnabled: true,
  isTinyLoopsOnionSkinEnabled: false,
  metronomeVolume: 70,
  neckOrientation: 'player',
  onionSkinDepth: 2,
  speedRampIncreasePercent: DEFAULT_SPEED_RAMP_SETTINGS.increasePercent,
  speedRampLoopsPerIncrease: DEFAULT_SPEED_RAMP_SETTINGS.loopsPerIncrease,
  speedRampMaximumPercent: DEFAULT_SPEED_RAMP_SETTINGS.maximumPercent,
  tabStringStyle: 'traditional',
  visualMode: 'light',
};

export function loadAppPreferences(): AppPreferences {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_APP_PREFERENCES };
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return { ...DEFAULT_APP_PREFERENCES };

  try {
    const value = JSON.parse(raw) as Partial<AppPreferences> | null;
    if (!value || typeof value !== 'object') return { ...DEFAULT_APP_PREFERENCES };

    return normalizeAppPreferences(value);
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function saveAppPreferences(preferences: AppPreferences): void {
  if (typeof localStorage === 'undefined') return;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeAppPreferences(preferences)));
  } catch {
    // Preferences are non-critical; storage failures must not interrupt practice.
  }
}

export function resetAppPreferences(): AppPreferences {
  const defaults = { ...DEFAULT_APP_PREFERENCES };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors during reset.
    }
  }
  return defaults;
}

export function normalizeAppPreferences(value: Partial<AppPreferences>): AppPreferences {
  const speedRampSettings = normalizeSpeedRampSettings({
    increasePercent: value.speedRampIncreasePercent,
    loopsPerIncrease: value.speedRampLoopsPerIncrease,
    maximumPercent: value.speedRampMaximumPercent,
  });
  return {
    countInBars: normalizeInteger(value.countInBars, 1, 4, DEFAULT_APP_PREFERENCES.countInBars),
    defaultTabView: value.defaultTabView === 'tabrebel' ? 'tabrebel' : 'normal',
    guitarTone: value.guitarTone === 'freepats-clean' ? 'freepats-clean' : DEFAULT_APP_PREFERENCES.guitarTone,
    guitarVolume: normalizeVolume(value.guitarVolume, DEFAULT_APP_PREFERENCES.guitarVolume),
    isAutoScrollEnabled: normalizeBoolean(
      value.isAutoScrollEnabled,
      DEFAULT_APP_PREFERENCES.isAutoScrollEnabled,
    ),
    isCountInEnabled: normalizeBoolean(
      value.isCountInEnabled,
      DEFAULT_APP_PREFERENCES.isCountInEnabled,
    ),
    isLeftHanded: normalizeBoolean(
      value.isLeftHanded,
      DEFAULT_APP_PREFERENCES.isLeftHanded,
    ),
    isMetronomeEnabled: normalizeBoolean(
      value.isMetronomeEnabled,
      DEFAULT_APP_PREFERENCES.isMetronomeEnabled,
    ),
    isPracticeOnionSkinEnabled: normalizeBoolean(
      value.isPracticeOnionSkinEnabled,
      DEFAULT_APP_PREFERENCES.isPracticeOnionSkinEnabled,
    ),
    isSoundEnabled: normalizeBoolean(value.isSoundEnabled, DEFAULT_APP_PREFERENCES.isSoundEnabled),
    isTinyLoopsOnionSkinEnabled: normalizeBoolean(
      value.isTinyLoopsOnionSkinEnabled,
      DEFAULT_APP_PREFERENCES.isTinyLoopsOnionSkinEnabled,
    ),
    metronomeVolume: normalizeVolume(
      value.metronomeVolume,
      DEFAULT_APP_PREFERENCES.metronomeVolume,
    ),
    neckOrientation: value.neckOrientation === 'audience' ? 'audience' : 'player',
    onionSkinDepth: normalizeInteger(
      value.onionSkinDepth,
      1,
      4,
      DEFAULT_APP_PREFERENCES.onionSkinDepth,
    ),
    speedRampIncreasePercent: speedRampSettings.increasePercent,
    speedRampLoopsPerIncrease: speedRampSettings.loopsPerIncrease,
    speedRampMaximumPercent: speedRampSettings.maximumPercent,
    tabStringStyle: value.tabStringStyle === 'solid' ? 'solid' : 'traditional',
    visualMode: value.visualMode === 'dark' ? 'dark' : 'light',
  };
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeVolume(value: unknown, fallback: number): number {
  return normalizeInteger(value, 0, 100, fallback);
}

function normalizeInteger(value: unknown, minimum: number, maximum: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.round(value)));
}
