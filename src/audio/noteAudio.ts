import type { StringNumber, TabNoteEvent } from '../types/tab';
import { getOpenStringMidi } from './guitarTuning';
import syntheticPluckWorkletUrl from './syntheticPluck.worklet.ts?worker&url';
import type { SyntheticPluckVoiceMessage } from './syntheticPluck.worklet';
import { SYNTHETIC_PLUCK_ENVELOPE_POLICY } from './syntheticPluckVoicePolicy';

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
const SILENCE_DECIBELS = -100;

export const SYNTHETIC_PLUCK_ENVELOPE = SYNTHETIC_PLUCK_ENVELOPE_POLICY;

interface PluckedStringInput {
  frequency: number;
  sampleRate: number;
  durationSeconds: number;
  isHarmonic?: boolean;
  isLegato?: boolean;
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
  noise = Math.random,
}: PluckedStringInput): Float32Array {
  const totalDurationSeconds = durationSeconds + SYNTHETIC_PLUCK_ENVELOPE.releaseSeconds;
  const sampleCount = Math.max(1, Math.floor(sampleRate * totalDurationSeconds));
  const delayLength = Math.max(2, Math.round(sampleRate / frequency));
  const delayLine = new Float32Array(delayLength);
  let smooth = 0;
  for (let index = 0; index < delayLength; index += 1) {
    let sample = noise() * 2 - 1;
    if (isLegato) {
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
  const decayFactor = isHarmonic ? HARMONIC_DECAY : PLUCK_DECAY;

  let delayIndex = 0;
  let decayGain = 1;
  let inDecay = false;
  let releaseGain = releaseStartGain;
  let inRelease = false;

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
    delayLine[delayIndex] = ((current + next) * 0.5) * decayFactor;
    delayIndex = nextIndex;
  }

  return samples;
}

export function getSyntheticPluckEnvelopeGain(
  elapsedSeconds: number,
  noteDurationSeconds: number,
): number {
  const elapsed = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  const noteDuration = Math.max(
    SYNTHETIC_PLUCK_ENVELOPE.attackSeconds,
    Number.isFinite(noteDurationSeconds) ? noteDurationSeconds : 0,
  );

  if (elapsed <= noteDuration) {
    return getHeldSyntheticPluckEnvelopeGain(elapsed);
  }

  const releaseElapsed = elapsed - noteDuration;
  if (releaseElapsed >= SYNTHETIC_PLUCK_ENVELOPE.releaseSeconds) return 0;

  const releaseStartGain = getHeldSyntheticPluckEnvelopeGain(noteDuration);
  const releaseProgress = releaseElapsed / SYNTHETIC_PLUCK_ENVELOPE.releaseSeconds;
  return releaseStartGain * decibelsToGain(SILENCE_DECIBELS * releaseProgress);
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

export function getPlayableAudioNotes(activeNotes: TabNoteEvent[]): TabNoteEvent[] {
  return activeNotes.filter((note) => note.fret >= 0 && !note.techniques?.some((technique) => technique.type === 'mute'));
}

export function getNoteDurationSeconds(note: Pick<TabNoteEvent, 'durationMs'>): number {
  if (!Number.isFinite(note.durationMs)) return MIN_NOTE_DURATION_SECONDS;
  return Math.min(MAX_NOTE_DURATION_SECONDS, Math.max(MIN_NOTE_DURATION_SECONDS, note.durationMs / 1000));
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
  const isHarmonic = techniques.some((technique) => technique.type === 'natural-harmonic');
  const isLegato = techniques.some((technique) =>
    technique.type === 'hammer-on' ||
    technique.type === 'pull-off' ||
    technique.type === 'tapping',
  );
  const isVibrato = techniques.some((technique) => technique.type === 'vibrato');
  const bendTechnique = techniques.find((technique) => technique.type === 'bend');
  const slideTechnique = techniques.find((technique) =>
    technique.type === 'slide-up' || technique.type === 'slide-down',
  );

  // Natural harmonics at fret 12 ring an octave above open (same pitch as fret 12),
  // fret 7 rings an octave + fifth (+19 semitones), fret 5 rings two octaves (+24 semitones).
  let harmonicShift = 0;
  if (isHarmonic) {
    if (note.fret === 5) harmonicShift = 19;
    else if (note.fret === 7) harmonicShift = 12;
  }

  const frequency = getNoteFrequency(note, tuningMidi, pitchShiftSemitones + harmonicShift);

  let targetFrequency: number | undefined;
  if (bendTechnique) {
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
        pitchShiftSemitones,
      );
    } else if (typeof slideTechnique.targetFret === 'number' && slideTechnique.targetFret !== note.fret) {
      targetFrequency = getNoteFrequency(
        { string: note.string, fret: slideTechnique.targetFret },
        tuningMidi,
        pitchShiftSemitones,
      );
    } else {
      const slideOffsetSemitones = slideTechnique.type === 'slide-up' ? -2 : 2;
      startFrequency = frequency * (2 ** (slideOffsetSemitones / 12));
    }
  }

  const gain = getNoteVolumeGain(volume) * (isGhost ? GHOST_NOTE_GAIN_FACTOR : 1);

  return {
    durationSeconds: getNoteDurationSeconds(note),
    frequency,
    gain,
    ...(isHarmonic ? { isHarmonic: true } : {}),
    ...(isLegato ? { isLegato: true } : {}),
    ...(isVibrato ? { isVibrato: true } : {}),
    ...(startFrequency !== undefined ? { startFrequency } : {}),
    startOffsetSeconds: getNoteStartOffsetSeconds(note),
    ...(targetFrequency !== undefined ? { targetFrequency } : {}),
  };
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

      const sources = voices.map((voice) =>
        playNoteTone(
          activeContext,
          voice.frequency,
          voice.durationSeconds,
          voice.startOffsetSeconds,
          voice.gain,
          voice.isHarmonic,
          voice.isLegato,
        ),
      );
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

  const sources = playableNotes.map((note) => {
    const voice = buildSyntheticPluckVoiceMessage(note, volume, tuningMidi, pitchShiftSemitones);
    return playNoteTone(
      context,
      voice.frequency,
      voice.durationSeconds,
      voice.startOffsetSeconds,
      voice.gain,
      voice.isHarmonic,
      voice.isLegato,
    );
  });
  previewSources.push(...sources);
  sources.forEach((source) => {
    source.onended = () => {
      previewSources = previewSources.filter((entry) => entry !== source);
    };
  });
  return true;
}

function playNoteTone(
  context: AudioContext,
  frequency: number,
  durationSeconds: number,
  startOffsetSeconds: number,
  gainValue: number,
  isHarmonic = false,
  isLegato = false,
): AudioBufferSourceNode {
  const samples = createPluckedStringSamples({
    frequency,
    sampleRate: context.sampleRate,
    durationSeconds,
    isHarmonic,
    isLegato,
  });
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  const source = context.createBufferSource();
  const gain = context.createGain();

  buffer.getChannelData(0).set(samples);
  gain.gain.setValueAtTime(gainValue, context.currentTime);

  source.buffer = buffer;
  source.connect(gain);
  gain.connect(context.destination);
  source.start(context.currentTime + startOffsetSeconds);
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
