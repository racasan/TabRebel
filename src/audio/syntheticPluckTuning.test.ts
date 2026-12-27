import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTrillCurve } from '../utils/pitchCurves';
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

async function renderWorkletVoice(voice: Partial<SyntheticPluckVoiceMessage>, seconds = 0.4): Promise<Float32Array> {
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
  const samples = new Float32Array(BLOCK_FRAMES * Math.ceil((SAMPLE_RATE * seconds) / BLOCK_FRAMES));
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

  it.each([
    { isWideVibrato: false, cents: 25 },
    { isWideVibrato: true, cents: 60 },
  ])('moves the pitch $cents cents for vibrato (wide: $isWideVibrato)', async ({ isWideVibrato, cents }) => {
    vi.spyOn(Math, 'random').mockImplementation(createNoise());
    const frequency = getNoteFrequency({ string: 3, fret: 7 });
    const samples = await renderWorkletVoice({ frequency, isVibrato: true, isWideVibrato, durationSeconds: 1 }, 1);
    // Cycles of the fundamental between rising zero crossings of a low-passed copy.
    const smooth = new Float32Array(samples.length);
    const share = 1 - Math.exp((-2 * Math.PI * frequency) / SAMPLE_RATE);
    let [first, second] = [0, 0];
    samples.forEach((sample, index) => {
      first += (sample - first) * share;
      second += (first - second) * share;
      smooth[index] = second;
    });
    const heard: number[] = [];
    let previous = 0;
    for (let index = Math.round(SAMPLE_RATE * 0.25); index < SAMPLE_RATE * 0.65; index += 1) {
      if (smooth[index - 1] >= 0 || smooth[index] < 0) continue;
      const crossing = index - smooth[index] / (smooth[index] - smooth[index - 1]);
      if (previous > 0) heard.push(1200 * Math.log2(SAMPLE_RATE / (crossing - previous) / frequency));
      previous = crossing;
    }
    expect(Math.abs(Math.max(...heard) - cents)).toBeLessThan(12);
    expect(Math.abs(Math.min(...heard) + cents)).toBeLessThan(12);
  });

  describe('trills', () => {
    const getLevel = (samples: Float32Array, startSeconds: number, seconds = 0.05) => {
      const start = Math.round(startSeconds * SAMPLE_RATE);
      const part = samples.subarray(start, start + Math.round(seconds * SAMPLE_RATE));
      return 10 * Math.log10(part.reduce((total, sample) => total + sample ** 2, 0) / part.length + 1e-12);
    };
    const getLargestStep = (samples: Float32Array, startSeconds: number, seconds: number) => {
      const start = Math.round(startSeconds * SAMPLE_RATE);
      let largest = 0;
      for (let index = start + 1; index < start + seconds * SAMPLE_RATE; index += 1) {
        largest = Math.max(largest, Math.abs(samples[index] - samples[index - 1]));
      }
      return largest;
    };
    const renderTrill = (string: 1 | 2 | 4 | 6, noteSeconds: number, durationSeconds: number, isTrill = true) => {
      vi.spyOn(Math, 'random').mockImplementation(createNoise());
      return renderWorkletVoice({
        frequency: getNoteFrequency({ string, fret: 5 }),
        durationSeconds,
        isTrill,
        pitchCurve: getTrillCurve(durationSeconds, noteSeconds, 2)
          .map(([position, semitones]) => ({ seconds: position * durationSeconds, ratio: 2 ** (semitones / 12) })),
      }, durationSeconds + 0.5);
    };

    it.each([
      { string: 6 as const, noteSeconds: 0.0625 },
      { string: 4 as const, noteSeconds: 0.125 },
      { string: 2 as const, noteSeconds: 0.25 },
      { string: 1 as const, noteSeconds: 0.5 },
    ])('strikes every note on string $string again, softer than the pick', async ({ string, noteSeconds }) => {
      const samples = await renderTrill(string, noteSeconds, 2);
      const pick = getLevel(samples, 0.003);
      for (let seconds = noteSeconds; seconds < 1.99; seconds += noteSeconds) {
        const level = getLevel(samples, seconds + 0.003);
        expect(level).toBeGreaterThan(pick - 12);
        expect(level).toBeLessThan(pick + 1);
      }
      expect(getLargestStep(samples, 0.01, 1.98)).toBeLessThan(getLargestStep(samples, 0, 0.01));
      expect(getLevel(samples, 2.3)).toBeLessThan(-90);
    });

    it('keeps sounding past the time a plucked string takes to fade', async () => {
      const samples = await renderTrill(2, 0.25, 6);
      expect(getLevel(samples, 5.76)).toBeGreaterThan(-32);
      expect(getLevel(samples, 6.4)).toBeLessThan(-100);
    });

    it('plays the second note in tune', async () => {
      const samples = await renderTrill(2, 0.5, 1);
      const frequency = getNoteFrequency({ string: 2, fret: 7 });
      expect(Math.abs(getCentsError(samples.subarray(Math.round(SAMPLE_RATE * 0.5)), frequency))).toBeLessThan(3);
    });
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
