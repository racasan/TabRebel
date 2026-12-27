import {
  getSyntheticPluckAudibleFrameCount,
  getSyntheticPluckDelayCapacity,
  getSyntheticPluckTuning,
  MAX_SYNTHETIC_PLUCK_VOICES,
  NOTE_GLIDE_POLICY,
  PALM_MUTE_POLICY,
  selectSyntheticPluckVoiceSlot,
  SYNTHETIC_PLUCK_ENVELOPE_POLICY,
  TRILL_POLICY,
  VIBRATO_POLICY,
} from './syntheticPluckVoicePolicy';

export interface SyntheticPluckPitchPoint {
  ratio: number;
  seconds: number;
}

export interface SyntheticPluckVoiceMessage {
  durationSeconds: number;
  frequency: number;
  gain: number;
  isHarmonic?: boolean;
  isLegato?: boolean;
  isPalmMuted?: boolean;
  /** Strikes the string again at every jump of the pitch curve. */
  isTrill?: boolean;
  isVibrato?: boolean;
  isWideVibrato?: boolean;
  /** Pitch relative to the note, moving in straight lines between points. */
  pitchCurve?: SyntheticPluckPitchPoint[];
  startFrequency?: number;
  startOffsetSeconds: number;
  targetFrequency?: number;
}

interface SyntheticPluckProcessorMessage {
  type: 'play' | 'stop';
  voices?: SyntheticPluckVoiceMessage[];
}

interface SyntheticPluckVoice {
  active: boolean;
  allpassCoefficient: number;
  allpassOutput: number;
  audibleFrameCount: number;
  baseFrequency: number;
  decayFactor: number;
  decayGain: number;
  delayIndex: number;
  delayLine: Float32Array;
  delayLength: number;
  durationFrames: number;
  gain: number;
  hasPitchMod: boolean;
  inDecay: boolean;
  inRelease: boolean;
  isTrill: boolean;
  isVibrato: boolean;
  pitchCurve: SyntheticPluckPitchPoint[] | null;
  pitchCurveIndex: number;
  prevSample: number;
  releaseFrames: number;
  releaseGain: number;
  releaseStartGain: number;
  slideFrames: number;
  startFrame: number;
  startFrequency: number;
  /** When the string was last struck. */
  strikeFrame: number;
  targetFrequency: number;
  bendFrames: number;
  vibratoDepthRatio: number;
  vibratoStartFrame: number;
  voiceFrame: number;
  writeIndex: number;
}

declare const currentFrame: number;
declare const sampleRate: number;
declare function registerProcessor(
  name: string,
  processorCtor: typeof AudioWorkletProcessor,
): void;

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>,
  ): boolean;
}

const ATTACK_SECONDS = SYNTHETIC_PLUCK_ENVELOPE_POLICY.attackSeconds;
const DECAY_SECONDS = SYNTHETIC_PLUCK_ENVELOPE_POLICY.decaySeconds;
const RELEASE_SECONDS = SYNTHETIC_PLUCK_ENVELOPE_POLICY.releaseSeconds;
const SILENCE_DECIBELS = -100;
const PLUCK_DECAY = 0.992;
const HARMONIC_DECAY = 0.996;
const OUTPUT_GAIN = 0.8;

function decibelsToGain(decibels: number): number {
  return 10 ** (decibels / 20);
}

function getHeldEnvelopeGainAtFrame(frame: number, attackFrames: number, decayEndFrames: number): number {
  if (frame < attackFrames) {
    return attackFrames > 0 ? frame / attackFrames : 1;
  }
  if (frame >= decayEndFrames) return 0;
  const decayProgress = (frame - attackFrames) / Math.max(1, decayEndFrames - attackFrames);
  return decibelsToGain(SILENCE_DECIBELS * decayProgress);
}

function fillExcitation(
  delayLine: Float32Array,
  periodSamples: number,
  fillSamples: number,
  isLegato: boolean,
  isHarmonic: boolean,
  isPalmMuted: boolean,
): void {
  const safePeriod = Math.max(2, Math.min(delayLine.length, periodSamples));
  const safeFill = Math.max(safePeriod, Math.min(delayLine.length, fillSamples));

  let smooth = 0;
  for (let index = 0; index < safePeriod; index += 1) {
    let sample = Math.random() * 2 - 1;
    if (isPalmMuted) {
      smooth += (sample - smooth) * (1 - PALM_MUTE_POLICY.attackSmoothing);
      sample = smooth * PALM_MUTE_POLICY.attackGain;
    } else if (isLegato) {
      smooth = smooth * 0.65 + sample * 0.35;
      sample = smooth * 0.72;
    } else if (isHarmonic) {
      const phase = (2 * Math.PI * index) / safePeriod;
      sample = sample * 0.25 + Math.sin(phase) * 0.75;
    }
    delayLine[index] = sample;
  }

  for (let index = safePeriod; index < safeFill; index += 1) {
    delayLine[index] = delayLine[index % safePeriod];
  }
}

/** Adds the soft strike of a finger to the last period of a string that may still be ringing. */
function strikeString(delayLine: Float32Array, writeIndex: number, periodSamples: number): void {
  let smooth = 0;
  for (let age = periodSamples; age >= 1; age -= 1) {
    const index = (writeIndex - age + delayLine.length) % delayLine.length;
    smooth += (Math.random() * 2 - 1 - smooth) * (1 - TRILL_POLICY.strikeSmoothing);
    delayLine[index] = delayLine[index] * TRILL_POLICY.ringShare + smooth * TRILL_POLICY.strikeGain;
  }
}

class SyntheticPluckProcessor extends AudioWorkletProcessor {
  private readonly attackFrames: number;
  private readonly decayEndFrames: number;
  private readonly decayStepFactor: number;
  private readonly releaseFrames: number;
  private readonly releaseStepFactor: number;
  private readonly slideFramesDefault: number;
  private readonly bendFramesDefault: number;
  private readonly vibratoStartFrameDefault: number;
  private voices: SyntheticPluckVoice[];

  constructor() {
    super();
    this.attackFrames = Math.max(1, ATTACK_SECONDS * sampleRate);
    const decayFrames = Math.max(1, DECAY_SECONDS * sampleRate);
    this.decayEndFrames = this.attackFrames + decayFrames;
    this.decayStepFactor = decibelsToGain(SILENCE_DECIBELS / decayFrames);
    this.releaseFrames = Math.max(1, Math.round(RELEASE_SECONDS * sampleRate));
    this.releaseStepFactor = decibelsToGain(SILENCE_DECIBELS / this.releaseFrames);
    this.slideFramesDefault = Math.max(1, Math.round(NOTE_GLIDE_POLICY.slideSeconds * sampleRate));
    this.bendFramesDefault = Math.max(1, Math.round(NOTE_GLIDE_POLICY.bendSeconds * sampleRate));
    this.vibratoStartFrameDefault = Math.max(1, Math.round(VIBRATO_POLICY.delaySeconds * sampleRate));

    const delayCapacity = getSyntheticPluckDelayCapacity(sampleRate);
    this.voices = Array.from({ length: MAX_SYNTHETIC_PLUCK_VOICES }, () => ({
      active: false,
      allpassCoefficient: 0,
      allpassOutput: 0,
      audibleFrameCount: 0,
      baseFrequency: 440,
      bendFrames: this.bendFramesDefault,
      decayFactor: PLUCK_DECAY,
      decayGain: 1,
      delayIndex: 0,
      delayLine: new Float32Array(delayCapacity),
      delayLength: 2,
      durationFrames: 1,
      gain: 0,
      hasPitchMod: false,
      inDecay: false,
      inRelease: false,
      isTrill: false,
      isVibrato: false,
      pitchCurve: null,
      pitchCurveIndex: 0,
      prevSample: 0,
      releaseFrames: this.releaseFrames,
      releaseGain: 0,
      releaseStartGain: 0,
      slideFrames: this.slideFramesDefault,
      startFrame: 0,
      startFrequency: 440,
      strikeFrame: 0,
      targetFrequency: 440,
      vibratoDepthRatio: VIBRATO_POLICY.depthRatio,
      vibratoStartFrame: this.vibratoStartFrameDefault,
      voiceFrame: 0,
      writeIndex: 0,
    }));

    this.port.onmessage = (event: MessageEvent<SyntheticPluckProcessorMessage>) => {
      if (event.data.type === 'stop') {
        for (let index = 0; index < this.voices.length; index += 1) {
          this.voices[index].active = false;
        }
        return;
      }
      const startFrame = currentFrame;
      const incomingVoices = event.data.voices ?? [];
      for (let i = 0; i < incomingVoices.length; i += 1) {
        const incomingVoice = incomingVoices[i];
        const voiceSlotIndex = selectSyntheticPluckVoiceSlot(this.voices);
        if (voiceSlotIndex < 0) return;
        const voice = this.voices[voiceSlotIndex];
        const baseFreq = Math.max(20, incomingVoice.frequency);
        const startFreq = incomingVoice.startFrequency && incomingVoice.startFrequency > 20
          ? incomingVoice.startFrequency
          : baseFreq;
        const targetFreq = incomingVoice.targetFrequency && incomingVoice.targetFrequency > 20
          ? incomingVoice.targetFrequency
          : baseFreq;
        const isVibrato = Boolean(incomingVoice.isVibrato);
        const isLegato = Boolean(incomingVoice.isLegato);
        const isHarmonic = Boolean(incomingVoice.isHarmonic);
        const isPalmMuted = Boolean(incomingVoice.isPalmMuted);
        const pitchCurve = incomingVoice.pitchCurve?.length ? incomingVoice.pitchCurve : null;
        const hasPitchMod =
          pitchCurve !== null ||
          Math.abs(startFreq - baseFreq) > 0.1 ||
          Math.abs(targetFreq - baseFreq) > 0.1 ||
          isVibrato;

        const tuning = getSyntheticPluckTuning(startFreq * (pitchCurve?.[0].ratio ?? 1), sampleRate);
        const initDelay = Math.min(voice.delayLine.length - 2, tuning.delayLength);
        const minFreq = Math.min(baseFreq, startFreq, targetFreq)
          * Math.min(1, ...(pitchCurve ?? []).map((point) => point.ratio));
        const maxNeededDelay = hasPitchMod
          ? Math.min(
            voice.delayLine.length - 2,
            Math.max(initDelay, Math.ceil(sampleRate / minFreq) + 4),
          )
          : initDelay;

        fillExcitation(voice.delayLine, initDelay, maxNeededDelay, isLegato, isHarmonic, isPalmMuted);

        const durationFrames = Math.max(1, Math.round(incomingVoice.durationSeconds * sampleRate));
        voice.active = true;
        voice.isTrill = Boolean(incomingVoice.isTrill);
        voice.strikeFrame = 0;
        voice.audibleFrameCount = voice.isTrill
          ? durationFrames + this.releaseFrames
          : getSyntheticPluckAudibleFrameCount(incomingVoice.durationSeconds, sampleRate);
        voice.baseFrequency = baseFreq;
        voice.startFrequency = startFreq;
        voice.targetFrequency = targetFreq;
        voice.hasPitchMod = hasPitchMod;
        voice.isVibrato = isVibrato;
        voice.pitchCurve = pitchCurve;
        voice.pitchCurveIndex = 0;
        voice.decayFactor = isPalmMuted
          ? PALM_MUTE_POLICY.loopDecay
          : isHarmonic ? HARMONIC_DECAY : PLUCK_DECAY;
        voice.decayGain = 1;
        voice.delayIndex = 0;
        voice.delayLength = initDelay;
        voice.writeIndex = maxNeededDelay % voice.delayLine.length;
        voice.prevSample = 0;
        voice.allpassCoefficient = tuning.allpassCoefficient;
        voice.allpassOutput = 0;
        voice.durationFrames = durationFrames;
        voice.gain = incomingVoice.gain;
        voice.inDecay = false;
        voice.inRelease = false;
        voice.releaseFrames = this.releaseFrames;
        voice.releaseStartGain = getHeldEnvelopeGainAtFrame(
          durationFrames,
          this.attackFrames,
          this.decayEndFrames,
        );
        voice.releaseGain = voice.releaseStartGain;
        voice.slideFrames = Math.min(
          this.slideFramesDefault,
          Math.max(1, Math.round(durationFrames * NOTE_GLIDE_POLICY.maxSlideShare)),
        );
        voice.bendFrames = Math.min(
          this.bendFramesDefault,
          Math.max(1, Math.round(durationFrames * NOTE_GLIDE_POLICY.maxBendShare)),
        );
        voice.vibratoDepthRatio = incomingVoice.isWideVibrato
          ? VIBRATO_POLICY.wideDepthRatio
          : VIBRATO_POLICY.depthRatio;
        voice.vibratoStartFrame = this.vibratoStartFrameDefault;
        voice.startFrame = startFrame + Math.round(incomingVoice.startOffsetSeconds * sampleRate);
        voice.voiceFrame = 0;
      }
    };
  }

  process(
    _inputs: Float32Array[][],
    outputs: Float32Array[][],
  ): boolean {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const primaryChannel = output[0];
    const frameCount = primaryChannel.length;
    primaryChannel.fill(0);

    const blockStartFrame = currentFrame;
    const blockEndFrame = blockStartFrame + frameCount;
    const attackFrames = this.attackFrames;
    const decayEndFrames = this.decayEndFrames;
    const decayStepFactor = this.decayStepFactor;
    const releaseStepFactor = this.releaseStepFactor;

    for (let voiceIndex = 0; voiceIndex < this.voices.length; voiceIndex += 1) {
      const voice = this.voices[voiceIndex];
      if (!voice.active || voice.startFrame >= blockEndFrame) continue;

      const startOffset = voice.startFrame > blockStartFrame
        ? voice.startFrame - blockStartFrame
        : 0;
      const delayLine = voice.delayLine;
      const delayCapacity = delayLine.length;
      const delayLength = voice.delayLength;
      const allpassCoefficient = voice.allpassCoefficient;
      const durationFrames = voice.durationFrames;
      const releaseFrames = voice.releaseFrames;
      const audibleFrameCount = voice.audibleFrameCount;
      const voiceGain = voice.gain * OUTPUT_GAIN;
      const decayFactor = voice.decayFactor;
      const hasPitchMod = voice.hasPitchMod;
      const baseFrequency = voice.baseFrequency;
      const startFrequency = voice.startFrequency;
      const targetFrequency = voice.targetFrequency;
      const slideFrames = voice.slideFrames;
      const bendFrames = voice.bendFrames;
      const isVibrato = voice.isVibrato;
      const vibratoDepthRatio = voice.vibratoDepthRatio;
      const vibratoStartFrame = voice.vibratoStartFrame;
      const pitchCurve = voice.pitchCurve;
      const isTrill = voice.isTrill;

      let delayIndex = voice.delayIndex;
      let writeIndex = voice.writeIndex;
      let prevSample = voice.prevSample;
      let allpassOutput = voice.allpassOutput;
      let voiceFrame = voice.voiceFrame;
      let inDecay = voice.inDecay;
      let decayGain = voice.decayGain;
      let inRelease = voice.inRelease;
      let releaseGain = voice.releaseGain;
      let pitchCurveIndex = voice.pitchCurveIndex;
      let strikeFrame = voice.strikeFrame;

      for (let frame = startOffset; frame < frameCount; frame += 1) {
        if (voiceFrame >= audibleFrameCount) {
          voice.active = false;
          break;
        }

        let envelope = 0;
        if (voiceFrame <= durationFrames) {
          if (voiceFrame < attackFrames) {
            envelope = voiceFrame / attackFrames;
          } else if (voiceFrame - strikeFrame < decayEndFrames) {
            if (!inDecay) {
              inDecay = true;
              decayGain = getHeldEnvelopeGainAtFrame(voiceFrame, attackFrames, decayEndFrames);
            } else {
              decayGain *= decayStepFactor;
            }
            envelope = decayGain;
          }
        } else {
          const releaseFrame = voiceFrame - durationFrames;
          if (releaseFrame < releaseFrames) {
            if (!inRelease) {
              inRelease = true;
              const releaseStartGain = strikeFrame > 0 ? decayGain : voice.releaseStartGain;
              releaseGain = releaseStartGain * decibelsToGain(SILENCE_DECIBELS * (releaseFrame / releaseFrames));
            } else {
              releaseGain *= releaseStepFactor;
            }
            envelope = releaseGain;
          }
        }

        if (!hasPitchMod) {
          const current = delayLine[delayIndex];
          const nextIndex = delayIndex + 1 === delayLength ? 0 : delayIndex + 1;
          const next = delayLine[nextIndex];
          primaryChannel[frame] += current * envelope * voiceGain;
          const filtered = ((current + next) * 0.5) * decayFactor;
          allpassOutput = allpassCoefficient * (filtered - allpassOutput) + prevSample;
          prevSample = filtered;
          delayLine[delayIndex] = allpassOutput;
          delayIndex = nextIndex;
        } else {
          let instantFrequency = baseFrequency;
          let isStruck = false;
          if (startFrequency !== baseFrequency) {
            const slideT = Math.min(1, voiceFrame / slideFrames);
            instantFrequency = startFrequency + (baseFrequency - startFrequency) * slideT;
          } else if (targetFrequency !== baseFrequency) {
            const bendT = Math.min(1, voiceFrame / bendFrames);
            const smoothBend = bendT * (2 - bendT);
            instantFrequency = baseFrequency + (targetFrequency - baseFrequency) * smoothBend;
          }
          if (pitchCurve) {
            const seconds = voiceFrame / sampleRate;
            while (pitchCurveIndex + 1 < pitchCurve.length && pitchCurve[pitchCurveIndex + 1].seconds <= seconds) {
              pitchCurveIndex += 1;
              const jumped = pitchCurve[pitchCurveIndex];
              const before = pitchCurve[pitchCurveIndex - 1];
              isStruck ||= isTrill && jumped.seconds === before.seconds && jumped.ratio !== before.ratio;
            }
            const from = pitchCurve[pitchCurveIndex];
            const to = pitchCurve[pitchCurveIndex + 1];
            instantFrequency *= to && seconds > from.seconds
              ? from.ratio + ((to.ratio - from.ratio) * (seconds - from.seconds)) / (to.seconds - from.seconds)
              : from.ratio;
          }
          if (isVibrato && voiceFrame > vibratoStartFrame) {
            const vibSeconds = (voiceFrame - vibratoStartFrame) / sampleRate;
            const vibRamp = Math.min(1, vibSeconds / VIBRATO_POLICY.fadeInSeconds);
            instantFrequency *= 1
              + Math.sin(2 * Math.PI * VIBRATO_POLICY.rateHz * vibSeconds) * vibratoDepthRatio * vibRamp;
          }

          // Averaging with the previous sample adds half a sample to the loop.
          const fractionalDelay = Math.min(
            delayCapacity - 2,
            Math.max(2, sampleRate / Math.max(20, instantFrequency) - 0.5),
          );
          if (isStruck && voiceFrame < durationFrames) {
            strikeString(delayLine, writeIndex, Math.ceil(fractionalDelay) + 1);
            strikeFrame = voiceFrame;
            decayGain = 1;
          }
          let readPosition = writeIndex - fractionalDelay;
          if (readPosition < 0) readPosition += delayCapacity;
          const readIndex0 = Math.floor(readPosition);
          const readIndex1 = readIndex0 + 1 >= delayCapacity ? 0 : readIndex0 + 1;
          const frac = readPosition - readIndex0;
          const current = delayLine[readIndex0] * (1 - frac) + delayLine[readIndex1] * frac;

          primaryChannel[frame] += current * envelope * voiceGain;
          delayLine[writeIndex] = ((current + prevSample) * 0.5) * decayFactor;
          prevSample = current;
          writeIndex = writeIndex + 1 >= delayCapacity ? 0 : writeIndex + 1;
        }

        voiceFrame += 1;
      }

      voice.delayIndex = delayIndex;
      voice.writeIndex = writeIndex;
      voice.prevSample = prevSample;
      voice.allpassOutput = allpassOutput;
      voice.voiceFrame = voiceFrame;
      voice.inDecay = inDecay;
      voice.decayGain = decayGain;
      voice.inRelease = inRelease;
      voice.releaseGain = releaseGain;
      voice.pitchCurveIndex = pitchCurveIndex;
      voice.strikeFrame = strikeFrame;
    }

    for (let frame = 0; frame < frameCount; frame += 1) {
      const sample = primaryChannel[frame];
      if (sample > 1) primaryChannel[frame] = 1;
      else if (sample < -1) primaryChannel[frame] = -1;
    }

    for (let channelIndex = 1; channelIndex < output.length; channelIndex += 1) {
      output[channelIndex].set(primaryChannel);
    }

    return true;
  }
}

registerProcessor('tabrebel-synthetic-pluck', SyntheticPluckProcessor);

export {};
