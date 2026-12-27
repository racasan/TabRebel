import { afterEach, expect, it, vi } from 'vitest';
import { getFreePatsStatus, initializeFreePatsPlayer } from './freePatsPlayer';

const { playOneTimeMidiFile, readyHandlers } = vi.hoisted(() => ({
  playOneTimeMidiFile: vi.fn(),
  readyHandlers: [] as Array<() => void>,
}));

vi.mock('@coderline/alphatab', async (importOriginal) => ({
  ...await importOriginal<typeof import('@coderline/alphatab')>(),
  AlphaTabApi: class {
    error = { on: vi.fn() };
    playerReady = { on: (handler: () => void) => readyHandlers.push(handler) };
    soundFontLoaded = { on: vi.fn() };
    player = {
      output: { addSamples: vi.fn(), play: vi.fn(), sampleRequest: { on: vi.fn() } },
      playOneTimeMidiFile,
      soundFontLoadFailed: { on: vi.fn() },
    };
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('loads the audio worklet with one silent play before the first note', async () => {
  vi.stubGlobal('Worker', class {});
  await initializeFreePatsPlayer();
  expect(playOneTimeMidiFile).not.toHaveBeenCalled();

  readyHandlers.forEach((handler) => handler());
  readyHandlers.forEach((handler) => handler());
  expect(getFreePatsStatus()).toBe('ready');
  expect(playOneTimeMidiFile).toHaveBeenCalledTimes(1);

  const { midi } = await import('@coderline/alphatab');
  const [file] = playOneTimeMidiFile.mock.calls[0] as [InstanceType<typeof midi.MidiFile>];
  expect(file.events.some((event) => event instanceof midi.NoteOnEvent)).toBe(false);
});
