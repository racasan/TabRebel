export const SYNTHETIC_PLUCK_ENVELOPE_POLICY = {
  attackSeconds: 0.002,
  decaySeconds: 4,
  releaseSeconds: 0.25,
  sustainLevel: 0,
} as const;

/** How a note without a pitch curve moves: slides at an even rate, bends slowing as they arrive. */
export const NOTE_GLIDE_POLICY = {
  bendSeconds: 0.18,
  maxBendShare: 0.6,
  maxSlideShare: 0.45,
  slideSeconds: 0.11,
} as const;

export const VIBRATO_POLICY = {
  delaySeconds: 0.08,
  depthRatio: 2 ** (0.25 / 12) - 1,
  wideDepthRatio: 2 ** (0.6 / 12) - 1,
  fadeInSeconds: 0.12,
  rateHz: 5.5,
} as const;

/** The hand resting on the strings stops them early and takes the brightness off the attack. */
export const PALM_MUTE_POLICY = {
  attackGain: 2.2,
  attackSmoothing: 0.8,
  loopDecay: 0.94,
  seconds: 0.12,
} as const;

/** Trill notes after the first are struck as softly as a hammer-on, on top of what still rings. */
export const TRILL_POLICY = {
  ringShare: 0.5,
  strikeGain: 0.72,
  strikeSmoothing: 0.65,
} as const;

// A guitar can sound six strings at once. Three complete overlapping chords
// retain a natural tail while bounding the per-sample work on slower devices.
export const MAX_SYNTHETIC_PLUCK_VOICES = 18;

const MIN_SUPPORTED_FREQUENCY_HZ = 20;
const MIN_ALLPASS_DELAY_SAMPLES = 0.1;

export interface SyntheticPluckTuning {
  allpassCoefficient: number;
  delayLength: number;
}

/**
 * Splits one pitch period into whole delay-line samples and an all-pass fraction. Averaging
 * a sample with the one after it already shortens the loop by half a sample.
 */
export function getSyntheticPluckTuning(frequency: number, sampleRate: number): SyntheticPluckTuning {
  const loopSamples = sampleRate / frequency + 0.5;
  const delayLength = Math.max(2, Math.floor(loopSamples - MIN_ALLPASS_DELAY_SAMPLES));
  const allpassDelay = Math.max(MIN_ALLPASS_DELAY_SAMPLES, loopSamples - delayLength);
  const angularFrequency = (2 * Math.PI * frequency) / sampleRate;
  return {
    allpassCoefficient:
      Math.sin((angularFrequency * (1 - allpassDelay)) / 2)
      / Math.sin((angularFrequency * (1 + allpassDelay)) / 2),
    delayLength,
  };
}

export interface SyntheticPluckVoiceSlotState {
  active: boolean;
  voiceFrame: number;
}

export function getSyntheticPluckDelayCapacity(sampleRate: number): number {
  const safeSampleRate = Math.max(1, Math.round(sampleRate));
  return Math.max(2, Math.ceil(safeSampleRate / MIN_SUPPORTED_FREQUENCY_HZ));
}

export function getSyntheticPluckAudibleFrameCount(
  durationSeconds: number,
  sampleRate: number,
): number {
  const safeSampleRate = Math.max(1, Math.round(sampleRate));
  const safeDurationSeconds = Math.max(0, Number.isFinite(durationSeconds) ? durationSeconds : 0);
  const durationFrames = Math.max(1, Math.round(safeDurationSeconds * safeSampleRate));
  const releaseFrames = Math.max(
    1,
    Math.round(SYNTHETIC_PLUCK_ENVELOPE_POLICY.releaseSeconds * safeSampleRate),
  );
  const decayCompletionFrames = Math.max(
    1,
    Math.round(
      (
        SYNTHETIC_PLUCK_ENVELOPE_POLICY.attackSeconds +
        SYNTHETIC_PLUCK_ENVELOPE_POLICY.decaySeconds
      ) * safeSampleRate,
    ),
  );

  return Math.min(durationFrames + releaseFrames, decayCompletionFrames);
}

export function selectSyntheticPluckVoiceSlot(
  voices: readonly SyntheticPluckVoiceSlotState[],
): number {
  const inactiveIndex = voices.findIndex((voice) => !voice.active);
  if (inactiveIndex >= 0) return inactiveIndex;
  if (voices.length === 0) return -1;

  let oldestIndex = 0;
  for (let index = 1; index < voices.length; index += 1) {
    if (voices[index].voiceFrame > voices[oldestIndex].voiceFrame) {
      oldestIndex = index;
    }
  }
  return oldestIndex;
}
