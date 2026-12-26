import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import {
  createSoundFontBootstrapMidi,
  createSoundFontMidiFile,
  FREEPATS_BANK,
  FREEPATS_PROGRAM,
  FREEPATS_SOUND_FONT_SHA256,
} from '../src/audio/freePatsPlayer';

class TestEvent<T = void> {
  private listeners: Array<(value: T) => void> = [];

  on(listener: (value: T) => void): () => void {
    this.listeners.push(listener);
    return () => this.off(listener);
  }

  off(listener: (value: T) => void): void {
    this.listeners = this.listeners.filter((entry) => entry !== listener);
  }

  trigger(value: T): void {
    this.listeners.forEach((listener) => listener(value));
  }
}

class CapturingSynthOutput {
  readonly ready = new TestEvent();
  readonly sampleRequest = new TestEvent();
  readonly samplesPlayed = new TestEvent<number>();
  readonly sampleRate = 44_100;
  samples: Float32Array[] = [];

  open(): void {
    queueMicrotask(() => this.ready.trigger());
  }

  play(): void {}
  destroy(): void {}
  pause(): void {}
  activate(): void {}

  addSamples(samples: Float32Array): void {
    this.samples.push(samples);
  }

  resetSamples(): void {
    this.samples = [];
  }

  enumerateOutputDevices(): Promise<[]> {
    return Promise.resolve([]);
  }

  setOutputDevice(): Promise<void> {
    return Promise.resolve();
  }

  getOutputDevice(): Promise<null> {
    return Promise.resolve(null);
  }
}

function readInstrumentGlobalEnvelope(soundFont: Uint8Array): Map<number, number> {
  const buffer = Buffer.from(soundFont);
  const ibagHeader = buffer.indexOf(Buffer.from('ibag'));
  const igenHeader = buffer.indexOf(Buffer.from('igen'));
  if (ibagHeader < 0 || igenHeader < 0) {
    throw new Error('SoundFont articulation chunks are missing.');
  }

  const ibagData = ibagHeader + 8;
  const igenData = igenHeader + 8;
  const firstGeneratorIndex = buffer.readUInt16LE(ibagData);
  const nextGeneratorIndex = buffer.readUInt16LE(ibagData + 4);
  const envelope = new Map<number, number>();

  for (let index = firstGeneratorIndex; index < nextGeneratorIndex; index += 1) {
    const offset = igenData + index * 4;
    envelope.set(buffer.readUInt16LE(offset), buffer.readInt16LE(offset + 2));
  }

  return envelope;
}

describe('FreePats alphaSynth integration', () => {
  it('uses a fast attack, natural decay, silent sustain, and short release', async () => {
    const soundFont = new Uint8Array(await readFile(resolve(
      'src/assets/soundfonts/freepats-clean/EGuitarFSBS-bridge-clean-small-tabrebel.sf2',
    )));
    const envelope = readInstrumentGlobalEnvelope(soundFont);
    const digest = createHash('sha256').update(soundFont).digest('hex').toUpperCase();

    expect(digest).toBe(FREEPATS_SOUND_FONT_SHA256);
    expect(envelope.get(34)).toBe(-10_759);
    expect(envelope.get(36)).toBe(2_400);
    expect(envelope.get(37)).toBe(1_000);
    expect(envelope.get(38)).toBe(-2_400);
  });

  it('produces non-silent samples after loading the bootstrap MIDI', async () => {
    const soundFont = new Uint8Array(await readFile(resolve(
      'src/assets/soundfonts/freepats-clean/EGuitarFSBS-bridge-clean-small-tabrebel.sf2',
    )));
    const output = new CapturingSynthOutput();
    const synth = new alphaTab.synth.AlphaSynth(output, 100);
    await new Promise<void>((resolveReady) => queueMicrotask(() => resolveReady()));

    synth.loadSoundFont(soundFont, false);
    synth.loadMidiFile(createSoundFontBootstrapMidi(alphaTab));
    synth.masterVolume = 0.7;
    synth.playOneTimeMidiFile(createSoundFontMidiFile(alphaTab, {
      bank: FREEPATS_BANK,
      notes: [{
        channel: 4,
        durationTicks: 480,
        key: 48,
        pitch: [{ semitones: 0, ticks: 0 }],
        program: FREEPATS_PROGRAM,
        startTicks: 29,
        velocity: 100,
      }],
      totalTicks: 509,
    }));

    for (let request = 0; request < 8; request += 1) {
      output.sampleRequest.trigger();
    }

    const maximumAmplitude = output.samples.reduce(
      (maximum, samples) => samples.reduce(
        (chunkMaximum, sample) => Math.max(chunkMaximum, Math.abs(sample)),
        maximum,
      ),
      0,
    );
    expect(maximumAmplitude).toBeGreaterThan(0.1);
  });
});
