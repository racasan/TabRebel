import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isKeyboardShortcutTarget,
  usePlaybackKeyboardShortcuts,
  type PlaybackKeyboardShortcuts,
} from './keyboardShortcuts';

function ShortcutHarness(props: PlaybackKeyboardShortcuts) {
  usePlaybackKeyboardShortcuts(props);
  return <input aria-label="Tempo input" />;
}

function press(code: string, target: Window | HTMLElement = window): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code });
  act(() => target.dispatchEvent(event));
  return event;
}

describe('playback keyboard shortcuts', () => {
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    container?.remove();
    container = null;
  });

  it('maps transport, metronome, and loop-boundary keys', () => {
    const callbacks = {
      onPause: vi.fn(),
      onPlay: vi.fn(),
      onRestart: vi.fn(),
      onStepBackward: vi.fn(),
      onStepForward: vi.fn(),
      onToggleMetronome: vi.fn(),
      onSetLoopBoundary: vi.fn(),
    };
    container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(
      <ShortcutHarness enabled hasSteps isPlaying={false} {...callbacks} />,
    ));

    expect(press('Space').defaultPrevented).toBe(true);
    press('ArrowLeft');
    press('ArrowRight');
    press('KeyR');
    press('KeyM');
    press('BracketLeft');
    press('BracketRight');

    expect(callbacks.onPlay).toHaveBeenCalledOnce();
    expect(callbacks.onPause).not.toHaveBeenCalled();
    expect(callbacks.onStepBackward).toHaveBeenCalledOnce();
    expect(callbacks.onStepForward).toHaveBeenCalledOnce();
    expect(callbacks.onRestart).toHaveBeenCalledOnce();
    expect(callbacks.onToggleMetronome).toHaveBeenCalledOnce();
    expect(callbacks.onSetLoopBoundary).toHaveBeenNthCalledWith(1, 'start');
    expect(callbacks.onSetLoopBoundary).toHaveBeenNthCalledWith(2, 'end');

    act(() => root.unmount());
  });

  it('pauses with Space while playing and ignores shortcuts in editable controls', () => {
    const onPause = vi.fn();
    const onPlay = vi.fn();
    const onToggleMetronome = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(
      <ShortcutHarness
        enabled
        hasSteps
        isPlaying
        onPause={onPause}
        onPlay={onPlay}
        onRestart={vi.fn()}
        onStepBackward={vi.fn()}
        onStepForward={vi.fn()}
        onToggleMetronome={onToggleMetronome}
      />,
    ));

    press('Space');
    const input = container.querySelector('input');
    if (!input) throw new Error('Shortcut test input did not render.');
    press('Space', input);
    press('KeyM', input);

    expect(onPause).toHaveBeenCalledOnce();
    expect(onPlay).not.toHaveBeenCalled();
    expect(onToggleMetronome).not.toHaveBeenCalled();
    expect(isKeyboardShortcutTarget(input)).toBe(true);

    act(() => root.unmount());
  });

  it('stays inactive when there are no playback steps', () => {
    const onPlay = vi.fn();
    const onToggleMetronome = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(
      <ShortcutHarness
        enabled
        hasSteps={false}
        isPlaying={false}
        onPause={vi.fn()}
        onPlay={onPlay}
        onRestart={vi.fn()}
        onStepBackward={vi.fn()}
        onStepForward={vi.fn()}
        onToggleMetronome={onToggleMetronome}
      />,
    ));

    press('Space');
    press('KeyM');
    expect(onPlay).not.toHaveBeenCalled();
    expect(onToggleMetronome).not.toHaveBeenCalled();

    act(() => root.unmount());
  });

  it('keeps one listener for equivalent renders and removes it on unmount', () => {
    const addEventListener = vi.spyOn(window, 'addEventListener');
    const removeEventListener = vi.spyOn(window, 'removeEventListener');
    const callbacks = {
      onPause: vi.fn(),
      onPlay: vi.fn(),
      onRestart: vi.fn(),
      onStepBackward: vi.fn(),
      onStepForward: vi.fn(),
      onToggleMetronome: vi.fn(),
    };
    container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(
      <ShortcutHarness enabled hasSteps isPlaying={false} {...callbacks} />,
    ));
    const latestOnPause = vi.fn();
    act(() => root.render(
      <ShortcutHarness
        enabled
        hasSteps
        isPlaying
        {...callbacks}
        onPause={latestOnPause}
      />,
    ));

    expect(addEventListener.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
    press('Space');
    expect(latestOnPause).toHaveBeenCalledOnce();
    expect(callbacks.onPause).not.toHaveBeenCalled();

    act(() => root.unmount());

    expect(removeEventListener.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
    addEventListener.mockRestore();
    removeEventListener.mockRestore();
  });
});
