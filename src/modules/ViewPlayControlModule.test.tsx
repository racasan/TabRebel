import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackEngineState } from '../playback/playbackEngine';
import { ViewPlayControlModule } from './ViewPlayControlModule';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function playbackState(): PlaybackEngineState {
  const action = vi.fn();
  return {
    activeNotes: [],
    completedLoopCount: 0,
    countInRemaining: 0,
    currentStepIndex: 2,
    isCountingIn: false,
    isLoopEnabled: false,
    isPlaying: false,
    playbackRate: 1,
    transportRevision: 0,
    play: action,
    playRange: action,
    pause: action,
    releaseRange: action,
    restart: action,
    seek: action,
    setPlaybackRate: action,
    stepBackward: action,
    stepForward: action,
    steps: Array.from({ length: 5 }, (_, index) => ({
      id: `step-${index}`,
      notes: [],
      startMs: index * 500,
    })),
    stop: action,
    getUpcomingSteps: () => [],
    subscribeToStepStart: () => () => undefined,
    toggleLoop: action,
  };
}

describe('ViewPlayControlModule playback position', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('places the Practice position above the controls on the left side of the toolbar', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(
      <ViewPlayControlModule
        displayControl={<div data-testid="display-control">B G T</div>}
        isMetronomeEnabled
        isSoundEnabled
        metronomeClock={{
          audible: false,
          beatsPerMeasure: 4,
          resetKey: 0,
          running: false,
          tempo: 120,
        }}
        playback={playbackState()}
        positionDisplay="toolbar"
        onToggleMetronome={vi.fn()}
        onToggleSound={vi.fn()}
      />,
    ));

    expect(
      container.querySelector('.playback-progress > .playback-position')?.textContent,
    ).toBe('3 / 5');
    expect(container.querySelector('.playback-progress > .playback-slider')).not.toBeNull();
    expect(container.querySelector('.step-controls > span')).toBeNull();
    expect(container.querySelector('.step-controls > .playback-slider')).toBeNull();
    expect(
      container.querySelector('.player-toolbar > .toolbar-display-control > [data-testid="display-control"]'),
    ).not.toBeNull();
    expect(container.querySelector('.player-toolbar')?.classList.contains('has-display-control')).toBe(true);

    act(() => root.unmount());
  });

  it('updates only the metronome control when its beat advances', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    let tabDisplayRenderCount = 0;

    function LargeTabDisplayProbe() {
      tabDisplayRenderCount += 1;
      return <div data-testid="large-tab-display" />;
    }

    act(() => root.render(
      <>
        <ViewPlayControlModule
          isMetronomeEnabled
          isSoundEnabled
          metronomeClock={{
            audible: true,
            beatsPerMeasure: 4,
            resetKey: 0,
            running: true,
            tempo: 120,
          }}
          playback={playbackState()}
          onToggleMetronome={vi.fn()}
          onToggleSound={vi.fn()}
        />
        <LargeTabDisplayProbe />
      </>,
    ));

    expect(container.querySelector('.beat-indicator')?.getAttribute('aria-label')).toBe('Beat 1 of 4');
    expect(tabDisplayRenderCount).toBe(1);

    act(() => vi.advanceTimersByTime(500));

    expect(container.querySelector('.beat-indicator')?.getAttribute('aria-label')).toBe('Beat 2 of 4');
    expect(tabDisplayRenderCount).toBe(1);

    act(() => root.unmount());
  });

  it('keeps silent beat activity out of the control and tab display renders', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    let tabDisplayRenderCount = 0;

    function LargeTabDisplayProbe() {
      tabDisplayRenderCount += 1;
      return <div data-testid="large-tab-display" />;
    }

    act(() => root.render(
      <>
        <ViewPlayControlModule
          isMetronomeEnabled={false}
          isSoundEnabled
          metronomeClock={{
            audible: false,
            beatsPerMeasure: 4,
            resetKey: 0,
            running: true,
            tempo: 120,
          }}
          playback={playbackState()}
          onToggleMetronome={vi.fn()}
          onToggleSound={vi.fn()}
        />
        <LargeTabDisplayProbe />
      </>,
    ));

    expect(container.querySelector('.beat-indicator')?.getAttribute('aria-label')).toBe('Beat 1 of 4');
    expect(tabDisplayRenderCount).toBe(1);

    act(() => vi.advanceTimersByTime(1_500));

    expect(container.querySelector('.beat-indicator')?.getAttribute('aria-label')).toBe('Beat 1 of 4');
    expect(tabDisplayRenderCount).toBe(1);

    act(() => root.unmount());
  });
});
