// @vitest-environment node
import { readFileSync } from 'node:fs';
import * as alphaTab from '@coderline/alphatab';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TabNoteEvent, TabPitchPoint } from '../types/tab';
import { getTrillCurve } from '../utils/pitchCurves';
import { createSoundFontBootstrapMidi, createSoundFontMidiFile, createSoundFontStep } from './freePatsPlayer';

const SAMPLE_RATE = 44_100;
const SOUND_FONT = new URL(
  '../assets/soundfonts/freepats-clean/EGuitarFSBS-bridge-clean-small-tabrebel.sf2',
  import.meta.url,
);

function createEmitter<T = void>() {
  const listeners: Array<(value: T) => void> = [];
  return {
    off: () => undefined,
    on: (listener: (value: T) => void) => {
      listeners.push(listener);
      return () => undefined;
    },
    trigger: (value: T) => listeners.forEach((listener) => listener(value)),
  };
}

let nextNoteId = 0;

function note(overrides: Partial<TabNoteEvent>): TabNoteEvent {
  nextNoteId += 1;
  return {
    id: `note-${nextNoteId}`,
    trackId: 'track',
    string: 2,
    fret: 7,
    startMs: 0,
    durationMs: 1000,
    sourceLine: 0,
    sourceColumn: 0,
    ...overrides,
  };
}

function toHertz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** MIDI pitch of the strongest match inside the given range, found by autocorrelation. */
function measureMidi(samples: Float32Array, seconds: number, lowMidi: number, highMidi: number): number {
  const start = Math.round(seconds * SAMPLE_RATE);
  const frames = Math.round(SAMPLE_RATE * 0.03);
  const minLag = Math.floor(SAMPLE_RATE / toHertz(highMidi));
  const maxLag = Math.ceil(SAMPLE_RATE / toHertz(lowMidi));
  const scores: number[] = [];
  let bestLag = minLag + 1;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let product = 0;
    let energy = 0;
    let laggedEnergy = 0;
    for (let index = start; index < start + frames; index += 1) {
      product += samples[index] * samples[index + lag];
      energy += samples[index] ** 2;
      laggedEnergy += samples[index + lag] ** 2;
    }
    scores[lag] = product / Math.sqrt(energy * laggedEnergy + 1e-12);
    if (lag > minLag && lag < maxLag && scores[lag] > scores[bestLag]) bestLag = lag;
  }
  const before = scores[bestLag - 1];
  const after = scores[bestLag + 1];
  const shift = (before - after) / (2 * (before - 2 * scores[bestLag] + after));
  return 69 + 12 * Math.log2(SAMPLE_RATE / (bestLag + shift) / 440);
}

/** Strength of one pitch in a 0.2 second window. */
function measureLevel(samples: Float32Array, seconds: number, midi: number): number {
  const start = Math.round(seconds * SAMPLE_RATE);
  const frames = Math.round(SAMPLE_RATE * 0.2);
  let real = 0;
  let imaginary = 0;
  for (let index = 0; index < frames; index += 1) {
    const angle = (2 * Math.PI * toHertz(midi) * index) / SAMPLE_RATE;
    const windowed = samples[start + index] * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / frames));
    real += windowed * Math.cos(angle);
    imaginary += windowed * Math.sin(angle);
  }
  return Math.hypot(real, imaginary) / frames;
}

function measurePeak(samples: Float32Array, seconds: number, length: number): number {
  const start = Math.round(seconds * SAMPLE_RATE);
  return Math.max(...samples.subarray(start, start + Math.round(length * SAMPLE_RATE)).map(Math.abs));
}

/** Strength of everything from 3 to 12 kHz in the first 25 ms of a note. */
function measureClick(samples: Float32Array, seconds: number): number {
  const start = Math.round(seconds * SAMPLE_RATE);
  const frames = Math.round(SAMPLE_RATE * 0.025);
  let power = 0;
  for (let hertz = 3000; hertz < 12_000; hertz += 40) {
    let real = 0;
    let imaginary = 0;
    for (let index = 0; index < frames; index += 1) {
      const angle = (2 * Math.PI * hertz * index) / SAMPLE_RATE;
      const windowed = samples[start + index] * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / frames));
      real += windowed * Math.cos(angle);
      imaginary += windowed * Math.sin(angle);
    }
    power += real ** 2 + imaginary ** 2;
  }
  return Math.sqrt(power);
}

describe('Clean Electric through the real synthesizer', () => {
  let synth: alphaTab.synth.AlphaSynth;
  let rendered: number[] = [];
  const sampleRequest = createEmitter();
  const samplesPlayed = createEmitter<number>();

  /** Plays a step like the app does and returns one channel of its sound. */
  function play(notes: TabNoteEvent[], seconds: number, tuningMidi?: number[]): Float32Array {
    rendered = [];
    synth.playOneTimeMidiFile(createSoundFontMidiFile(alphaTab, createSoundFontStep(notes, tuningMidi)));
    const frames = Math.ceil(seconds * SAMPLE_RATE);
    for (let requests = 0; rendered.length < frames && requests < 1000; requests += 1) sampleRequest.trigger();
    return Float32Array.from(rendered);
  }

  beforeAll(() => {
    const output = {
      activate: () => undefined,
      addSamples: (samples: Float32Array) => {
        for (let index = 0; index < samples.length; index += 2) rendered.push(samples[index]);
        samplesPlayed.trigger(samples.length / 2);
      },
      destroy: () => undefined,
      enumerateOutputDevices: async () => [],
      getOutputDevice: async () => null,
      open: () => undefined,
      pause: () => undefined,
      play: () => undefined,
      ready: createEmitter(),
      resetSamples: () => undefined,
      sampleRate: SAMPLE_RATE,
      sampleRequest,
      samplesPlayed,
      setOutputDevice: async () => undefined,
    };
    synth = new alphaTab.synth.AlphaSynth(output as unknown as alphaTab.synth.ISynthOutput, 500);
    output.ready.trigger();
    synth.loadSoundFont(new Uint8Array(readFileSync(SOUND_FONT)), false);
    synth.loadMidiFile(createSoundFontBootstrapMidi(alphaTab));
    expect(synth.isReadyForPlayback).toBe(true);
  });

  it.each([1, 2, 3, 4, 5, 6] as const)('plays plain notes on string %i in tune', (string) => {
    const openMidi = [64, 59, 55, 50, 45, 40][string - 1];
    const samples = play([note({ string, fret: 7 })], 0.6);
    expect(Math.abs(measureMidi(samples, 0.3, openMidi + 3, openMidi + 11) - (openMidi + 7))).toBeLessThan(0.15);
  });

  it.each([
    { name: 'fret 22 on the high string', string: 1 as const, fret: 22, tuning: undefined, midi: 86 },
    { name: 'fret 24 on the high string', string: 1 as const, fret: 24, tuning: undefined, midi: 88 },
    { name: 'an open string tuned down to A', string: 6 as const, fret: 0, tuning: [64, 59, 55, 50, 45, 33], midi: 33 },
  ])('plays $name, beyond or at the edge of the recorded notes', ({ string, fret, tuning, midi }) => {
    const samples = play([note({ string, fret })], 0.6, tuning);
    expect(measureLevel(samples, 0.2, midi)).toBeGreaterThan(0.001);
    expect(Math.abs(measureMidi(samples, 0.25, midi - 4, midi + 4) - midi)).toBeLessThan(0.2);
  });

  it.each([1, 2, 3, 4, 5, 6] as const)('plays harmonics on string %i above their fret', (string) => {
    const openMidi = [64, 59, 55, 50, 45, 40][string - 1];
    const harmonic = note({ string, fret: 5, techniques: [{ type: 'natural-harmonic', symbol: '<>', semitones: 19 }] });
    const samples = play([harmonic], 0.6);
    expect(measureLevel(samples, 0.2, openMidi + 24)).toBeGreaterThan(0.001);
    expect(Math.abs(measureMidi(samples, 0.25, openMidi + 20, openMidi + 28) - (openMidi + 24))).toBeLessThan(0.2);
  });

  // One fret from each recording.
  const recordings = [
    { string: 6, fret: 0 }, { string: 6, fret: 3 }, { string: 6, fret: 7 }, { string: 5, fret: 7 }, { string: 4, fret: 5 },
    { string: 3, fret: 4 }, { string: 1, fret: 0 }, { string: 1, fret: 3 }, { string: 1, fret: 7 }, { string: 1, fret: 10 },
    { string: 1, fret: 15 }, { string: 1, fret: 20 },
  ] as const;

  it.each(recordings)('starts string $string fret $fret on time, picked or not', (position) => {
    const start = (position.string - 1) * 0.003;
    [note(position), note({ ...position, techniques: [{ type: 'hammer-on', symbol: 'h' }] })].forEach((played) => {
      const samples = play([played], 0.3);
      expect(measurePeak(samples, start, 0.02)).toBeGreaterThan(measurePeak(samples, start, 0.1) * 0.25);
    });
  });

  it.each(recordings)('plays unpicked notes on string $string fret $fret at the same pitch, without the click of the pick', (position) => {
    const midi = [64, 59, 55, 50, 45, 40][position.string - 1] + position.fret;
    const start = (position.string - 1) * 0.003;
    const picked = play([note(position)], 0.6);
    const pickedMidi = measureMidi(picked, 0.3, midi - 4, midi + 4);
    (['hammer-on', 'pull-off'] as const).forEach((type) => {
      const unpicked = play([note({ ...position, techniques: [{ type, symbol: type[0] }] })], 0.6);
      expect(Math.abs(measureMidi(unpicked, 0.3, midi - 4, midi + 4) - pickedMidi)).toBeLessThan(0.1);
      expect(measureClick(unpicked, start)).toBeLessThan(measureClick(picked, start) * 0.7);
      expect(measurePeak(unpicked, start, 0.2)).toBeGreaterThan(measurePeak(picked, start, 0.2) * 0.4);
      expect(measurePeak(unpicked, start, 0.2)).toBeLessThan(measurePeak(picked, start, 0.2));
    });
  });

  it.each([
    { type: 'vibrato' as const, least: 0.12, most: 0.3 },
    { type: 'wide-vibrato' as const, least: 0.4, most: 0.75 },
  ])('moves the pitch up and down for $type', ({ type, least, most }) => {
    const samples = play([note({ techniques: [{ type, symbol: '~' }] })], 1);
    const heard = Array.from({ length: 28 }, (_, index) => measureMidi(samples, 0.25 + index * 0.02, 63, 69));
    expect(Math.max(...heard) - 66).toBeGreaterThan(least);
    expect(Math.min(...heard) - 66).toBeLessThan(-least);
    expect(Math.max(...heard) - Math.min(...heard)).toBeLessThan(most * 2);
  });

  it('alternates between the two pitches of a trill', () => {
    const pitchCurve = getTrillCurve(1, 0.125, 2);
    const samples = play([note({ pitchCurve, techniques: [{ type: 'trill', symbol: 'tr', targetFret: 9 }] })], 1.1);
    [66, 68, 66, 68, 66, 68].forEach((midi, index) => {
      expect(Math.abs(measureMidi(samples, index * 0.125 + 0.05, 63, 71) - midi)).toBeLessThan(0.2);
    });
  });

  it('follows a tremolo bar dive of an octave', () => {
    const samples = play([note({ pitchCurve: [[0, 0], [0.5, -12], [1, -12]] })], 1.1);
    // The pitch falls by about a semitone while it is measured.
    expect(Math.abs(measureMidi(samples, 0.25, 55, 66) - 60)).toBeLessThan(1);
    expect(Math.abs(measureMidi(samples, 0.7, 50, 58) - 54)).toBeLessThan(0.2);
  });

  it('stops palm-muted notes early', () => {
    const open = measureLevel(play([note({})], 0.8), 0.3, 66);
    const muted = play([note({ techniques: [{ type: 'palm-mute', symbol: 'P.M.' }] })], 0.8);
    expect(measureLevel(muted, 0, 66)).toBeGreaterThan(0.001);
    expect(measureLevel(muted, 0.3, 66)).toBeLessThan(open * 0.1);
  });

  it('follows a bend and release', () => {
    const pitchCurve: TabPitchPoint[] = [[0, 0], [0.25, 2], [0.5, 2], [0.75, 0], [1, 0]];
    const samples = play([note({ pitchCurve })], 1);
    const heard = [0.03, 0.35, 0.85].map((seconds) => measureMidi(samples, seconds, 63, 71));
    expect(heard[0]).toBeLessThan(67);
    expect(Math.abs(heard[1] - 68)).toBeLessThan(0.15);
    expect(Math.abs(heard[2] - 66)).toBeLessThan(0.15);
  });

  it('starts a slide at the fret it comes from', () => {
    const slide = note({ fret: 12, techniques: [{ type: 'slide-up', symbol: '/', fromFret: 5 }] });
    const samples = play([slide], 0.6);
    expect(measureMidi(samples, 0.01, 62, 74)).toBeLessThan(68);
    expect(Math.abs(measureMidi(samples, 0.3, 62, 74) - 71)).toBeLessThan(0.15);
  });

  it('bends a written bend up to its target fret', () => {
    const samples = play([note({ techniques: [{ type: 'bend', symbol: 'b', targetFret: 9 }] })], 0.6);
    expect(Math.abs(measureMidi(samples, 0.35, 63, 71) - 68)).toBeLessThan(0.15);
  });

  it('plays a plain note in tune after the same note was cut off during a bend', () => {
    play([note({ pitchCurve: [[0, 2], [1, 2]] })], 0.3);
    const samples = play([note({})], 0.6);
    expect(Math.abs(measureMidi(samples, 0.3, 63, 71) - 66)).toBeLessThan(0.15);
  });

  it('keeps a bend on its own string when another string plays the same pitch', () => {
    const plain = note({ string: 1, fret: 2 });
    const bent = note({ string: 2, fret: 7, pitchCurve: [[0, 3], [1, 3]] });
    const plainLevel = measureLevel(play([plain], 0.6), 0.3, 66);
    const bentLevel = measureLevel(play([bent], 0.6), 0.3, 69);
    const together = play([plain, bent], 0.6);
    expect(measureLevel(together, 0.3, 66)).toBeGreaterThan(plainLevel * 0.7);
    expect(measureLevel(together, 0.3, 69)).toBeGreaterThan(bentLevel * 0.7);
  });
});
