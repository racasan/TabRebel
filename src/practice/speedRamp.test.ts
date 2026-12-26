import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPEED_RAMP_SETTINGS,
  getNextSpeedRampLevel,
  getTempoForPercent,
  getTempoPercent,
  normalizeSpeedRampSettings,
} from './speedRamp';

describe('speed ramp settings', () => {
  it('uses defaults for missing or invalid values', () => {
    expect(normalizeSpeedRampSettings({})).toEqual(DEFAULT_SPEED_RAMP_SETTINGS);
    expect(normalizeSpeedRampSettings({
      loopsPerIncrease: Number.NaN,
      increasePercent: Number.POSITIVE_INFINITY,
      maximumPercent: -1,
    })).toEqual({
      loopsPerIncrease: 3,
      increasePercent: 5,
      maximumPercent: 25,
    });
  });

  it('rounds and clamps every setting to its supported range', () => {
    expect(normalizeSpeedRampSettings({
      loopsPerIncrease: 22.7,
      increasePercent: 0.6,
      maximumPercent: 250,
    })).toEqual({
      loopsPerIncrease: 20,
      increasePercent: 1,
      maximumPercent: 200,
    });
  });
});

describe('speed ramp tempo calculations', () => {
  it('converts between percentage points and imported tempo', () => {
    expect(getTempoPercent(72, 120)).toBe(60);
    expect(getTempoForPercent(65, 120)).toBe(78);
  });

  it('clamps calculated tempos to the supported audio range', () => {
    expect(getTempoForPercent(25, 40)).toBe(30);
    expect(getTempoForPercent(200, 200)).toBe(260);
  });

  it('progresses by percentage points and stops at the maximum', () => {
    const settings = {
      loopsPerIncrease: 3,
      increasePercent: 5,
      maximumPercent: 70,
    };

    expect(getNextSpeedRampLevel(60, 120, settings)).toEqual({
      percent: 65,
      tempo: 78,
    });
    expect(getNextSpeedRampLevel(65, 120, settings)).toEqual({
      percent: 70,
      tempo: 84,
    });
    expect(getNextSpeedRampLevel(70, 120, settings)).toBeNull();
  });

  it('never lowers tempo when the configured maximum is below the current speed', () => {
    expect(getNextSpeedRampLevel(110, 120, {
      loopsPerIncrease: 3,
      increasePercent: 5,
      maximumPercent: 100,
    })).toBeNull();
  });
});
