import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_PREFERENCES,
  loadAppPreferences,
  resetAppPreferences,
  saveAppPreferences,
} from './preferencesStore';

const STORAGE_KEY = 'tabrebel.preferences.v1';

describe('preferences store', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('uses stable defaults when no saved preferences exist', () => {
    expect(loadAppPreferences()).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it('round-trips persisted preferences', () => {
    const preferences = {
      ...DEFAULT_APP_PREFERENCES,
      countInBars: 3,
      defaultTabView: 'tabrebel' as const,
      guitarTone: 'synthetic-pluck' as const,
      guitarVolume: 45,
      isAutoScrollEnabled: false,
      isCountInEnabled: true,
      isLeftHanded: true,
      isMetronomeEnabled: true,
      isPracticeOnionSkinEnabled: true,
      isSoundEnabled: false,
      isTinyLoopsOnionSkinEnabled: true,
      metronomeVolume: 35,
      neckOrientation: 'audience' as const,
      onionSkinDepth: 4,
      speedRampIncreasePercent: 8,
      speedRampLoopsPerIncrease: 6,
      speedRampMaximumPercent: 140,
      tabStringStyle: 'solid' as const,
      visualMode: 'dark' as const,
    };

    saveAppPreferences(preferences);
    expect(loadAppPreferences()).toEqual(preferences);

    expect(resetAppPreferences()).toEqual(DEFAULT_APP_PREFERENCES);
    expect(loadAppPreferences()).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it('repairs malformed and out-of-range saved values independently', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      defaultTabView: 'sideways',
      guitarVolume: 140,
      isAutoScrollEnabled: 'no',
      isMetronomeEnabled: true,
      metronomeVolume: -12,
      neckOrientation: 'up',
      onionSkinDepth: 9,
      speedRampIncreasePercent: 50,
      speedRampLoopsPerIncrease: 0,
      speedRampMaximumPercent: 10,
      visualMode: 'neon',
    }));

    expect(loadAppPreferences()).toEqual({
      ...DEFAULT_APP_PREFERENCES,
      guitarVolume: 100,
      isMetronomeEnabled: true,
      metronomeVolume: 0,
      onionSkinDepth: 4,
      speedRampIncreasePercent: 25,
      speedRampLoopsPerIncrease: 1,
      speedRampMaximumPercent: 25,
    });
  });

  it('recovers from invalid JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{bad json');
    expect(loadAppPreferences()).toEqual(DEFAULT_APP_PREFERENCES);
  });
});
