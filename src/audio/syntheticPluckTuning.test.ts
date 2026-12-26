import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPluckedStringSamples, getNoteFrequency } from './noteAudio';
import type { SyntheticPluckVoiceMessage } from './syntheticPluck.worklet';

const SAMPLE_RATE = 44_100;
const BLOCK_FRAMES = 128;
const FRETS = [0, 5, 12, 15, 20, 24];

function createNoise(): () => number {
  let state = 12_345;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return state / 2 ** 32;
  };
}

/** Compares the phase of the fundamental in two windows to get the pitch error in cents. */
function getCentsError(samples: Float32Array, frequency: number): number {
  const windowFrames = Math.round(SAMPLE_RATE * 0.1);
  const gapFrames = Math.round(SAMPLE_RATE * 0.01);
  const startFrame = Math.round(SAMPLE_RATE * 0.12);
  const getPhase = (offset: number) => {
    let real = 0;
    let imaginary = 0;
    for (let index = 0; index < windowFrames; index += 1) {
      const frame = offset + index;
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / windowFrames);
      const angle = (2 * Math.PI * frequency * frame) / SAMPLE_RATE;
      real += samples[frame] * hann * Math.cos(angle);
      imaginary -= samples[frame] * hann * Math.sin(angle);
    }
    return Math.atan2(imaginary, real);
  };
  let phaseChange = getPhase(startFrame + gapFrames) - getPhase(startFrame);
  if (phaseChange > Math.PI) phaseChange -= 2 * Math.PI;
  if (phaseChange < -Math.PI) phaseChange += 2 * Math.PI;
  const measured = frequency + phaseChange / (2 * Math.PI * (gapFrames / SAMPLE_RATE));
  return 1200 * Math.log2(measured / frequency);
}

async function renderWorkletVoice(voice: Partial<SyntheticPluckVoiceMessage>): Promise<Float32Array> {
  interface Processor {
    port: { onmessage: (event: { data: unknown }) => void };
    process: (inputs: Float32Array[][], outputs: Float32Array[][]) => boolean;
  }
  const registered: Array<new () => Processor> = [];
  vi.stubGlobal('sampleRate', SAMPLE_RATE);
  vi.stubGlobal('currentFrame', 0);
  vi.stubGlobal('AudioWorkletProcessor', class { port = {}; });
  vi.stubGlobal('registerProcessor', (_name: string, constructor: new () => Processor) => {
    registered.push(constructor);
  });
  vi.resetModules();
  await import('./syntheticPluck.worklet');

  const processor = new registered[0]();
  processor.port.onmessage({
    data: { type: 'play', voices: [{ durationSeconds: 1, gain: 1, startOffsetSeconds: 0, ...voice }] },
  });
  const samples = new Float32Array(BLOCK_FRAMES * Math.ceil((SAMPLE_RATE * 0.4) / BLOCK_FRAMES));
  for (let frame = 0; frame < samples.length; frame += BLOCK_FRAMES) {
    vi.stubGlobal('currentFrame', frame);
    processor.process([], [[samples.subarray(frame, frame + BLOCK_FRAMES)]]);
  }
  return samples;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('synthetic pluck tuning', () => {
  it.each(FRETS)('plays high e string fret %i in tune in the buffered fallback', (fret) => {
    const frequency = getNoteFrequency({ string: 1, fret });
    const samples = createPluckedStringSamples({
      frequency, sampleRate: SAMPLE_RATE, durationSeconds: 1, noise: createNoise(),
    });
    expect(Math.abs(getCentsError(samples, frequency))).toBeLessThan(2);
  });

  it.each(FRETS)('plays high e string fret %i in tune in the audio worklet', async (fret) => {
    vi.spyOn(Math, 'random').mockImplementation(createNoise());
    const frequency = getNoteFrequency({ string: 1, fret });
    expect(Math.abs(getCentsError(await renderWorkletVoice({ frequency }), frequency))).toBeLessThan(2);
  });

  it.each(FRETS)('lands a slide on high e string fret %i in tune', async (fret) => {
    vi.spyOn(Math, 'random').mockImplementation(createNoise());
    const frequency = getNoteFrequency({ string: 1, fret });
    const samples = await renderWorkletVoice({ frequency, startFrequency: frequency * 2 ** (-2 / 12) });
    expect(Math.abs(getCentsError(samples, frequency))).toBeLessThan(3);
  });

  it.each([
    { name: 'a bend', points: [[0, 0], [0.1, 2]], sounding: 2 },
    { name: 'a bend held from the start', points: [[0, 2], [1, 2]], sounding: 2 },
    { name: 'a release', points: [[0, 2], [0.1, 0]], sounding: 0 },
    { name: 'a slide out that has not started', points: [[0.3, 0], [0.4, -6]], sounding: 0 },
  ])('plays $name in tune', async ({ points, sounding }) => {
    vi.spyOn(Math, 'random').mockImplementation(createNoise());
    const frequency = getNoteFrequency({ string: 2, fret: 7 });
    const samples = await renderWorkletVoice({
      frequency,
      pitchCurve: points.map(([seconds, semitones]) => ({ seconds, ratio: 2 ** (semitones / 12) })),
    });
    expect(Math.abs(getCentsError(samples, frequency * 2 ** (sounding / 12)))).toBeLessThan(3);
  });

  it('stops palm-muted notes early and takes off their brightness', async () => {
    const frequency = getNoteFrequency({ string: 6, fret: 0 });
    const getEnergy = (samples: Float32Array) => samples.reduce((total, sample) => total + sample ** 2, 0);
    const getBrightness = (samples: Float32Array) =>
      getEnergy(samples.map((sample, index) => sample - (samples[index - 1] ?? 0))) / getEnergy(samples);
    const first = Math.round(SAMPLE_RATE * 0.05);
    const late = Math.round(SAMPLE_RATE * 0.3);
    vi.spyOn(Math, 'random').mockImplementation(createNoise());
    const open = await renderWorkletVoice({ frequency });
    vi.spyOn(Math, 'random').mockImplementation(createNoise());
    const muted = await renderWorkletVoice({ frequency, isPalmMuted: true, durationSeconds: 0.12 });
    expect(getEnergy(muted.subarray(0, first))).toBeGreaterThan(getEnergy(open.subarray(0, first)) * 0.3);
    expect(getBrightness(muted.subarray(0, first))).toBeLessThan(getBrightness(open.subarray(0, first)) * 0.7);
    expect(getEnergy(muted.subarray(late))).toBeLessThan(getEnergy(open.subarray(late)) * 0.01);
  });
});
