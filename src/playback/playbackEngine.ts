import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TabNoteEvent, TabPlayOrder } from '../types/tab';

export interface PlaybackStep {
  id: string;
  startMs: number;
  notes: TabNoteEvent[];
  /** Time until the next step, when the source specifies real note timing. */
  durationMs?: number;
}

/**
 * 'written' follows the note start times, including rests and overlapping notes.
 * 'stepped' plays each step for its longest note, for ASCII tabs that have no rhythm.
 */
export type PlaybackTiming = 'stepped' | 'written';

/** One step as it is played, when repeats play some steps more than once. */
export interface PlayedStep {
  stepIndex: number;
  /** Time until the next played step. Left out when the step plays for its own length. */
  durationMs?: number;
}

export interface PlaybackLoopRange {
  startStepIndex: number;
  endStepIndex: number;
}

export type PlaybackStepReason =
  | 'count-in-complete'
  | 'natural'
  | 'play'
  | 'range'
  | 'restart'
  | 'seek';

export interface PlaybackStepEvent {
  notes: TabNoteEvent[];
  reason: PlaybackStepReason;
  stepIndex: number;
}

export type PlaybackStepListener = (event: PlaybackStepEvent) => void;

export interface PlaybackEngineState {
  activeNotes: TabNoteEvent[];
  completedLoopCount: number;
  countInRemaining: number;
  currentStepIndex: number;
  isLoopEnabled: boolean;
  isPlaying: boolean;
  isCountingIn: boolean;
  playbackRate: number;
  transportRevision: number;
  play: () => void;
  playRange: (
    range: PlaybackLoopRange,
    countInBeats?: number,
    playbackRate?: number,
    countInBeatUnit?: number,
  ) => void;
  pause: () => void;
  restart: (resetLoopRange?: boolean) => void;
  seek: (stepIndex: number) => void;
  setPlaybackRate: (playbackRate: number) => void;
  stop: () => void;
  stepBackward: () => void;
  stepForward: () => void;
  steps: PlaybackStep[];
  /** The next steps to be heard, following repeats unless a loop range is playing. */
  getUpcomingSteps: (count: number) => PlaybackStep[];
  subscribeToStepStart: (listener: PlaybackStepListener) => () => void;
  toggleLoop: () => void;
  /** Stops and leaves the current loop range, if there is one. */
  releaseRange: () => void;
}

export function buildPlaybackSteps(
  notes: TabNoteEvent[],
  timing: PlaybackTiming = 'stepped',
): PlaybackStep[] {
  const sortedNotes = [...notes].sort((a, b) => a.startMs - b.startMs || a.string - b.string);
  const groups = new Map<number, TabNoteEvent[]>();

  sortedNotes.forEach((note) => {
    const group = groups.get(note.startMs) ?? [];
    group.push(note);
    groups.set(note.startMs, group);
  });

  return Array.from(groups.entries())
    .map(([startMs, group], index, entries) => {
      const nextStartMs = entries[index + 1]?.[0];
      return {
        id: `step-${index}-${startMs}`,
        startMs,
        notes: group.sort((a, b) => a.string - b.string || a.fret - b.fret),
        ...(timing === 'written' && nextStartMs !== undefined
          ? { durationMs: nextStartMs - startMs }
          : {}),
      };
    });
}

/** Lists every step in the order it is heard, with rests kept across each jump. */
export function buildPlayedSteps(steps: PlaybackStep[], playOrder: TabPlayOrder): PlayedStep[] {
  const stepIndexesByMeasure = new Map<number, number[]>();
  steps.forEach((step, stepIndex) => {
    const measure = step.notes[0]?.measure;
    if (measure === undefined) return;
    const stepIndexes = stepIndexesByMeasure.get(measure);
    if (stepIndexes) stepIndexes.push(stepIndex);
    else stepIndexesByMeasure.set(measure, [stepIndex]);
  });

  const { measures, measureStartsMs } = playOrder;
  if (!measureStartsMs) {
    return measures.flatMap((measure) => stepIndexesByMeasure.get(measure) ?? []).map((stepIndex) => ({ stepIndex }));
  }

  const played: Array<{ stepIndex: number; startMs: number; barEndMs: number }> = [];
  let barStartMs = 0;
  measures.forEach((measure) => {
    const writtenStartMs = measureStartsMs[measure - 1];
    const barEndMs = barStartMs + measureStartsMs[measure] - writtenStartMs;
    stepIndexesByMeasure.get(measure)?.forEach((stepIndex) => {
      played.push({ stepIndex, startMs: barStartMs + steps[stepIndex].startMs - writtenStartMs, barEndMs });
    });
    barStartMs = barEndMs;
  });

  // Grace notes can start just before their bar.
  played.sort((a, b) => a.startMs - b.startMs);
  return played.map(({ stepIndex, startMs, barEndMs }, index) => ({
    stepIndex,
    durationMs: (played[index + 1]?.startMs ?? barEndMs) - startMs,
  }));
}

export function getPlaybackStepIntervalMs(tempo: number): number {
  const safeTempo = Math.min(260, Math.max(30, Math.round(tempo)));
  return Math.round(60_000 / safeTempo);
}

export function getCountInStepDurationMs(tempo: number, beatUnit = 4): number {
  const safeBeatUnit = [1, 2, 4, 8, 16, 32].includes(beatUnit) ? beatUnit : 4;
  return Math.round(getPlaybackStepIntervalMs(tempo) * (4 / safeBeatUnit));
}

export function getPlaybackStepDurationMs(step: PlaybackStep | undefined, tempo: number, playbackRate = 1): number {
  const rate = clampPlaybackRate(playbackRate);
  if (step?.durationMs !== undefined) return step.durationMs / rate;

  const noteDurations = step?.notes
    .map((note) => note.durationMs)
    .filter((duration) => Number.isFinite(duration) && duration > 0) ?? [];

  const durationMs = noteDurations.length === 0 ? getPlaybackStepIntervalMs(tempo) : Math.max(...noteDurations);
  return durationMs / rate;
}

export function clampPlaybackStep(stepIndex: number, stepCount: number): number {
  if (stepCount <= 0) return 0;
  return Math.min(stepCount - 1, Math.max(0, stepIndex));
}

export function clampCountInBeats(beats: number): number {
  return Math.min(128, Math.max(1, Math.round(Number.isFinite(beats) ? beats : 1)));
}

export function clampPlaybackRate(playbackRate: number): number {
  return Math.min(2, Math.max(0.25, Number.isFinite(playbackRate) ? playbackRate : 1));
}

export function getAbsoluteTimerDelayMs(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.round(deadlineMs - nowMs));
}

export function getFollowingPlaybackDeadlineMs({
  previousDeadlineMs,
  nextDurationMs,
  nowMs,
}: {
  previousDeadlineMs: number;
  nextDurationMs: number;
  nowMs: number;
}): number {
  const safeDuration = Math.max(1, nextDurationMs);
  const absoluteDeadline = previousDeadlineMs + safeDuration;
  return absoluteDeadline <= nowMs - safeDuration
    ? nowMs + safeDuration
    : absoluteDeadline;
}

export function getNextPlaybackStep({
  currentStepIndex,
  stepCount,
  loopEnabled,
  loopRange,
}: {
  currentStepIndex: number;
  stepCount: number;
  loopEnabled: boolean;
  loopRange?: PlaybackLoopRange | null;
}): { didCompleteLoop: boolean; nextStepIndex: number; shouldContinuePlaying: boolean } {
  if (stepCount <= 0) {
    return { didCompleteLoop: false, nextStepIndex: 0, shouldContinuePlaying: false };
  }

  const rangeStart = loopRange ? clampPlaybackStep(loopRange.startStepIndex, stepCount) : 0;
  const rangeEnd = loopRange ? clampPlaybackStep(loopRange.endStepIndex, stepCount) : stepCount - 1;
  const startStepIndex = Math.min(rangeStart, rangeEnd);
  const endStepIndex = Math.max(rangeStart, rangeEnd);

  if (currentStepIndex >= endStepIndex) {
    return loopEnabled
      ? { didCompleteLoop: true, nextStepIndex: startStepIndex, shouldContinuePlaying: true }
      : {
          didCompleteLoop: false,
          nextStepIndex: clampPlaybackStep(currentStepIndex, stepCount),
          shouldContinuePlaying: false,
        };
  }

  return {
    didCompleteLoop: false,
    nextStepIndex: currentStepIndex + 1,
    shouldContinuePlaying: true,
  };
}

function findPlayedPosition(playedSteps: PlayedStep[], stepIndex: number): number | null {
  const position = playedSteps.findIndex((played) => played.stepIndex === stepIndex);
  return position === -1 ? null : position;
}

export function usePlaybackEngine(
  notes: TabNoteEvent[],
  tempo: number,
  timing: PlaybackTiming = 'stepped',
  playOrder?: TabPlayOrder,
): PlaybackEngineState {
  const steps = useMemo(() => buildPlaybackSteps(notes, timing), [notes, timing]);
  const playedSteps = useMemo(
    () => (playOrder ? buildPlayedSteps(steps, playOrder) : []),
    [playOrder, steps],
  );
  const stepListenersRef = useRef(new Set<PlaybackStepListener>());
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  // Which pass of a repeat is playing. Null means the first time the current step is heard.
  const [playedPosition, setPlayedPosition] = useState<number | null>(null);
  // Changes on every advance, so a step that follows itself still gets a new timer.
  const [advanceCount, setAdvanceCount] = useState(0);
  const [isLoopEnabled, setIsLoopEnabled] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isCountingIn, setIsCountingIn] = useState(false);
  const [countInRemaining, setCountInRemaining] = useState(0);
  const [completedLoopCount, setCompletedLoopCount] = useState(0);
  const [loopRange, setLoopRange] = useState<PlaybackLoopRange | null>(null);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [countInBeatUnit, setCountInBeatUnit] = useState(4);
  const [transportRevision, setTransportRevision] = useState(0);
  const currentStepIndexRef = useRef(currentStepIndex);
  const isPlayingRef = useRef(isPlaying);
  const loopRangeRef = useRef(loopRange);
  const playbackDeadlineRef = useRef<number | null>(null);
  const playbackDeadlineStepRef = useRef<number | null>(null);
  const playbackTimingKeyRef = useRef('');
  const countInDeadlineRef = useRef<number | null>(null);
  const isLoopEnabledRef = useRef(isLoopEnabled);
  const loopEnabledBeforeRangeRef = useRef(false);
  const hasReachedEndRef = useRef(false);
  currentStepIndexRef.current = currentStepIndex;
  isPlayingRef.current = isPlaying;
  loopRangeRef.current = loopRange;
  isLoopEnabledRef.current = isLoopEnabled;
  const activePlayedPosition = useMemo(() => {
    if (loopRange) return null;
    if (playedPosition !== null && playedSteps[playedPosition]?.stepIndex === currentStepIndex) {
      return playedPosition;
    }
    return findPlayedPosition(playedSteps, currentStepIndex);
  }, [currentStepIndex, loopRange, playedPosition, playedSteps]);
  const emitStepStart = useCallback((stepIndex: number, reason: PlaybackStepReason) => {
    const safeStepIndex = clampPlaybackStep(stepIndex, steps.length);
    const step = steps[safeStepIndex];
    if (!step) return;
    const event: PlaybackStepEvent = {
      notes: step.notes,
      reason,
      stepIndex: safeStepIndex,
    };
    stepListenersRef.current.forEach((listener) => listener(event));
  }, [steps]);
  const subscribeToStepStart = useCallback((listener: PlaybackStepListener) => {
    stepListenersRef.current.add(listener);
    return () => {
      stepListenersRef.current.delete(listener);
    };
  }, []);
  const invalidatePlaybackClock = useCallback(() => {
    playbackDeadlineRef.current = null;
    playbackDeadlineStepRef.current = null;
    playbackTimingKeyRef.current = '';
    countInDeadlineRef.current = null;
  }, []);
  const cancelCountIn = useCallback(() => {
    setCountInRemaining(0);
    setIsCountingIn(false);
  }, []);
  // A range always loops, so leaving it restores the loop setting from before it started.
  const clearLoopRange = useCallback(() => {
    if (loopRangeRef.current === null) return;
    loopRangeRef.current = null;
    setLoopRange(null);
    setIsLoopEnabled(loopEnabledBeforeRangeRef.current);
  }, []);

  useEffect(() => {
    setCurrentStepIndex((index) => clampPlaybackStep(index, steps.length));
    if (steps.length === 0) setIsPlaying(false);
  }, [steps.length]);

  useEffect(() => {
    if (!isPlaying || steps.length === 0) {
      playbackDeadlineRef.current = null;
      playbackDeadlineStepRef.current = null;
      playbackTimingKeyRef.current = '';
      return undefined;
    }

    const nowMs = performance.now();
    const getDurationMs = (stepIndex: number, position: number | null) => {
      const playedMs = position === null ? undefined : playedSteps[position].durationMs;
      return playedMs === undefined
        ? getPlaybackStepDurationMs(steps[stepIndex], tempo, playbackRate)
        : playedMs / clampPlaybackRate(playbackRate);
    };
    const durationMs = getDurationMs(currentStepIndex, activePlayedPosition);
    const timingKey = `${tempo}:${playbackRate}`;
    if (
      playbackDeadlineRef.current === null ||
      playbackDeadlineStepRef.current !== currentStepIndex ||
      playbackTimingKeyRef.current !== timingKey
    ) {
      playbackDeadlineRef.current = nowMs + durationMs;
      playbackDeadlineStepRef.current = currentStepIndex;
      playbackTimingKeyRef.current = timingKey;
    }
    const currentDeadlineMs = playbackDeadlineRef.current;

    const timeout = window.setTimeout(() => {
      const next = getNextPlaybackStep({
        currentStepIndex: activePlayedPosition ?? currentStepIndex,
        stepCount: activePlayedPosition === null ? steps.length : playedSteps.length,
        loopEnabled: isLoopEnabled,
        loopRange,
      });
      // A bar that is never played has no position, so playback runs on until one that is.
      const nextStepIndex = activePlayedPosition === null
        ? next.nextStepIndex
        : playedSteps[next.nextStepIndex].stepIndex;
      const nextPosition = activePlayedPosition === null
        ? (loopRange ? null : findPlayedPosition(playedSteps, nextStepIndex))
        : next.nextStepIndex;
      if (next.didCompleteLoop) setCompletedLoopCount((count) => count + 1);
      if (next.shouldContinuePlaying) {
        const nextDurationMs = getDurationMs(nextStepIndex, nextPosition);
        playbackDeadlineRef.current = getFollowingPlaybackDeadlineMs({
          previousDeadlineMs: currentDeadlineMs,
          nextDurationMs,
          nowMs: performance.now(),
        });
        playbackDeadlineStepRef.current = nextStepIndex;
        emitStepStart(nextStepIndex, 'natural');
        setAdvanceCount((count) => count + 1);
      } else {
        invalidatePlaybackClock();
        hasReachedEndRef.current = true;
      }
      isPlayingRef.current = next.shouldContinuePlaying;
      currentStepIndexRef.current = nextStepIndex;
      setIsPlaying(next.shouldContinuePlaying);
      setPlayedPosition(nextPosition);
      setCurrentStepIndex(nextStepIndex);
    }, getAbsoluteTimerDelayMs(currentDeadlineMs, nowMs));

    return () => window.clearTimeout(timeout);
  }, [
    activePlayedPosition,
    advanceCount,
    currentStepIndex,
    emitStepStart,
    invalidatePlaybackClock,
    isLoopEnabled,
    isPlaying,
    loopRange,
    playbackRate,
    playedSteps,
    steps,
    tempo,
    transportRevision,
  ]);

  useEffect(() => {
    if (!isCountingIn) {
      countInDeadlineRef.current = null;
      return undefined;
    }

    const nowMs = performance.now();
    const beatDurationMs = getCountInStepDurationMs(tempo, countInBeatUnit);
    if (countInDeadlineRef.current === null) {
      countInDeadlineRef.current = nowMs + beatDurationMs;
    }
    const currentDeadlineMs = countInDeadlineRef.current;

    const timeout = window.setTimeout(() => {
      if (countInRemaining <= 1) {
        countInDeadlineRef.current = null;
        const hasSteps = steps.length > 0;
        if (hasSteps) {
          emitStepStart(currentStepIndexRef.current, 'count-in-complete');
        }
        setCountInRemaining(0);
        setIsCountingIn(false);
        isPlayingRef.current = hasSteps;
        setIsPlaying(hasSteps);
        return;
      }

      countInDeadlineRef.current = getFollowingPlaybackDeadlineMs({
        previousDeadlineMs: currentDeadlineMs,
        nextDurationMs: beatDurationMs,
        nowMs: performance.now(),
      });
      setCountInRemaining(countInRemaining - 1);
    }, getAbsoluteTimerDelayMs(currentDeadlineMs, nowMs));

    return () => window.clearTimeout(timeout);
  }, [countInBeatUnit, countInRemaining, emitStepStart, isCountingIn, steps.length, tempo]);

  const seek = useCallback(
    (stepIndex: number) => {
      invalidatePlaybackClock();
      hasReachedEndRef.current = false;
      const nextStepIndex = clampPlaybackStep(stepIndex, steps.length);
      if (isPlayingRef.current) emitStepStart(nextStepIndex, 'seek');
      currentStepIndexRef.current = nextStepIndex;
      setPlayedPosition(null);
      setCurrentStepIndex(nextStepIndex);
      setTransportRevision((revision) => revision + 1);
    },
    [emitStepStart, invalidatePlaybackClock, steps.length],
  );

  const play = useCallback(() => {
    const shouldStartOver = hasReachedEndRef.current;
    hasReachedEndRef.current = false;
    invalidatePlaybackClock();
    cancelCountIn();
    clearLoopRange();
    setPlaybackRateState(1);
    setCompletedLoopCount(0);
    setTransportRevision((revision) => revision + 1);
    if (steps.length > 0) {
      if (shouldStartOver) {
        currentStepIndexRef.current = 0;
        setPlayedPosition(null);
        setCurrentStepIndex(0);
      }
      emitStepStart(currentStepIndexRef.current, 'play');
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  }, [cancelCountIn, clearLoopRange, emitStepStart, invalidatePlaybackClock, steps.length]);

  const playRange = useCallback((
    range: PlaybackLoopRange,
    countInBeats = 0,
    nextPlaybackRate = 1,
    nextCountInBeatUnit = 4,
  ) => {
      invalidatePlaybackClock();
      hasReachedEndRef.current = false;
      if (steps.length === 0) return;
      const startStepIndex = clampPlaybackStep(Math.min(range.startStepIndex, range.endStepIndex), steps.length);
      const endStepIndex = clampPlaybackStep(Math.max(range.startStepIndex, range.endStepIndex), steps.length);
      const nextLoopRange = { startStepIndex, endStepIndex };
      if (loopRangeRef.current === null) loopEnabledBeforeRangeRef.current = isLoopEnabledRef.current;
      loopRangeRef.current = nextLoopRange;
      setLoopRange(nextLoopRange);
      setIsLoopEnabled(true);
      setPlaybackRateState(clampPlaybackRate(nextPlaybackRate));
      setCountInBeatUnit(nextCountInBeatUnit);
      setCompletedLoopCount(0);
      setTransportRevision((revision) => revision + 1);
      currentStepIndexRef.current = startStepIndex;
      setPlayedPosition(null);
      setCurrentStepIndex(startStepIndex);
      if (countInBeats > 0) {
        setCountInRemaining(clampCountInBeats(countInBeats));
        setIsCountingIn(true);
        isPlayingRef.current = false;
        setIsPlaying(false);
        return;
      }
      cancelCountIn();
      emitStepStart(startStepIndex, 'range');
      isPlayingRef.current = true;
      setIsPlaying(true);
  }, [cancelCountIn, emitStepStart, invalidatePlaybackClock, steps.length]);

  const pause = useCallback(() => {
    invalidatePlaybackClock();
    isPlayingRef.current = false;
    setIsPlaying(false);
    setIsCountingIn(false);
  }, [invalidatePlaybackClock]);

  const releaseRange = useCallback(() => {
    if (loopRangeRef.current === null) return;
    pause();
    clearLoopRange();
  }, [clearLoopRange, pause]);

  const restart = useCallback((resetLoopRange = false) => {
    invalidatePlaybackClock();
    hasReachedEndRef.current = false;
    cancelCountIn();
    if (resetLoopRange) clearLoopRange();
    const restartStepIndex = resetLoopRange ? 0 : (loopRangeRef.current?.startStepIndex ?? 0);
    currentStepIndexRef.current = restartStepIndex;
    setPlayedPosition(null);
    setCurrentStepIndex(restartStepIndex);
    setCompletedLoopCount(0);
    setTransportRevision((revision) => revision + 1);
    if (steps.length > 0) {
      emitStepStart(restartStepIndex, 'restart');
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  }, [cancelCountIn, clearLoopRange, emitStepStart, invalidatePlaybackClock, steps.length]);

  const setPlaybackRate = useCallback((nextPlaybackRate: number) => {
    invalidatePlaybackClock();
    setPlaybackRateState(clampPlaybackRate(nextPlaybackRate));
  }, [invalidatePlaybackClock]);

  const stop = useCallback(() => {
    invalidatePlaybackClock();
    hasReachedEndRef.current = false;
    isPlayingRef.current = false;
    currentStepIndexRef.current = 0;
    setIsPlaying(false);
    cancelCountIn();
    setPlayedPosition(null);
    setCurrentStepIndex(0);
    clearLoopRange();
    setCompletedLoopCount(0);
    setTransportRevision((revision) => revision + 1);
  }, [cancelCountIn, clearLoopRange, invalidatePlaybackClock]);

  const stepBackward = useCallback(
    () => seek(currentStepIndexRef.current - 1),
    [seek],
  );
  const stepForward = useCallback(
    () => seek(currentStepIndexRef.current + 1),
    [seek],
  );
  const toggleLoop = useCallback(() => {
    setIsLoopEnabled((enabled) => !enabled);
  }, []);
  const activeNotes = steps[currentStepIndex]?.notes ?? [];
  const getUpcomingSteps = useCallback((count: number) => (
    activePlayedPosition === null
      ? steps.slice(currentStepIndex + 1, currentStepIndex + 1 + count)
      : playedSteps
          .slice(activePlayedPosition + 1, activePlayedPosition + 1 + count)
          .map(({ stepIndex }) => steps[stepIndex])
  ), [activePlayedPosition, currentStepIndex, playedSteps, steps]);

  return useMemo(() => ({
    activeNotes,
    completedLoopCount,
    countInRemaining,
    currentStepIndex,
    isLoopEnabled,
    isPlaying,
    isCountingIn,
    playbackRate,
    transportRevision,
    play,
    playRange,
    pause,
    releaseRange,
    restart,
    seek,
    setPlaybackRate,
    stop,
    stepBackward,
    stepForward,
    steps,
    getUpcomingSteps,
    subscribeToStepStart,
    toggleLoop,
  }), [
    activeNotes,
    completedLoopCount,
    countInRemaining,
    currentStepIndex,
    getUpcomingSteps,
    isCountingIn,
    isLoopEnabled,
    isPlaying,
    pause,
    play,
    playbackRate,
    playRange,
    releaseRange,
    restart,
    seek,
    setPlaybackRate,
    stepBackward,
    stepForward,
    steps,
    stop,
    subscribeToStepStart,
    toggleLoop,
    transportRevision,
  ]);
}
