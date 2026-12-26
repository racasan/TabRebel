import type { PlaybackStep } from '../playback/playbackEngine';

export type TinyLoopPreset = 'one-bar' | 'two-bar' | 'phrase' | 'section';
export type TinyLoopSelectionMode = 'preset' | 'custom';
export type TinyLoopBoundary = 'start' | 'end';

export interface TinyLoopRange {
  startStepIndex: number;
  endStepIndex: number;
  label: string;
}

export interface TinyLoopSelection extends TinyLoopRange {
  marqueeNoteIds?: string[];
  mode: TinyLoopSelectionMode;
  preset?: TinyLoopPreset;
}

export interface TinyLoopRangeInput {
  preset: TinyLoopPreset;
  currentStepIndex: number;
  steps: PlaybackStep[];
  visualBarBoundaryColumns?: number[];
}

export interface TinyLoopTimelineIndex {
  readonly stepColumns: readonly (number | null)[];
  readonly stepCount: number;
  readonly stepMeasures: readonly (number | null)[];
  readonly visualBarBoundaryColumns: readonly number[];
}

const PRESET_BAR_COUNTS: Record<Exclude<TinyLoopPreset, 'section'>, number> = {
  'one-bar': 1,
  'two-bar': 2,
  phrase: 4,
};

const FALLBACK_STEPS_PER_BAR = 4;

export function getTinyLoopRange({
  preset,
  currentStepIndex,
  steps,
  visualBarBoundaryColumns,
}: TinyLoopRangeInput): TinyLoopRange | null {
  return getTinyLoopRangeFromIndex({
    currentStepIndex,
    index: buildTinyLoopTimelineIndex(steps, visualBarBoundaryColumns),
    preset,
  });
}

export function buildTinyLoopTimelineIndex(
  steps: PlaybackStep[],
  visualBarBoundaryColumns?: number[],
): TinyLoopTimelineIndex {
  return {
    stepColumns: steps.map(getStepSourceColumn),
    stepCount: steps.length,
    stepMeasures: steps.map(getStepMeasure),
    visualBarBoundaryColumns: [...new Set(visualBarBoundaryColumns ?? [])]
      .filter(Number.isFinite)
      .sort((a, b) => a - b),
  };
}

export function getTinyLoopRangeFromIndex({
  preset,
  currentStepIndex,
  index,
}: {
  preset: TinyLoopPreset;
  currentStepIndex: number;
  index: TinyLoopTimelineIndex;
}): TinyLoopRange | null {
  if (index.stepCount === 0) return null;
  if (preset === 'section') {
    return { startStepIndex: 0, endStepIndex: index.stepCount - 1, label: 'Full section' };
  }

  const visualRange = getVisualLoopRange(
    index,
    currentStepIndex,
    PRESET_BAR_COUNTS[preset],
    preset,
  );
  if (visualRange) return visualRange;

  const measuredRange = getMeasuredLoopRange(
    index,
    currentStepIndex,
    PRESET_BAR_COUNTS[preset],
    preset,
  );
  if (measuredRange) return measuredRange;

  const startStepIndex = clampStep(currentStepIndex, index.stepCount);
  const barCount = PRESET_BAR_COUNTS[preset];
  const endStepIndex = Math.min(
    index.stepCount - 1,
    startStepIndex + barCount * FALLBACK_STEPS_PER_BAR - 1,
  );
  return {
    startStepIndex,
    endStepIndex,
    label: `${barCount}-bar loop`,
  };
}

function getVisualLoopRange(
  index: TinyLoopTimelineIndex,
  currentStepIndex: number,
  barCount: number,
  preset: Exclude<TinyLoopPreset, 'section'>,
): TinyLoopRange | null {
  const boundaryColumns = index.visualBarBoundaryColumns;
  if (!boundaryColumns || boundaryColumns.length < 2) return null;

  const currentColumn = index.stepColumns[clampStep(currentStepIndex, index.stepCount)];
  if (currentColumn === null) return null;

  const currentBarIndex = boundaryColumns.findIndex((boundary, boundaryIndex) => (
    boundaryIndex < boundaryColumns.length - 1 &&
    currentColumn >= boundary &&
    currentColumn < boundaryColumns[boundaryIndex + 1]
  ));
  if (currentBarIndex < 0) return null;

  const endBoundaryIndex = Math.min(boundaryColumns.length - 1, currentBarIndex + barCount);
  const startColumn = boundaryColumns[currentBarIndex];
  const endColumn = boundaryColumns[endBoundaryIndex];
  const indexes: number[] = [];
  index.stepColumns.forEach((column, stepIndex) => {
    if (column !== null && column >= startColumn && column < endColumn) {
      indexes.push(stepIndex);
    }
  });
  if (indexes.length === 0) return null;

  return {
    startStepIndex: indexes[0],
    endStepIndex: indexes[indexes.length - 1],
    label: getMeasuredLabel(preset, currentBarIndex + 1, endBoundaryIndex),
  };
}

export function createPresetLoopSelection(
  range: TinyLoopRange,
  preset: TinyLoopPreset,
): TinyLoopSelection {
  return {
    ...range,
    mode: 'preset',
    preset,
  };
}

export function createMarqueeLoopSelection(
  noteIds: string[],
  steps: PlaybackStep[],
): TinyLoopSelection | null {
  if (noteIds.length === 0 || steps.length === 0) return null;

  const selectedNoteIds = new Set(noteIds);
  const selectedStepIndexes = steps
    .map((step, index) => (
      step.notes.some((note) => selectedNoteIds.has(note.id)) ? index : null
    ))
    .filter((index): index is number => index !== null);
  if (selectedStepIndexes.length === 0) return null;

  const startStepIndex = selectedStepIndexes[0];
  const endStepIndex = selectedStepIndexes[selectedStepIndexes.length - 1];
  return {
    startStepIndex,
    endStepIndex,
    label: `Steps ${startStepIndex + 1}-${endStepIndex + 1}`,
    marqueeNoteIds: [...selectedNoteIds],
    mode: 'custom',
  };
}

export function updateTinyLoopSelection(
  selection: TinyLoopSelection,
  boundary: TinyLoopBoundary,
  stepIndex: number,
  stepCount: number,
): TinyLoopSelection {
  const nextStepIndex = clampStep(stepIndex, stepCount);
  const startStepIndex = boundary === 'start'
    ? Math.min(nextStepIndex, selection.endStepIndex)
    : selection.startStepIndex;
  const endStepIndex = boundary === 'end'
    ? Math.max(nextStepIndex, selection.startStepIndex)
    : selection.endStepIndex;

  return {
    startStepIndex,
    endStepIndex,
    label: `Steps ${startStepIndex + 1}-${endStepIndex + 1}`,
    mode: 'custom',
  };
}

export function getTinyLoopStepLabel(step: PlaybackStep | undefined, stepIndex: number): string {
  const note = step?.notes.find((candidate) => Number.isFinite(candidate.measure));
  if (note?.measure === undefined) return `Step ${stepIndex + 1}`;

  const beat = note.beat;
  if (beat === undefined || !Number.isFinite(beat)) return `Bar ${note.measure}`;
  const formattedBeat = Number.isInteger(beat) ? String(beat) : beat.toFixed(1).replace(/\.0$/, '');
  return `Bar ${note.measure}, beat ${formattedBeat}`;
}

function getMeasuredLoopRange(
  index: TinyLoopTimelineIndex,
  currentStepIndex: number,
  barCount: number,
  preset: Exclude<TinyLoopPreset, 'section'>,
): TinyLoopRange | null {
  const currentMeasure = index.stepMeasures[clampStep(currentStepIndex, index.stepCount)];
  if (currentMeasure === null) return null;

  const endMeasure = currentMeasure + barCount - 1;
  const indexes: number[] = [];
  index.stepMeasures.forEach((measure, stepIndex) => {
    if (measure !== null && measure >= currentMeasure && measure <= endMeasure) {
      indexes.push(stepIndex);
    }
  });

  if (indexes.length === 0) return null;

  const lastMeasure = index.stepMeasures[indexes[indexes.length - 1]] ?? currentMeasure;
  return {
    startStepIndex: indexes[0],
    endStepIndex: indexes[indexes.length - 1],
    label: getMeasuredLabel(preset, currentMeasure, Math.min(endMeasure, lastMeasure)),
  };
}

function getStepMeasure(step: PlaybackStep | undefined): number | null {
  const measure = step?.notes.find((note) => Number.isFinite(note.measure))?.measure;
  return measure === undefined ? null : measure;
}

function getStepSourceColumn(step: PlaybackStep | undefined): number | null {
  const columns = step?.notes
    .map((note) => note.sourceColumn)
    .filter(Number.isFinite) ?? [];
  return columns.length === 0 ? null : Math.min(...columns);
}

function getMeasuredLabel(preset: Exclude<TinyLoopPreset, 'section'>, startMeasure: number, endMeasure: number): string {
  if (preset === 'one-bar' || startMeasure >= endMeasure) {
    return preset === 'phrase' && startMeasure >= endMeasure
      ? `Phrase bar ${startMeasure}`
      : `Bar ${startMeasure}`;
  }
  if (preset === 'phrase') return `Phrase bars ${startMeasure}-${endMeasure}`;
  return `Bars ${startMeasure}-${endMeasure}`;
}

function clampStep(stepIndex: number, stepCount: number): number {
  if (stepCount <= 0) return 0;
  return Math.min(stepCount - 1, Math.max(0, stepIndex));
}
