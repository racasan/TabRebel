import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSyntheticPluckVoiceMessage,
  createGuitarAudioEngine,
  createPluckedStringSamples,
  getPlayableAudioNotes,
  getNoteDurationSeconds,
  getNoteFrequency,
  getNoteStartOffsetSeconds,
  getNoteVolumeGain,
  getStringOpenMidi,
} from './noteAudio';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getStringOpenMidi', () => {
  it('maps standard six-string guitar tuning using tab string numbers', () => {
    expect(getStringOpenMidi(1)).toBe(64);
    expect(getStringOpenMidi(2)).toBe(59);
    expect(getStringOpenMidi(3)).toBe(55);
    expect(getStringOpenMidi(4)).toBe(50);
    expect(getStringOpenMidi(5)).toBe(45);
    expect(getStringOpenMidi(6)).toBe(40);
  });
});

describe('getNoteFrequency', () => {
  it('converts string and fret into equal-tempered frequency', () => {
    expect(Math.round(getNoteFrequency({ string: 6, fret: 0 }))).toBe(82);
    expect(Math.round(getNoteFrequency({ string: 5, fret: 0 }))).toBe(110);
    expect(Math.round(getNoteFrequency({ string: 1, fret: 0 }))).toBe(330);
    expect(Math.round(getNoteFrequency({ string: 1, fret: 12 }))).toBe(659);
  });
});

describe('getNoteVolumeGain', () => {
  it('maps a 0-100 guitar volume to the note gain range', () => {
    expect(getNoteVolumeGain(0)).toBe(0);
    expect(getNoteVolumeGain(50)).toBeCloseTo(0.09);
    expect(getNoteVolumeGain(100)).toBeCloseTo(0.18);
  });

  it('clamps invalid guitar volume values', () => {
    expect(getNoteVolumeGain(-20)).toBe(0);
    expect(getNoteVolumeGain(150)).toBeCloseTo(0.18);
  });
});

describe('getPlayableAudioNotes', () => {
  it('skips muted tab events', () => {
    const notes = [
      {
        id: 'muted',
        trackId: 'track-ascii-guitar',
        string: 1 as const,
        fret: -1,
        startMs: 0,
        durationMs: 500,
        sourceLine: 0,
        sourceColumn: 4,
        techniques: [{ type: 'mute' as const, symbol: 'x' }],
      },
      {
        id: 'fretted',
        trackId: 'track-ascii-guitar',
        string: 1 as const,
        fret: 5,
        startMs: 650,
        durationMs: 500,
        sourceLine: 0,
        sourceColumn: 8,
      },
    ];

    expect(getPlayableAudioNotes(notes).map((note) => note.id)).toEqual(['fretted']);
  });

  it('keeps open-string notes playable', () => {
    const notes = [
      {
        id: 'open-e',
        trackId: 'track-ascii-guitar',
        string: 1 as const,
        fret: 0,
        startMs: 0,
        durationMs: 500,
        sourceLine: 0,
        sourceColumn: 4,
      },
    ];

    expect(getPlayableAudioNotes(notes).map((note) => note.id)).toEqual(['open-e']);
  });
});

describe('getNoteDurationSeconds', () => {
  it('uses the imported note duration in seconds', () => {
    expect(getNoteDurationSeconds({ durationMs: 1250 })).toBe(1.25);
  });

  it('keeps invalid durations within a playable range', () => {
    expect(getNoteDurationSeconds({ durationMs: 0 })).toBe(0.06);
    expect(getNoteDurationSeconds({ durationMs: 30_000 })).toBe(8);
  });
});

describe('getNoteStartOffsetSeconds', () => {
  it('gives each guitar string a tiny distinct attack offset', () => {
    expect(getNoteStartOffsetSeconds({ string: 1 })).toBe(0);
    expect(getNoteStartOffsetSeconds({ string: 2 })).toBe(0.003);
    expect(getNoteStartOffsetSeconds({ string: 6 })).toBe(0.015);
  });
});

describe('buildSyntheticPluckVoiceMessage', () => {
  it('lets a note that a grace note was bent into ring on at its own pitch', () => {
    const main = {
      id: 'main', trackId: 't', measure: 1, beat: 2, string: 1 as const, fret: 7, startMs: 500, durationMs: 500, sourceLine: 0, sourceColumn: 0,
      techniques: [{ type: 'bend' as const, symbol: 'b', fromFret: 5 }],
    };
    const voice = buildSyntheticPluckVoiceMessage(main, 70);
    expect(voice.isLegato).toBe(true);
    expect(voice.targetFrequency).toBeUndefined();
    // Its own bend still plays.
    const bent = buildSyntheticPluckVoiceMessage({ ...main, techniques: [...main.techniques, { type: 'bend', symbol: 'b', targetFret: 9 }] }, 70);
    expect(bent.targetFrequency! / bent.frequency).toBeCloseTo(2 ** (2 / 12));
  });

  const note = {
    id: 'note', trackId: 'track', string: 1 as const, fret: 9, startMs: 0, durationMs: 2000, sourceLine: 0, sourceColumn: 0,
  };

  it('follows an imported pitch curve instead of the usual bend', () => {
    const voice = buildSyntheticPluckVoiceMessage({
      ...note,
      techniques: [{ type: 'slide-up', symbol: '/', fromFret: 7 }, { type: 'bend', symbol: 'b', targetFret: 11 }],
      pitchCurve: [[0, 0], [0.5, 12], [1, 0]],
    }, 70);
    expect(voice.pitchCurve).toEqual([{ seconds: 0, ratio: 1 }, { seconds: 1, ratio: 2 }, { seconds: 2, ratio: 1 }]);
    expect(voice.targetFrequency).toBeUndefined();
    expect(voice.startFrequency).toBeCloseTo(getNoteFrequency({ string: 1, fret: 7 }));
  });

  it('shortens palm-muted notes without squeezing their bends', () => {
    const voice = buildSyntheticPluckVoiceMessage({
      ...note,
      techniques: [{ type: 'palm-mute', symbol: 'P.M.' }],
      pitchCurve: [[0, 0], [0.5, 12]],
    }, 70);
    expect(voice).toMatchObject({ isPalmMuted: true, durationSeconds: 0.12 });
    expect(voice.pitchCurve?.[1].seconds).toBe(1);
  });

  it('tells wide vibrato from slight vibrato', () => {
    const build = (type: 'vibrato' | 'wide-vibrato') => buildSyntheticPluckVoiceMessage({ ...note, techniques: [{ type, symbol: '~' }] }, 70);
    expect(build('vibrato')).toMatchObject({ isVibrato: true });
    expect(build('vibrato').isWideVibrato).toBeUndefined();
    expect(build('wide-vibrato')).toMatchObject({ isVibrato: true, isWideVibrato: true });
  });

  it('gives a trill from an ASCII tab a usual speed', () => {
    const voice = buildSyntheticPluckVoiceMessage({ ...note, techniques: [{ type: 'trill', symbol: 'tr', targetFret: 11 }] }, 70);
    expect(voice.pitchCurve?.slice(0, 3)).toEqual([
      { seconds: 0, ratio: 1 },
      { seconds: 0.09, ratio: 1 },
      { seconds: 0.09, ratio: 2 ** (2 / 12) },
    ]);
    expect(voice.pitchCurve?.at(-1)?.seconds).toBeLessThan(2);
    expect(voice.isTrill).toBe(true);
    expect(buildSyntheticPluckVoiceMessage(note, 70).isTrill).toBeUndefined();
  });

  it('does not treat a slide out as a slide in', () => {
    const slideOut = { ...note, techniques: [{ type: 'slide-down' as const, symbol: '\\' }] };
    expect(buildSyntheticPluckVoiceMessage(slideOut, 70).startFrequency).toBeDefined();
    expect(buildSyntheticPluckVoiceMessage({ ...slideOut, pitchCurve: [[0.75, 0], [1, -6]] }, 70).startFrequency).toBeUndefined();
  });
});

describe('createPluckedStringSamples', () => {
  it('generates a decaying plucked-string waveform with its release tail', () => {
    const samples = createPluckedStringSamples({
      frequency: 110,
      sampleRate: 44_100,
      durationSeconds: 0.5,
      noise: () => 0.75,
    });

    expect(samples).toHaveLength(33_075);
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(-1);

    const earlyEnergy = samples.slice(0, 2_000).reduce((sum, sample) => sum + Math.abs(sample), 0);
    const lateEnergy = samples.slice(-2_000).reduce((sum, sample) => sum + Math.abs(sample), 0);
    expect(lateEnergy).toBeLessThan(earlyEnergy * 0.45);
  });

  it('stops generating samples once a long note has decayed', () => {
    const samples = createPluckedStringSamples({ frequency: 110, sampleRate: 44_100, durationSeconds: 8 });
    expect(samples.length).toBeLessThan(44_100 * 4.1);
  });

  it('uses the note frequency to size the delay line', () => {
    function onePulseNoise() {
      let index = 0;
      return () => {
        index += 1;
        return index === 1 ? 1 : 0.5;
      };
    }

    const lowNote = createPluckedStringSamples({
      frequency: 82.41,
      sampleRate: 44_100,
      durationSeconds: 0.02,
      noise: onePulseNoise(),
    });
    const highNote = createPluckedStringSamples({
      frequency: 329.63,
      sampleRate: 44_100,
      durationSeconds: 0.02,
      noise: onePulseNoise(),
    });
    const firstLowEcho = lowNote.findIndex((sample, index) => index > 0 && Math.abs(sample) > 0.1);
    const firstHighEcho = highNote.findIndex((sample, index) => index > 0 && Math.abs(sample) > 0.1);

    expect(firstLowEcho).toBeGreaterThan(firstHighEcho);
  });
});

describe('createGuitarAudioEngine', () => {
  it('uses the AudioWorklet backend without generating a renderer-thread buffer', async () => {
    const postMessage = vi.fn();
    const createBuffer = vi.fn();
    const addModule = vi.fn().mockResolvedValue(undefined);
    class AudioWorkletNodeMock {
      port = { postMessage };
      connect = vi.fn();
      disconnect = vi.fn();
    }
    class AudioContextMock {
      audioWorklet = { addModule };
      createBuffer = createBuffer;
      destination = {};
      state = 'running';
      close = vi.fn();
      resume = vi.fn();
    }
    vi.stubGlobal('AudioContext', AudioContextMock);
    vi.stubGlobal('AudioWorkletNode', AudioWorkletNodeMock);

    const engine = createGuitarAudioEngine();
    engine.prepare();
    await Promise.resolve();
    await Promise.resolve();

    expect(engine.getBackend()).toBe('worklet');
    expect(addModule).toHaveBeenCalledOnce();
    expect(engine.playStep([{
      id: 'worklet-note',
      trackId: 'track-1',
      string: 1,
      fret: 5,
      startMs: 0,
      durationMs: 500,
      sourceLine: 0,
      sourceColumn: 4,
    }], 70)).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'play' }));
    expect(createBuffer).not.toHaveBeenCalled();

    engine.dispose();
  });

  it('retains buffered synthesis when AudioWorklet is unavailable', () => {
    const createBuffer = vi.fn((_channels: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    }));
    class AudioContextMock {
      createBuffer = createBuffer;
      createBufferSource = () => ({
        connect: vi.fn(),
        onended: null,
        start: vi.fn(),
        stop: vi.fn(),
      });
      createGain = () => ({
        connect: vi.fn(),
        gain: { setValueAtTime: vi.fn() },
      });
      currentTime = 0;
      destination = {};
      state = 'running';
      close = vi.fn();
      resume = vi.fn();
    }
    vi.stubGlobal('AudioContext', AudioContextMock);
    vi.stubGlobal('AudioWorkletNode', undefined);

    const engine = createGuitarAudioEngine();
    expect(engine.playStep([{
      id: 'buffered-note',
      trackId: 'track-1',
      string: 1,
      fret: 5,
      startMs: 0,
      durationMs: 60,
      sourceLine: 0,
      sourceColumn: 4,
    }], 70)).toBe(true);
    expect(engine.getBackend()).toBe('buffered');
    expect(createBuffer).toHaveBeenCalledOnce();

    engine.dispose();
  });

  it('re-initializes the AudioWorklet cleanly after dispose (StrictMode remount)', async () => {
    const addModule = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    class AudioWorkletNodeMock {
      port = { postMessage: vi.fn() };
      connect = vi.fn();
      disconnect = vi.fn();
    }
    class AudioContextMock {
      audioWorklet = { addModule };
      destination = {};
      state = 'running';
      close = close;
      resume = vi.fn().mockResolvedValue(undefined);
    }
    vi.stubGlobal('AudioContext', AudioContextMock);
    vi.stubGlobal('AudioWorkletNode', AudioWorkletNodeMock);

    const engine = createGuitarAudioEngine();
    engine.prepare();
    await Promise.resolve();
    await Promise.resolve();
    expect(engine.getBackend()).toBe('worklet');

    engine.dispose();
    expect(close).toHaveBeenCalledOnce();
    expect(engine.getBackend()).toBe('buffered');

    engine.prepare();
    await Promise.resolve();
    await Promise.resolve();
    expect(addModule).toHaveBeenCalledTimes(2);
    expect(engine.getBackend()).toBe('worklet');
    engine.dispose();
  });

  it('does not retry addModule on every note after a worklet load failure', async () => {
    const addModule = vi.fn().mockRejectedValue(new Error('Worklet load failed'));
    const createBuffer = vi.fn((_channels: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    }));
    class AudioWorkletNodeMock {
      port = { postMessage: vi.fn() };
      connect = vi.fn();
      disconnect = vi.fn();
    }
    class AudioContextMock {
      audioWorklet = { addModule };
      createBuffer = createBuffer;
      createBufferSource = () => ({
        connect: vi.fn(),
        onended: null,
        start: vi.fn(),
        stop: vi.fn(),
      });
      createGain = () => ({
        connect: vi.fn(),
        gain: { setValueAtTime: vi.fn() },
      });
      currentTime = 0;
      destination = {};
      state = 'running';
      close = vi.fn().mockResolvedValue(undefined);
      resume = vi.fn().mockResolvedValue(undefined);
    }
    vi.stubGlobal('AudioContext', AudioContextMock);
    vi.stubGlobal('AudioWorkletNode', AudioWorkletNodeMock);

    const engine = createGuitarAudioEngine();
    const note = {
      id: 'retry-note',
      trackId: 'track-1',
      string: 1 as const,
      fret: 5,
      startMs: 0,
      durationMs: 60,
      sourceLine: 0,
      sourceColumn: 4,
    };

    engine.playStep([note], 70);
    await Promise.resolve();
    await Promise.resolve();
    engine.playStep([note], 70);
    engine.playStep([note], 70);

    expect(addModule).toHaveBeenCalledOnce();
    expect(engine.getBackend()).toBe('buffered');
    engine.dispose();
  });
});
