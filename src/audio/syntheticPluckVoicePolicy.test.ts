import { describe, expect, it } from 'vitest';
import {
  getSyntheticPluckAudibleFrameCount,
  getSyntheticPluckDelayCapacity,
  MAX_SYNTHETIC_PLUCK_VOICES,
  selectSyntheticPluckVoiceSlot,
  SYNTHETIC_PLUCK_ENVELOPE_POLICY,
} from './syntheticPluckVoicePolicy';

describe('Synthetic Pluck voice policy', () => {
  it('allows three complete six-string chords', () => {
    expect(MAX_SYNTHETIC_PLUCK_VOICES).toBe(18);
  });

  it('preallocates enough delay samples for low guitar tunings', () => {
    expect(getSyntheticPluckDelayCapacity(48_000)).toBe(2_400);
    expect(getSyntheticPluckDelayCapacity(96_000)).toBe(4_800);
  });

  it('keeps short notes through their release tail', () => {
    expect(getSyntheticPluckAudibleFrameCount(0.5, 48_000)).toBe(36_000);
  });

  it('retires long notes when their zero-sustain decay becomes inaudible', () => {
    expect(getSyntheticPluckAudibleFrameCount(8, 48_000)).toBe(
      Math.round(
        (
          SYNTHETIC_PLUCK_ENVELOPE_POLICY.attackSeconds +
          SYNTHETIC_PLUCK_ENVELOPE_POLICY.decaySeconds
        ) * 48_000,
      ),
    );
  });

  it('uses an inactive slot before replacing an active voice', () => {
    expect(selectSyntheticPluckVoiceSlot([
      { active: true, voiceFrame: 40 },
      { active: false, voiceFrame: 100 },
      { active: true, voiceFrame: 80 },
    ])).toBe(1);
  });

  it('replaces the oldest voice when every slot is active', () => {
    expect(selectSyntheticPluckVoiceSlot([
      { active: true, voiceFrame: 40 },
      { active: true, voiceFrame: 120 },
      { active: true, voiceFrame: 80 },
    ])).toBe(1);
  });
});
