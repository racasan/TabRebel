import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlaybackEngine, type PlaybackEngineState } from '../playback/playbackEngine';
import type { TabNoteEvent } from '../types/tab';
import { useGuitarAudio } from './guitarAudio';
import type { GuitarTone } from './guitarTone';

const NOTES: TabNoteEvent[] = [{
  id: 'first',
  trackId: 'track',
  string: 2,
  fret: 7,
  startMs: 0,
  durationMs: 500,
  sourceLine: 1,
  sourceColumn: 4,
  techniques: [{ type: 'vibrato', symbol: '~' }],
}];
const NO_NOTES: TabNoteEvent[] = [];

describe('useGuitarAudio', () => {
  const addModule = vi.fn();
  const createBuffer = vi.fn();
  const postMessage = vi.fn();
  let playback: PlaybackEngineState;
  let root: Root;

  function Player({ notes, tone = 'synthetic-pluck', isSoundEnabled = true }: {
    notes: TabNoteEvent[];
    tone?: GuitarTone;
    isSoundEnabled?: boolean;
  }) {
    playback = usePlaybackEngine(notes, 120);
    useGuitarAudio(playback, isSoundEnabled, 70, tone);
    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    addModule.mockReset().mockResolvedValue(undefined);
    createBuffer.mockReset();
    postMessage.mockReset();
    vi.stubGlobal('AudioWorkletNode', class {
      port = { postMessage };
      connect = vi.fn();
      disconnect = vi.fn();
    });
    vi.stubGlobal('AudioContext', class {
      audioWorklet = { addModule };
      createBuffer = createBuffer;
      destination = {};
      state = 'suspended';
      close = vi.fn().mockResolvedValue(undefined);
      resume = vi.fn().mockResolvedValue(undefined);
    });
    root = createRoot(document.createElement('div'));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it('plays the very first note with its techniques', async () => {
    await act(async () => root.render(<Player notes={NO_NOTES} />));
    expect(addModule).not.toHaveBeenCalled();

    await act(async () => root.render(<Player notes={NOTES} />));
    expect(addModule).toHaveBeenCalledOnce();

    await act(async () => playback.play());
    expect(postMessage).toHaveBeenCalledWith({
      type: 'play',
      voices: [expect.objectContaining({ isVibrato: true })],
    });
    expect(createBuffer).not.toHaveBeenCalled();
  });

  it('does not load the synthetic pluck while it is not in use', async () => {
    await act(async () => root.render(<Player notes={NOTES} isSoundEnabled={false} />));
    await act(async () => root.render(<Player notes={NOTES} tone="freepats-clean" />));
    expect(addModule).not.toHaveBeenCalled();
  });
});
