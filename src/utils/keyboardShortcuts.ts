import { useEffect, useRef } from 'react';
import type { TinyLoopBoundary } from '../practice/tinyLoops';

export interface PlaybackKeyboardShortcuts {
  enabled: boolean;
  hasSteps: boolean;
  isPlaying: boolean;
  onPause: () => void;
  onPlay: () => void;
  onRestart: () => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onToggleMetronome: () => void;
  onSetLoopBoundary?: (boundary: TinyLoopBoundary) => void;
}

export function isKeyboardShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

export function usePlaybackKeyboardShortcuts({
  enabled,
  hasSteps,
  isPlaying,
  onPause,
  onPlay,
  onRestart,
  onStepBackward,
  onStepForward,
  onToggleMetronome,
  onSetLoopBoundary,
}: PlaybackKeyboardShortcuts): void {
  const shortcutsRef = useRef<PlaybackKeyboardShortcuts>({
    enabled,
    hasSteps,
    isPlaying,
    onPause,
    onPlay,
    onRestart,
    onStepBackward,
    onStepForward,
    onToggleMetronome,
    onSetLoopBoundary,
  });
  shortcutsRef.current = {
    enabled,
    hasSteps,
    isPlaying,
    onPause,
    onPlay,
    onRestart,
    onStepBackward,
    onStepForward,
    onToggleMetronome,
    onSetLoopBoundary,
  };

  useEffect(() => {
    if (!enabled) return undefined;

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isKeyboardShortcutTarget(event.target)) return;
      const shortcuts = shortcutsRef.current;
      if (!shortcuts.hasSteps) return;

      if (event.code === 'KeyM') {
        event.preventDefault();
        shortcuts.onToggleMetronome();
        return;
      }

      switch (event.code) {
        case 'Space':
          event.preventDefault();
          if (shortcuts.isPlaying) shortcuts.onPause();
          else shortcuts.onPlay();
          break;
        case 'ArrowLeft':
          event.preventDefault();
          shortcuts.onStepBackward();
          break;
        case 'ArrowRight':
          event.preventDefault();
          shortcuts.onStepForward();
          break;
        case 'KeyR':
          event.preventDefault();
          shortcuts.onRestart();
          break;
        case 'BracketLeft':
          if (!shortcuts.onSetLoopBoundary) return;
          event.preventDefault();
          shortcuts.onSetLoopBoundary('start');
          break;
        case 'BracketRight':
          if (!shortcuts.onSetLoopBoundary) return;
          event.preventDefault();
          shortcuts.onSetLoopBoundary('end');
          break;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}
