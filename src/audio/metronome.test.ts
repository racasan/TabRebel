import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getMetronomeBeatDurationMs,
  getMetronomeVolumeGain,
  getNextMetronomeBeat,
  getTempoAtStep,
  getTimeSignatureForMeasure,
  shouldPlayMetronome,
  useMetronomeClock,
} from './metronome';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('getTempoAtStep', () => {
  const step = (startMs: number) => ({ id: `step-${startMs}`, startMs, notes: [] });
  const tab = {
    tempo: { bpm: 120, source: 'imported' as const },
    tempoChanges: [{ startMs: 0, bpm: 120 }, { startMs: 1000, bpm: 60 }],
  };

  it('follows tempo changes in the song', () => {
    expect(getTempoAtStep(tab, step(500), 120)).toBe(120);
    expect(getTempoAtStep(tab, step(1000), 120)).toBe(60);
  });

  it('scales tempo changes with the practice tempo', () => {
    expect(getTempoAtStep(tab, step(1000), 90)).toBe(45);
  });

  it('uses the practice tempo when the song has no tempo changes', () => {
    expect(getTempoAtStep({ tempo: tab.tempo }, step(1000), 90)).toBe(90);
    expect(getTempoAtStep(null, undefined, 90)).toBe(90);
  });
});

describe('shouldPlayMetronome', () => {
  it('requires metronome to be enabled and playback to be running', () => {
    expect(shouldPlayMetronome({ metronomeEnabled: false, playbackRunning: true })).toBe(false);
    expect(shouldPlayMetronome({ metronomeEnabled: true, playbackRunning: false })).toBe(false);
    expect(shouldPlayMetronome({ metronomeEnabled: true, playbackRunning: true })).toBe(true);
  });
});

describe('metronome beat timing', () => {
  it('uses the tempo and time-signature denominator for an independent beat interval', () => {
    expect(getMetronomeBeatDurationMs(120, 4)).toBe(500);
    expect(getMetronomeBeatDurationMs(120, 8)).toBe(250);
    expect(getMetronomeBeatDurationMs(60, 2)).toBe(2000);
  });

  it('wraps according to the active time-signature numerator', () => {
    expect(getNextMetronomeBeat(1, 3)).toBe(2);
    expect(getNextMetronomeBeat(2, 3)).toBe(3);
    expect(getNextMetronomeBeat(3, 3)).toBe(1);
  });

  it('resolves the most recent time-signature change for a measure', () => {
    const signatures = [
      { measure: 1, numerator: 4, denominator: 4 },
      { measure: 5, numerator: 3, denominator: 4 },
      { measure: 9, numerator: 6, denominator: 8 },
    ];

    expect(getTimeSignatureForMeasure(signatures, 1)).toEqual(signatures[0]);
    expect(getTimeSignatureForMeasure(signatures, 7)).toEqual(signatures[1]);
    expect(getTimeSignatureForMeasure(signatures, 12)).toEqual(signatures[2]);
    expect(getTimeSignatureForMeasure(undefined, 2)).toEqual({
      measure: 1,
      numerator: 4,
      denominator: 4,
    });
    expect(getTimeSignatureForMeasure([...signatures].reverse(), 7)).toEqual(signatures[1]);
  });
});

describe('useMetronomeClock', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('advances on its own beat timer and resets only for a transport event', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    function Harness({ resetKey }: { resetKey: number }) {
      const beat = useMetronomeClock({
        audible: true,
        beatsPerMeasure: 3,
        resetKey,
        running: true,
        tempo: 120,
      });
      return createElement('output', null, `${beat.beatNumber}/${beat.beatsPerMeasure}`);
    }

    act(() => root.render(createElement(Harness, { resetKey: 0 })));
    expect(container.textContent).toBe('1/3');

    act(() => vi.advanceTimersByTime(500));
    expect(container.textContent).toBe('2/3');
    act(() => vi.advanceTimersByTime(500));
    expect(container.textContent).toBe('3/3');
    act(() => vi.advanceTimersByTime(500));
    expect(container.textContent).toBe('1/3');

    act(() => root.render(createElement(Harness, { resetKey: 1 })));
    expect(container.textContent).toBe('1/3');
    act(() => root.unmount());
  });

  it('preserves its phase while inaudible and waits for the next beat after re-enabling', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    function Harness({ audible }: { audible: boolean }) {
      const beat = useMetronomeClock({
        audible,
        beatsPerMeasure: 4,
        resetKey: 0,
        running: true,
        tempo: 120,
      });
      return createElement('output', null, `${beat.beatNumber}/${beat.beatsPerMeasure}`);
    }

    act(() => root.render(createElement(Harness, { audible: true })));
    expect(container.textContent).toBe('1/4');

    act(() => vi.advanceTimersByTime(250));
    act(() => root.render(createElement(Harness, { audible: false })));
    act(() => vi.advanceTimersByTime(500));
    expect(container.textContent).toBe('1/4');

    act(() => root.render(createElement(Harness, { audible: true })));
    expect(container.textContent).toBe('2/4');
    act(() => vi.advanceTimersByTime(249));
    expect(container.textContent).toBe('2/4');
    act(() => vi.advanceTimersByTime(1));
    expect(container.textContent).toBe('3/4');

    act(() => root.unmount());
  });

  it('suppresses clicks while inaudible without creating an immediate click when re-enabled', () => {
    vi.useFakeTimers();
    const clickStart = vi.fn();
    const restoreAudioContext = installAudioContextMock(clickStart);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    function Harness({ audible }: { audible: boolean }) {
      useMetronomeClock({
        audible,
        beatsPerMeasure: 4,
        resetKey: 0,
        running: true,
        tempo: 120,
      });
      return null;
    }

    try {
      act(() => root.render(createElement(Harness, { audible: true })));
      expect(clickStart).toHaveBeenCalledTimes(1);

      act(() => vi.advanceTimersByTime(250));
      act(() => root.render(createElement(Harness, { audible: false })));
      act(() => vi.advanceTimersByTime(500));
      expect(clickStart).toHaveBeenCalledTimes(1);

      act(() => root.render(createElement(Harness, { audible: true })));
      expect(clickStart).toHaveBeenCalledTimes(1);
      act(() => vi.advanceTimersByTime(249));
      expect(clickStart).toHaveBeenCalledTimes(2);
      expect(clickStart.mock.calls[1]?.[0]).toBeGreaterThan(0);
      act(() => vi.advanceTimersByTime(1));
      expect(clickStart).toHaveBeenCalledTimes(2);

      act(() => root.render(createElement(Harness, { audible: false })));
      act(() => vi.advanceTimersByTime(1_000));
      act(() => root.render(createElement(Harness, { audible: true })));
      expect(clickStart).toHaveBeenCalledTimes(2);
      act(() => vi.advanceTimersByTime(500));
      expect(clickStart).toHaveBeenCalledTimes(3);
    } finally {
      act(() => root.unmount());
      container.remove();
      restoreAudioContext();
    }
  });

  it('resets normally for pause, resume, tempo, meter, and transport changes', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    interface HarnessProps {
      beatsPerMeasure: number;
      resetKey: number;
      running: boolean;
      tempo: number;
    }

    function Harness({
      beatsPerMeasure,
      resetKey,
      running,
      tempo,
    }: HarnessProps) {
      const beat = useMetronomeClock({
        audible: true,
        beatsPerMeasure,
        resetKey,
        running,
        tempo,
      });
      return createElement('output', null, `${beat.beatNumber}/${beat.beatsPerMeasure}`);
    }

    const renderHarness = (props: HarnessProps) => {
      act(() => root.render(createElement(Harness, props)));
    };

    renderHarness({ beatsPerMeasure: 4, resetKey: 0, running: true, tempo: 120 });
    act(() => vi.advanceTimersByTime(500));
    expect(container.textContent).toBe('2/4');

    renderHarness({ beatsPerMeasure: 4, resetKey: 0, running: false, tempo: 120 });
    expect(container.textContent).toBe('1/4');
    renderHarness({ beatsPerMeasure: 4, resetKey: 0, running: true, tempo: 120 });
    expect(container.textContent).toBe('1/4');

    act(() => vi.advanceTimersByTime(500));
    renderHarness({ beatsPerMeasure: 4, resetKey: 0, running: true, tempo: 60 });
    expect(container.textContent).toBe('1/4');
    act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toBe('2/4');

    renderHarness({ beatsPerMeasure: 3, resetKey: 0, running: true, tempo: 60 });
    expect(container.textContent).toBe('1/3');
    act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toBe('2/3');

    renderHarness({ beatsPerMeasure: 3, resetKey: 1, running: true, tempo: 60 });
    expect(container.textContent).toBe('1/3');

    act(() => root.unmount());
  });

  it('keeps running when a count-in hands off to silent playback', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    function Harness({ audible }: { audible: boolean }) {
      const beat = useMetronomeClock({
        audible,
        beatsPerMeasure: 4,
        resetKey: 0,
        running: true,
        tempo: 120,
      });
      return createElement('output', null, `${beat.beatNumber}/${beat.beatsPerMeasure}`);
    }

    act(() => root.render(createElement(Harness, { audible: true })));
    act(() => vi.advanceTimersByTime(500));
    expect(container.textContent).toBe('2/4');

    act(() => root.render(createElement(Harness, { audible: false })));
    act(() => vi.advanceTimersByTime(500));
    expect(container.textContent).toBe('2/4');

    act(() => root.render(createElement(Harness, { audible: true })));
    expect(container.textContent).toBe('3/4');

    act(() => root.unmount());
  });

  it('closes its AudioContext when unmounted', () => {
    vi.useFakeTimers();
    const closeSpy = vi.fn().mockResolvedValue(undefined);
    const restoreAudioContext = installAudioContextMock(vi.fn(), closeSpy);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    function Harness() {
      useMetronomeClock({
        audible: true,
        beatsPerMeasure: 4,
        resetKey: 0,
        running: true,
        tempo: 120,
      });
      return null;
    }

    try {
      act(() => root.render(createElement(Harness)));
      act(() => root.unmount());
      expect(closeSpy).toHaveBeenCalledOnce();
    } finally {
      container.remove();
      restoreAudioContext();
    }
  });

});

function installAudioContextMock(
  onOscillatorStart: (scheduledTime?: number) => void,
  onClose: () => Promise<void> = vi.fn().mockResolvedValue(undefined),
): () => void {
  const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');

  class MockAudioContext {
    currentTime = 0;
    destination = {};
    state: AudioContextState = 'running';

    createGain() {
      return {
        connect: vi.fn(),
        gain: {
          exponentialRampToValueAtTime: vi.fn(),
          setValueAtTime: vi.fn(),
        },
      };
    }

    createOscillator() {
      return {
        connect: vi.fn(),
        frequency: { setValueAtTime: vi.fn() },
        start: (scheduledTime?: number) => onOscillatorStart(scheduledTime),
        stop: vi.fn(),
        type: 'sine',
      };
    }

    close = onClose;
    resume = vi.fn().mockResolvedValue(undefined);
  }

  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    value: MockAudioContext as unknown as typeof AudioContext,
  });

  return () => {
    if (originalDescriptor) {
      Object.defineProperty(window, 'AudioContext', originalDescriptor);
    } else {
      delete (window as Window & { AudioContext?: typeof AudioContext }).AudioContext;
    }
  };
}

describe('getMetronomeVolumeGain', () => {
  it('maps a 0-100 metronome volume to accented and weak click gains', () => {
    expect(getMetronomeVolumeGain(0, 'strong')).toBe(0);
    expect(getMetronomeVolumeGain(50, 'strong')).toBeCloseTo(0.06);
    expect(getMetronomeVolumeGain(50, 'weak')).toBeCloseTo(0.0375);
    expect(getMetronomeVolumeGain(100, 'strong')).toBeCloseTo(0.12);
    expect(getMetronomeVolumeGain(100, 'weak')).toBeCloseTo(0.075);
  });

  it('clamps invalid metronome volume values', () => {
    expect(getMetronomeVolumeGain(-10, 'weak')).toBe(0);
    expect(getMetronomeVolumeGain(200, 'strong')).toBeCloseTo(0.12);
  });
});
