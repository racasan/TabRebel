import type { StringNumber, TabNoteEvent, TabTechnique } from '../types/tab';
import { getTrillCurve } from '../utils/pitchCurves';
import { getOpenStringMidi } from './guitarTuning';
import syntheticPluckWorkletUrl from './syntheticPluck.worklet.ts?worker&url';
import type { SyntheticPluckVoiceMessage } from './syntheticPluck.worklet';
import {
  getSyntheticPluckAudibleFrameCount,
  getSyntheticPluckTuning,
  NOTE_GLIDE_POLICY,
  PALM_MUTE_POLICY,
  SYNTHETIC_PLUCK_ENVELOPE_POLICY,
  VIBRATO_POLICY,
} from './syntheticPluckVoicePolicy';

interface FrequencyInput {
  string: StringNumber;
  fret: number;
}

const MIN_NOTE_DURATION_SECONDS = 0.06;
const MAX_NOTE_DURATION_SECONDS = 8;
const STRING_ATTACK_OFFSET_SECONDS = 0.003;
const PLUCK_DECAY = 0.992;
const HARMONIC_DECAY = 0.996;
const OUTPUT_GAIN = 0.8;
const MAX_NOTE_GAIN = 0.18;
const GHOST_NOTE_GAIN_FACTOR = 0.45;
// ASCII tabs do not say how fast a trill is.
const DEFAULT_TRILL_NOTE_SECONDS = 0.09;
const SILENCE_DECIBELS = -100;

export const SYNTHETIC_PLUCK_ENVELOPE = SYNTHETIC_PLUCK_ENVELOPE_POLICY;

interface PluckedStringInput {
  frequency: number;
  sampleRate: number;
  durationSeconds: number;
  isHarmonic?: boolean;
  isLegato?: boolean;
  isPalmMuted?: boolean;
  noise?: () => number;
}

export function getStringOpenMidi(
  string: StringNumber,
  tuningMidi?: readonly number[],
): number {
  return getOpenStringMidi(string, tuningMidi);
}

export function getNoteFrequency(
  note: FrequencyInput,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): number {
  const midi = getStringOpenMidi(note.string, tuningMidi) + note.fret + pitchShiftSemitones;
  return 440 * 2 ** ((midi - 69) / 12);
}

export function createPluckedStringSamples({
  frequency,
  sampleRate,
  durationSeconds,
  isHarmonic = false,
  isLegato = false,
  isPalmMuted = false,
  noise = Math.random,
}: PluckedStringInput): Float32Array {
  const sampleCount = getSyntheticPluckAudibleFrameCount(durationSeconds, sampleRate);
  const { allpassCoefficient, delayLength } = getSyntheticPluckTuning(frequency, sampleRate);
  const delayLine = new Float32Array(delayLength);
  let smooth = 0;
  for (let index = 0; index < delayLength; index += 1) {
    let sample = noise() * 2 - 1;
    if (isPalmMuted) {
      smooth += (sample - smooth) * (1 - PALM_MUTE_POLICY.attackSmoothing);
      sample = smooth * PALM_MUTE_POLICY.attackGain;
    } else if (isLegato) {
      smooth = smooth * 0.65 + sample * 0.35;
      sample = smooth * 0.72;
    } else if (isHarmonic) {
      const phase = (2 * Math.PI * index) / delayLength;
      sample = sample * 0.25 + Math.sin(phase) * 0.75;
    }
    delayLine[index] = sample;
  }

  const samples = new Float32Array(sampleCount);
  const attackSeconds = SYNTHETIC_PLUCK_ENVELOPE.attackSeconds;
  const decaySeconds = SYNTHETIC_PLUCK_ENVELOPE.decaySeconds;
  const releaseSeconds = SYNTHETIC_PLUCK_ENVELOPE.releaseSeconds;
  const noteDuration = Math.max(attackSeconds, Number.isFinite(durationSeconds) ? durationSeconds : 0);
  const attackFrames = attackSeconds * sampleRate;
  const noteDurationFrames = noteDuration * sampleRate;
  const decayEndFrames = (attackSeconds + decaySeconds) * sampleRate;
  const releaseEndFrames = (noteDuration + releaseSeconds) * sampleRate;
  const decayStepFactor = decibelsToGain(SILENCE_DECIBELS / (decaySeconds * sampleRate));
  const releaseStepFactor = decibelsToGain(SILENCE_DECIBELS / (releaseSeconds * sampleRate));
  const releaseStartGain = getHeldSyntheticPluckEnvelopeGain(noteDuration);
  const decayFactor = isPalmMuted
    ? PALM_MUTE_POLICY.loopDecay
    : isHarmonic ? HARMONIC_DECAY : PLUCK_DECAY;

  let delayIndex = 0;
  let decayGain = 1;
  let inDecay = false;
  let releaseGain = releaseStartGain;
  let inRelease = false;
  let previousFiltered = 0;
  let allpassOutput = 0;

  for (let index = 0; index < sampleCount; index += 1) {
    const current = delayLine[delayIndex];
    const nextIndex = delayIndex + 1 === delayLength ? 0 : delayIndex + 1;
    const next = delayLine[nextIndex];

    let envelope = 0;
    if (index <= noteDurationFrames) {
      if (index < attackFrames) {
        envelope = index / attackFrames;
      } else if (index < decayEndFrames) {
        if (!inDecay) {
          inDecay = true;
          const decayElapsedSeconds = index / sampleRate - attackSeconds;
          decayGain = decibelsToGain(SILENCE_DECIBELS * (decayElapsedSeconds / decaySeconds));
        } else {
          decayGain *= decayStepFactor;
        }
        envelope = decayGain;
      } else {
        envelope = SYNTHETIC_PLUCK_ENVELOPE.sustainLevel;
      }
    } else if (index < releaseEndFrames) {
      if (!inRelease) {
        inRelease = true;
        const releaseElapsedSeconds = index / sampleRate - noteDuration;
        releaseGain = releaseStartGain * decibelsToGain(SILENCE_DECIBELS * (releaseElapsedSeconds / releaseSeconds));
      } else {
        releaseGain *= releaseStepFactor;
      }
      envelope = releaseGain;
    }

    const sample = current * envelope * OUTPUT_GAIN;
    samples[index] = sample > 1 ? 1 : sample < -1 ? -1 : sample;
    const filtered = ((current + next) * 0.5) * decayFactor;
    allpassOutput = allpassCoefficient * (filtered - allpassOutput) + previousFiltered;
    previousFiltered = filtered;
    delayLine[delayIndex] = allpassOutput;
    delayIndex = nextIndex;
  }

  return samples;
}

function getHeldSyntheticPluckEnvelopeGain(elapsedSeconds: number): number {
  if (elapsedSeconds < SYNTHETIC_PLUCK_ENVELOPE.attackSeconds) {
    return elapsedSeconds / SYNTHETIC_PLUCK_ENVELOPE.attackSeconds;
  }

  const decayElapsed = elapsedSeconds - SYNTHETIC_PLUCK_ENVELOPE.attackSeconds;
  if (decayElapsed >= SYNTHETIC_PLUCK_ENVELOPE.decaySeconds) {
    return SYNTHETIC_PLUCK_ENVELOPE.sustainLevel;
  }

  const decayProgress = decayElapsed / SYNTHETIC_PLUCK_ENVELOPE.decaySeconds;
  return decibelsToGain(SILENCE_DECIBELS * decayProgress);
}

function decibelsToGain(decibels: number): number {
  return 10 ** (decibels / 20);
}

function findHarmonic(techniques: TabTechnique[] | undefined): TabTechnique | undefined {
  return techniques?.find((technique) => technique.type.endsWith('-harmonic'));
}

/** A grace note was bent up to this note, so the string is already ringing at its pitch. */
function isBentInto(technique: TabTechnique): boolean {
  return technique.type === 'bend' && technique.fromFret !== undefined;
}

/**
 * Semitones a harmonic sounds above its written fret. Guitar Pro files say how far. ASCII tabs
 * do not: there fret 12 rings an octave above the open string (no shift), fret 7 an octave and
 * a fifth, and fret 5 two octaves.
 */
export function getHarmonicShift(note: Pick<TabNoteEvent, 'fret' | 'techniques'>): number {
  const harmonic = findHarmonic(note.techniques);
  if (!harmonic) return 0;
  if (harmonic.semitones !== undefined) return harmonic.semitones;
  if (note.fret === 5) return 19;
  return note.fret === 7 ? 12 : 0;
}

export function getPlayableAudioNotes(activeNotes: TabNoteEvent[]): TabNoteEvent[] {
  return activeNotes.filter((note) => note.fret >= 0 && !note.techniques?.some((technique) => technique.type === 'mute'));
}

export function getNoteDurationSeconds(note: Pick<TabNoteEvent, 'durationMs'>): number {
  if (!Number.isFinite(note.durationMs)) return MIN_NOTE_DURATION_SECONDS;
  return Math.min(MAX_NOTE_DURATION_SECONDS, Math.max(MIN_NOTE_DURATION_SECONDS, note.durationMs / 1000));
}

function isPalmMuted(note: Pick<TabNoteEvent, 'techniques'>): boolean {
  return Boolean(note.techniques?.some((technique) => technique.type === 'palm-mute'));
}

/** Whether a note sounds without a new pick stroke, as a hammer-on or pull-off does. */
export function isLegatoNote(note: Pick<TabNoteEvent, 'techniques'>): boolean {
  return Boolean(note.techniques?.some((technique) => (
    technique.type === 'hammer-on' ||
    technique.type === 'pull-off' ||
    technique.type === 'tapping' ||
    isBentInto(technique)
  )));
}

/** How long a note is heard, which palm muting cuts short. */
export function getSoundingSeconds(note: Pick<TabNoteEvent, 'durationMs' | 'techniques'>): number {
  const writtenSeconds = getNoteDurationSeconds(note);
  return isPalmMuted(note) ? Math.min(writtenSeconds, PALM_MUTE_POLICY.seconds) : writtenSeconds;
}

export function getNoteStartOffsetSeconds(note: Pick<TabNoteEvent, 'string'>): number {
  return (note.string - 1) * STRING_ATTACK_OFFSET_SECONDS;
}

export function getNoteVolumeGain(volume: number): number {
  const clampedVolume = Math.min(100, Math.max(0, Number.isFinite(volume) ? volume : 0));
  return (clampedVolume / 100) * MAX_NOTE_GAIN;
}

export function buildSyntheticPluckVoiceMessage(
  note: TabNoteEvent,
  volume: number,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): SyntheticPluckVoiceMessage {
  const techniques = note.techniques ?? [];
  const isGhost = techniques.some((technique) => technique.type === 'ghost-note');
  const isHarmonic = findHarmonic(techniques) !== undefined;
  const isWideVibrato = techniques.some((technique) => technique.type === 'wide-vibrato');
  const isVibrato = isWideVibrato || techniques.some((technique) => technique.type === 'vibrato');
  const bendTechnique = techniques.find((technique) => technique.type === 'bend' && !isBentInto(technique));
  const slideTechnique = techniques.find((technique) =>
    technique.type === 'slide-up' || technique.type === 'slide-down',
  );

  const totalPitchShift = pitchShiftSemitones + getHarmonicShift(note);
  const frequency = getNoteFrequency(note, tuningMidi, totalPitchShift);

  const writtenSeconds = getNoteDurationSeconds(note);
  const trill = techniques.find((technique) => technique.type === 'trill');
  const trillFret = trill?.targetFret;
  const notePitchCurve = note.pitchCurve ?? (typeof trillFret === 'number'
    ? getTrillCurve(writtenSeconds, DEFAULT_TRILL_NOTE_SECONDS, trillFret - note.fret)
    : undefined);
  const pitchCurve = notePitchCurve?.map(([position, semitones]) => ({
    ratio: 2 ** (semitones / 12),
    seconds: position * writtenSeconds,
  }));

  let targetFrequency: number | undefined;
  if (bendTechnique && !pitchCurve) {
    const bendSemitones =
      typeof bendTechnique.targetFret === 'number' && bendTechnique.targetFret > note.fret
        ? bendTechnique.targetFret - note.fret
        : 2;
    targetFrequency = frequency * (2 ** (bendSemitones / 12));
  }

  let startFrequency: number | undefined;
  if (slideTechnique) {
    if (typeof slideTechnique.fromFret === 'number' && slideTechnique.fromFret !== note.fret) {
      startFrequency = getNoteFrequency(
        { string: note.string, fret: slideTechnique.fromFret },
        tuningMidi,
        totalPitchShift,
      );
    } else if (typeof slideTechnique.targetFret === 'number' && slideTechnique.targetFret !== note.fret) {
      targetFrequency = getNoteFrequency(
        { string: note.string, fret: slideTechnique.targetFret },
        tuningMidi,
        totalPitchShift,
      );
    } else if (!pitchCurve) {
      const slideOffsetSemitones = slideTechnique.type === 'slide-up' ? -2 : 2;
      startFrequency = frequency * (2 ** (slideOffsetSemitones / 12));
    }
  }

  const gain = getNoteVolumeGain(volume) * (isGhost ? GHOST_NOTE_GAIN_FACTOR : 1);

  return {
    durationSeconds: getSoundingSeconds(note),
    frequency,
    gain,
    ...(isHarmonic ? { isHarmonic: true } : {}),
    ...(isLegatoNote(note) ? { isLegato: true } : {}),
    ...(isPalmMuted(note) ? { isPalmMuted: true } : {}),
    ...(trill ? { isTrill: true } : {}),
    ...(isVibrato ? { isVibrato: true } : {}),
    ...(isWideVibrato ? { isWideVibrato: true } : {}),
    ...(pitchCurve ? { pitchCurve } : {}),
    ...(startFrequency !== undefined ? { startFrequency } : {}),
    startOffsetSeconds: getNoteStartOffsetSeconds(note),
    ...(targetFrequency !== undefined ? { targetFrequency } : {}),
  };
}

/**
 * Semitones a voice sounds above or below its written pitch at a moment after its attack.
 * Follows the same bends, slides, and vibrato as the synthetic pluck worklet.
 */
export function getVoicePitchOffset(voice: SyntheticPluckVoiceMessage, seconds: number): number {
  const { durationSeconds, frequency, isVibrato, isWideVibrato, pitchCurve, startFrequency, targetFrequency } = voice;

  let ratio = 1;
  if (startFrequency !== undefined) {
    const slideSeconds = Math.min(NOTE_GLIDE_POLICY.slideSeconds, durationSeconds * NOTE_GLIDE_POLICY.maxSlideShare);
    const progress = Math.min(1, seconds / slideSeconds);
    ratio = (startFrequency + (frequency - startFrequency) * progress) / frequency;
  } else if (targetFrequency !== undefined) {
    const bendSeconds = Math.min(NOTE_GLIDE_POLICY.bendSeconds, durationSeconds * NOTE_GLIDE_POLICY.maxBendShare);
    const progress = Math.min(1, seconds / bendSeconds);
    ratio = 1 + (targetFrequency / frequency - 1) * progress * (2 - progress);
  }

  if (pitchCurve?.length) {
    const nextIndex = pitchCurve.findIndex((point) => point.seconds > seconds);
    const from = pitchCurve[nextIndex < 0 ? pitchCurve.length - 1 : Math.max(0, nextIndex - 1)];
    const to = nextIndex > 0 ? pitchCurve[nextIndex] : from;
    ratio *= to === from
      ? from.ratio
      : from.ratio + ((to.ratio - from.ratio) * (seconds - from.seconds)) / (to.seconds - from.seconds);
  }

  const vibratoSeconds = seconds - VIBRATO_POLICY.delaySeconds;
  if (isVibrato && vibratoSeconds > 0) {
    const fadeIn = Math.min(1, vibratoSeconds / VIBRATO_POLICY.fadeInSeconds);
    const depthRatio = isWideVibrato ? VIBRATO_POLICY.wideDepthRatio : VIBRATO_POLICY.depthRatio;
    ratio *= 1 + Math.sin(2 * Math.PI * VIBRATO_POLICY.rateHz * vibratoSeconds) * depthRatio * fadeIn;
  }

  return 12 * Math.log2(ratio);
}

export interface GuitarAudioEngine {
  dispose: () => void;
  getBackend: () => 'buffered' | 'loading' | 'worklet';
  playStep: (
    notes: TabNoteEvent[],
    volume: number,
    tuningMidi?: readonly number[],
    pitchShiftSemitones?: number,
  ) => boolean;
  prepare: () => void;
  stop: () => void;
}

export function createGuitarAudioEngine(): GuitarAudioEngine {
  let context: AudioContext | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let workletState: 'buffered' | 'loading' | 'worklet' = 'buffered';
  let workletAttempted = false;
  let contextGeneration = 0;
  let activeSources: AudioBufferSourceNode[] = [];

  function getContext(): AudioContext | null {
    if (context) return context;
    if (typeof window === 'undefined') return null;
    const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextCtor) return null;
    const createdContext = new AudioContextCtor();
    context = createdContext;
    return createdContext;
  }

  function prepare(): void {
    const activeContext = getContext();
    if (!activeContext) return;
    if (!activeContext.audioWorklet || typeof AudioWorkletNode === 'undefined') {
      workletAttempted = true;
      return;
    }
    if (workletState !== 'buffered' || workletAttempted) {
      return;
    }
    workletAttempted = true;
    workletState = 'loading';
    const generation = contextGeneration;
    void activeContext.audioWorklet.addModule(syntheticPluckWorkletUrl)
      .then(() => {
        if (!context || context !== activeContext || generation !== contextGeneration) return;
        workletNode = new AudioWorkletNode(context, 'tabrebel-synthetic-pluck', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        workletNode.connect(context.destination);
        workletState = 'worklet';
      })
      .catch(() => {
        if (generation !== contextGeneration) return;
        workletState = 'buffered';
      });
  }

  function stop(): void {
    workletNode?.port.postMessage({ type: 'stop' });
    stopSources(activeSources);
    activeSources = [];
  }

  return {
    dispose: () => {
      contextGeneration += 1;
      stop();
      workletNode?.disconnect();
      workletNode = null;
      workletState = 'buffered';
      workletAttempted = false;
      const closingContext = context;
      context = null;
      if (closingContext && typeof closingContext.close === 'function') {
        void Promise.resolve(closingContext.close()).catch(() => undefined);
      }
    },
    getBackend: () => workletState,
    playStep: (notes, volume, tuningMidi, pitchShiftSemitones = 0) => {
      const playableNotes = getPlayableAudioNotes(notes);
      if (playableNotes.length === 0) return false;
      const activeContext = getContext();
      if (!activeContext) return false;
      if (activeContext.state === 'suspended') {
        void Promise.resolve(activeContext.resume()).catch(() => undefined);
      }
      prepare();

      const voices = playableNotes.map((note) =>
        buildSyntheticPluckVoiceMessage(note, volume, tuningMidi, pitchShiftSemitones),
      );

      if (workletNode && workletState === 'worklet') {
        workletNode.port.postMessage({
          type: 'play',
          voices,
        });
        return true;
      }

      const sources = voices.map((voice) => playNoteTone(activeContext, voice));
      activeSources.push(...sources);
      sources.forEach((source) => {
        source.onended = () => {
          activeSources = activeSources.filter((entry) => entry !== source);
        };
      });
      return true;
    },
    prepare,
    stop,
  };
}

let previewAudioContext: AudioContext | null = null;
let previewSources: AudioBufferSourceNode[] = [];

export function playSyntheticNotePreview(
  activeNotes: TabNoteEvent[],
  volume = 70,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): boolean {
  const playableNotes = getPlayableAudioNotes(activeNotes);
  if (playableNotes.length === 0 || typeof window === 'undefined') return false;

  const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContextCtor) return false;

  const context = previewAudioContext ?? new AudioContextCtor();
  previewAudioContext = context;

  if (context.state === 'suspended') {
    void Promise.resolve(context.resume()).catch(() => undefined);
  }

  const sources = playableNotes.map((note) =>
    playNoteTone(context, buildSyntheticPluckVoiceMessage(note, volume, tuningMidi, pitchShiftSemitones)),
  );
  previewSources.push(...sources);
  sources.forEach((source) => {
    source.onended = () => {
      previewSources = previewSources.filter((entry) => entry !== source);
    };
  });
  return true;
}

function playNoteTone(context: AudioContext, voice: SyntheticPluckVoiceMessage): AudioBufferSourceNode {
  const samples = createPluckedStringSamples({
    frequency: voice.frequency,
    sampleRate: context.sampleRate,
    durationSeconds: voice.durationSeconds,
    isHarmonic: voice.isHarmonic,
    isLegato: voice.isLegato,
    isPalmMuted: voice.isPalmMuted,
  });
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  const source = context.createBufferSource();
  const gain = context.createGain();

  buffer.getChannelData(0).set(samples);
  gain.gain.setValueAtTime(voice.gain, context.currentTime);

  source.buffer = buffer;
  source.connect(gain);
  gain.connect(context.destination);
  source.start(context.currentTime + voice.startOffsetSeconds);
  return source;
}

function stopSources(sources: AudioBufferSourceNode[]): void {
  sources.forEach((source) => {
    try {
      source.stop();
    } catch {
      // The source already finished or was stopped by an earlier cleanup.
    }
  });
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
