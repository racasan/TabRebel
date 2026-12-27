import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { synth } from '@coderline/alphatab';
import { holdLateSamples } from './lateSamples';

const SAMPLE_RATE = 48_000;
const FRAMES_PER_BLOCK = 128;
const SAMPLES_PER_ANSWER = 4096;

interface Message { cmd: string; samples?: Float32Array }
interface Processor {
  port: { postMessage: (message: Message) => void; receive: (message: Message) => void };
  process: (inputs: [], outputs: Float32Array[][], parameters: object) => boolean;
}
let Processor: new (options: object) => Processor;

beforeAll(async () => {
  vi.stubGlobal('AudioWorkletGlobalScope', class {});
  vi.stubGlobal('sampleRate', SAMPLE_RATE);
  vi.stubGlobal('AudioWorkletProcessor', class {
    port = {
      addEventListener: (_: string, handler: (event: { data: Message }) => void) => {
        this.port.receive = (data) => handler({ data });
      },
      postMessage: (_: Message): void => undefined,
      receive: (_: Message): void => undefined,
      start: () => undefined,
    };
  });
  vi.stubGlobal('registerProcessor', (_: string, processor: typeof Processor) => { Processor = processor; });
  await import('../../node_modules/@coderline/alphatab/dist/alphaTab.worklet.mjs' as string);
});

afterAll(() => vi.unstubAllGlobals());

/** Plays counted samples through alphaTab's own audio output, with answers to the last note still on their way. */
function playCountedNote(lateAnswers: number, isFixed: boolean): number[] {
  const listeners: Array<() => void> = [];
  let processor: Processor | null = null;
  const output = {
    addSamples: (samples: Float32Array) => processor?.port.receive({ cmd: 'alphaSynth.output.addSamples', samples }),
    play: () => {
      processor = new Processor({ processorOptions: { bufferTimeInMilliseconds: 500 } });
      processor.port.postMessage = ({ cmd }) => {
        if (cmd === 'alphaSynth.output.sampleRequest') request();
      };
    },
    sampleRequest: { on: (listener: () => void) => listeners.push(listener) },
  } as unknown as synth.ISynthOutput;
  if (isFixed) holdLateSamples(output);

  let requests = 0;
  let sample = 0;
  const request = () => {
    requests += 1;
    listeners.forEach((listener) => listener());
  };
  const answer = () => {
    for (; requests > 0; requests -= 1) {
      output.addSamples(Float32Array.from({ length: SAMPLES_PER_ANSWER }, () => { sample += 1; return sample; }));
    }
  };

  for (let index = 0; index < lateAnswers; index += 1) request();
  output.play();
  answer();
  const heard: number[] = [];
  for (let block = 0; block < SAMPLE_RATE / FRAMES_PER_BLOCK; block += 1) {
    const channels = [new Float32Array(FRAMES_PER_BLOCK), new Float32Array(FRAMES_PER_BLOCK)];
    processor!.process([], [channels], {});
    answer();
    channels[0].forEach((left, index) => { if (left !== 0) heard.push(left, channels[1][index]); });
  }
  return heard;
}

const countSkips = (heard: number[]) => heard.filter((sample, index) => index > 0 && sample !== heard[index - 1] + 1).length;

describe('samples that the last note asked for', () => {
  it('make alphaTab skip parts of the next note', () => {
    expect(countSkips(playCountedNote(0, false))).toBe(0);
    expect(countSkips(playCountedNote(2, false))).toBeGreaterThan(5);
  });

  it.each([0, 1, 2, 4, 8])('play in order and in full with %i of them on their way', (lateAnswers) => {
    const heard = playCountedNote(lateAnswers, true);
    expect(heard[0]).toBe(1);
    expect(countSkips(heard)).toBe(0);
    expect(heard.length).toBeGreaterThan(SAMPLE_RATE * 1.9);
  });
});
