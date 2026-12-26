import { useEffect, useRef, useState } from 'react';
import type { PlaybackStep } from '../playback/playbackEngine';
import type { ImportedTab, TabTimeSignature } from '../types/tab';

type BeatAccent = 'strong' | 'weak';

export interface MetronomeBeat {
  beatNumber: number;
  beatsPerMeasure: number;
}

export const DEFAULT_TIME_SIGNATURE: TabTimeSignature = {
  measure: 1,
  numerator: 4,
  denominator: 4,
};

export function getMetronomeBeatDurationMs(tempo: number, beatUnit = 4): number {
  const safeTempo = Math.min(260, Math.max(30, Number.isFinite(tempo) ? tempo : 120));
  const safeBeatUnit = [1, 2, 4, 8, 16, 32].includes(beatUnit) ? beatUnit : 4;
  return (60_000 / safeTempo) * (4 / safeBeatUnit);
}

export function getNextMetronomeBeat(beatNumber: number, beatsPerMeasure: number): number {
  const safeBeatsPerMeasure = normalizeBeatsPerMeasure(beatsPerMeasure);
  const safeBeatNumber = Number.isFinite(beatNumber) ? Math.round(beatNumber) : 1;
  return safeBeatNumber >= safeBeatsPerMeasure ? 1 : Math.max(1, safeBeatNumber + 1);
}

export function getTimeSignatureForMeasure(
  timeSignatures: TabTimeSignature[] | undefined,
  measure: number,
): TabTimeSignature {
  const safeMeasure = Math.max(1, Math.round(Number.isFinite(measure) ? measure : 1));
  let matchingSignature: TabTimeSignature | undefined;
  for (const signature of timeSignatures ?? []) {
    if (
      signature.measure <= safeMeasure &&
      (matchingSignature === undefined || signature.measure > matchingSignature.measure)
    ) {
      matchingSignature = signature;
    }
  }
  return matchingSignature ?? DEFAULT_TIME_SIGNATURE;
}

/** The practice tempo scaled by any tempo change the song has reached at this step. */
export function getTempoAtStep(
  tab: Pick<ImportedTab, 'tempo' | 'tempoChanges'> | null,
  step: PlaybackStep | undefined,
  practiceTempo: number,
): number {
  if (!tab?.tempoChanges || !step) return practiceTempo;
  const change = tab.tempoChanges.filter((candidate) => candidate.startMs <= step.startMs).at(-1);
  return change ? practiceTempo * (change.bpm / tab.tempo.bpm) : practiceTempo;
}

export function shouldPlayMetronome({
  metronomeEnabled,
  playbackRunning,
}: {
  metronomeEnabled: boolean;
  playbackRunning: boolean;
}): boolean {
  return metronomeEnabled && playbackRunning;
}

export function getMetronomeVolumeGain(volume: number, accent: BeatAccent): number {
  const clampedVolume = Math.min(100, Math.max(0, Number.isFinite(volume) ? volume : 0));
  const maxGain = accent === 'strong' ? 0.12 : 0.075;
  return (clampedVolume / 100) * maxGain;
}

const METRONOME_SCHEDULER_INTERVAL_MS = 25;
const METRONOME_LOOKAHEAD_MS = 75;

export function useMetronomeClock({
  audible,
  beatUnit = 4,
  beatsPerMeasure = 4,
  resetKey,
  running,
  tempo,
  volume = 70,
}: {
  audible: boolean;
  beatUnit?: number;
  beatsPerMeasure?: number;
  resetKey: number;
  running: boolean;
  tempo: number;
  volume?: number;
}): MetronomeBeat {
  const audibleRef = useRef(audible);
  const audioContextRef = useRef<AudioContext | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const currentBeatRef = useRef(1);
  const volumeRef = useRef(volume);
  const [beatNumber, setBeatNumber] = useState(1);
  audibleRef.current = audible;

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  function prepareAudioContext(): AudioContext | null {
    const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextCtor) return null;
    const context = audioContextRef.current ?? new AudioContextCtor();
    audioContextRef.current = context;
    if (!outputGainRef.current) {
      outputGainRef.current = context.createGain();
      outputGainRef.current.connect(context.destination);
    }
    outputGainRef.current.gain.setValueAtTime(audibleRef.current ? 1 : 0, context.currentTime);
    if (context.state === 'suspended') {
      void Promise.resolve(context.resume()).catch(() => undefined);
    }
    return context;
  }

  useEffect(() => () => {
    const context = audioContextRef.current;
    audioContextRef.current = null;
    outputGainRef.current = null;
    if (context && typeof context.close === 'function') {
      void Promise.resolve(context.close()).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (!running) {
      const context = audioContextRef.current;
      if (context && outputGainRef.current) {
        outputGainRef.current.gain.setValueAtTime(0, context.currentTime);
      }
      return;
    }
    if (audible) setBeatNumber(currentBeatRef.current);
    const context = audible ? prepareAudioContext() : audioContextRef.current;
    if (context && outputGainRef.current) {
      outputGainRef.current.gain.setValueAtTime(audible ? 1 : 0, context.currentTime);
    }
    // Audible changes prepare or mute the existing phase without restarting the beat timer.
  }, [audible, running]);

  useEffect(() => {
    const safeBeatsPerMeasure = normalizeBeatsPerMeasure(beatsPerMeasure);
    let currentBeat = 1;
    let nextBeat = 1;
    let nextBeatDeadlineMs = performance.now();
    let lastScheduledDeadlineMs = Number.NEGATIVE_INFINITY;
    const beatDurationMs = getMetronomeBeatDurationMs(tempo, beatUnit);
    currentBeatRef.current = currentBeat;
    setBeatNumber(1);
    if (!running) return undefined;

    const schedule = () => {
      const nowMs = performance.now();
      let beatChanged = false;

      if (nextBeatDeadlineMs <= nowMs - beatDurationMs * 2) {
        const skippedBeats = Math.floor((nowMs - nextBeatDeadlineMs) / beatDurationMs) - 1;
        if (skippedBeats > 0) {
          nextBeat = ((nextBeat - 1 + skippedBeats) % safeBeatsPerMeasure) + 1;
          nextBeatDeadlineMs += skippedBeats * beatDurationMs;
        }
      }

      while (nextBeatDeadlineMs <= nowMs) {
        currentBeat = nextBeat;
        currentBeatRef.current = currentBeat;
        beatChanged = true;
        if (
          audibleRef.current &&
          nextBeatDeadlineMs > lastScheduledDeadlineMs &&
          nowMs - nextBeatDeadlineMs <= METRONOME_LOOKAHEAD_MS
        ) {
          const context = prepareAudioContext();
          if (context && outputGainRef.current) {
            playClick(context, outputGainRef.current, currentBeat === 1 ? 'strong' : 'weak', volumeRef.current, context.currentTime);
            lastScheduledDeadlineMs = nextBeatDeadlineMs;
          }
        }
        nextBeat = getNextMetronomeBeat(nextBeat, safeBeatsPerMeasure);
        nextBeatDeadlineMs += beatDurationMs;
      }

      if (beatChanged && audibleRef.current) {
        setBeatNumber(currentBeat);
      }

      if (
        audibleRef.current &&
        nextBeatDeadlineMs <= nowMs + METRONOME_LOOKAHEAD_MS &&
        nextBeatDeadlineMs > lastScheduledDeadlineMs
      ) {
        const context = prepareAudioContext();
        if (context && outputGainRef.current) {
          const scheduledTime = context.currentTime + Math.max(0, nextBeatDeadlineMs - nowMs) / 1000;
          playClick(context, outputGainRef.current, nextBeat === 1 ? 'strong' : 'weak', volumeRef.current, scheduledTime);
          lastScheduledDeadlineMs = nextBeatDeadlineMs;
        }
      }
    };

    schedule();
    const interval = window.setInterval(schedule, METRONOME_SCHEDULER_INTERVAL_MS);

    return () => window.clearInterval(interval);
    // Audible changes are read through a ref so they never reset this clock.
  }, [beatUnit, beatsPerMeasure, resetKey, running, tempo]);

  return {
    beatNumber,
    beatsPerMeasure: normalizeBeatsPerMeasure(beatsPerMeasure),
  };
}

function normalizeBeatsPerMeasure(beatsPerMeasure: number): number {
  return Math.min(
    32,
    Math.max(1, Math.round(Number.isFinite(beatsPerMeasure) ? beatsPerMeasure : 4)),
  );
}

function playClick(
  context: AudioContext,
  output: AudioNode,
  accent: BeatAccent,
  volume: number,
  scheduledTime: number,
): void {
  const now = Math.max(context.currentTime, scheduledTime);
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = 'square';
  oscillator.frequency.setValueAtTime(accent === 'strong' ? 1300 : 900, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, getMetronomeVolumeGain(volume, accent)), now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

  oscillator.connect(gain);
  gain.connect(output);
  oscillator.start(now);
  oscillator.stop(now + 0.08);
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

