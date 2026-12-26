import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Library, Repeat, Trash2 } from 'lucide-react';
import { getTimeSignatureForMeasure, shouldPlayMetronome } from '../audio/metronome';
import type { GuitarNotePosition } from '../audio/guitarAudio';
import type { PlaybackEngineState } from '../playback/playbackEngine';
import {
  buildTinyLoopTimelineIndex,
  createMarqueeLoopSelection,
  createPresetLoopSelection,
  getTinyLoopRangeFromIndex,
  updateTinyLoopSelection,
  type TinyLoopPreset,
  type TinyLoopSelection,
} from '../practice/tinyLoops';
import {
  getNextSpeedRampLevel,
  getTempoPercent,
  type SpeedRampSettings,
} from '../practice/speedRamp';
import type { ScaleRoot, ScaleType } from '../components/guitarNeckModel';
import type {
  ImportedTab,
  NeckOrientation,
  PracticeStats,
  SavedLoop,
  ViewMode,
} from '../types/tab';
import { getUpcomingOnionSkinNotes } from '../utils/tabHighlight';
import { getTabVisualBarBoundaryColumns } from '../utils/tabGuides';
import { usePlaybackKeyboardShortcuts } from '../utils/keyboardShortcuts';
import { PracticeControlsModule as PracticeControlsPanel } from './PracticeControlsModule';
import { TempoControlModule as TempoPanel } from './TempoControlModule';
import { SpeedRampModule } from './SpeedRampModule';
import { ViewPlayControlModule } from './ViewPlayControlModule';
import { GuitarNeckModule } from './GuitarNeckModule';
import { ImportedTabInfoModule as CurrentTabSummary } from './ImportedTabInfoModule';
import { TabDisplayModule } from './TabDisplayModule';
import {
  PracticeVisualizationControl,
  type PracticeVisualization,
} from './PracticeVisualizationControl';

export type TinyLoopsState = 'empty' | 'imported';

export interface TinyLoopsPageProps {
  state: TinyLoopsState;
  tab: ImportedTab | null;
  playback: PlaybackEngineState;
  currentTempo: number;
  capo?: number;
  transpose?: number;
  pitchShiftSemitones?: number;
  tuning?: readonly string[];
  tuningMidi?: readonly number[];
  isLeftHanded?: boolean;
  neckOrientation: NeckOrientation;
  scaleRoot: ScaleRoot;
  scaleType: ScaleType;
  viewMode: ViewMode;
  preset: TinyLoopPreset;
  selection: TinyLoopSelection | null;
  savedLoops?: SavedLoop[];
  practiceStats?: PracticeStats;
  isAutoScrollEnabled: boolean;
  isDesktop: boolean;
  isModalOpen?: boolean;
  practiceVisualization: PracticeVisualization;
  isSoundEnabled: boolean;
  isMetronomeEnabled: boolean;
  metronomeVolume: number;
  isOnionSkinEnabled: boolean;
  onionSkinDepth: number;
  isCountInEnabled: boolean;
  countInBars: number;
  isSpeedRampEnabled: boolean;
  speedRampSettings: SpeedRampSettings;
  onNavigate: (page: 'practice' | 'library') => void;
  onNeckOrientationChange: (orientation: NeckOrientation) => void;
  onNotePreview: (note: GuitarNotePosition) => void;
  onPresetChange: (preset: TinyLoopPreset) => void;
  onScaleRootChange: (root: ScaleRoot) => void;
  onScaleTypeChange: (type: ScaleType) => void;
  onSelectionChange: (selection: TinyLoopSelection) => void;
  onSaveLoop?: (name: string, startStepIndex: number, endStepIndex: number) => void;
  onDeleteSavedLoop?: (loopId: string) => void;
  onTempoChange: (tempo: number) => void;
  onSpeedRampSettingsChange: (settings: SpeedRampSettings) => void;
  onToggleSpeedRamp: () => void;
  onToggleMetronome: () => void;
  onToggleOnionSkin: () => void;
  onToggleSound: () => void;
  onViewModeChange: (viewMode: ViewMode) => void;
  onOpenSupplemental: () => void;
  onPracticeVisualizationChange: (value: PracticeVisualization) => void;
}

const TINY_LOOP_PRESETS: Array<{ id: TinyLoopPreset; label: string }> = [
  { id: 'one-bar', label: '1 Bar' },
  { id: 'two-bar', label: '2 Bars' },
  { id: 'phrase', label: 'Phrase' },
  { id: 'section', label: 'Section' },
];

const EMPTY_ONION_SKIN_NOTES: ReturnType<typeof getUpcomingOnionSkinNotes> = [];
const EMPTY_SAVED_LOOPS: SavedLoop[] = [];

function getCountInBeats(countInBars: number, beatsPerMeasure: number) {
  return countInBars * beatsPerMeasure;
}

export function TinyLoopsPage({
  state,
  tab,
  playback,
  currentTempo,
  capo = 0,
  transpose = 0,
  pitchShiftSemitones = 0,
  tuning,
  tuningMidi,
  isLeftHanded = false,
  neckOrientation,
  scaleRoot,
  scaleType,
  viewMode,
  preset,
  selection,
  savedLoops = EMPTY_SAVED_LOOPS,
  practiceStats,
  isAutoScrollEnabled,
  isDesktop,
  isModalOpen = false,
  practiceVisualization,
  isSoundEnabled,
  isMetronomeEnabled,
  metronomeVolume,
  isOnionSkinEnabled,
  onionSkinDepth,
  isCountInEnabled,
  countInBars,
  isSpeedRampEnabled,
  speedRampSettings,
  onNavigate,
  onNeckOrientationChange,
  onNotePreview,
  onPresetChange,
  onScaleRootChange,
  onScaleTypeChange,
  onSelectionChange,
  onSaveLoop,
  onDeleteSavedLoop,
  onTempoChange,
  onSpeedRampSettingsChange,
  onToggleSpeedRamp,
  onToggleMetronome,
  onToggleOnionSkin,
  onToggleSound,
  onViewModeChange,
  onOpenSupplemental,
  onPracticeVisualizationChange,
}: TinyLoopsPageProps) {
  const stepCount = playback.steps.length;
  const importedTempo = tab?.tempo.bpm ?? 120;
  const [loopNameDraft, setLoopNameDraft] = useState('');
  const [completedRampLoops, setCompletedRampLoops] = useState(0);
  const [rampPercent, setRampPercent] = useState(() => (
    getTempoPercent(currentTempo, importedTempo)
  ));
  const observedLoopCount = useRef(playback.completedLoopCount);
  const visualBarBoundaryColumns = useMemo(
    () => (
      tab?.sourceFormat === 'guitar-pro'
        ? getTabVisualBarBoundaryColumns(tab.tabText)
        : undefined
    ),
    [tab?.sourceFormat, tab?.tabText],
  );
  const tinyLoopTimelineIndex = useMemo(
    () => buildTinyLoopTimelineIndex(playback.steps, visualBarBoundaryColumns),
    [playback.steps, visualBarBoundaryColumns],
  );
  const importedFallbackRange = useMemo(
    () => (
      selection
        ? null
        : getTinyLoopRangeFromIndex({
            preset,
            currentStepIndex: playback.currentStepIndex,
            index: tinyLoopTimelineIndex,
          })
    ),
    [playback.currentStepIndex, preset, selection, tinyLoopTimelineIndex],
  );
  const importedSelection = useMemo(
    () => selection ?? (
      importedFallbackRange
        ? createPresetLoopSelection(importedFallbackRange, preset)
        : null
    ),
    [importedFallbackRange, preset, selection],
  );
  const importedStartMeasure = importedSelection
    ? playback.steps[importedSelection.startStepIndex]?.notes[0]?.measure ?? 1
    : 1;
  const importedTimeSignature = getTimeSignatureForMeasure(tab?.timeSignatures, importedStartMeasure);
  const activeMeasure = playback.steps[playback.currentStepIndex]?.notes[0]?.measure ?? 1;
  const activeTimeSignature = getTimeSignatureForMeasure(tab?.timeSignatures, activeMeasure);
  const importedLoopHighlight = useMemo(
    () => {
      if (!importedSelection) return undefined;
      const selectedSteps = playback.steps.slice(
        importedSelection.startStepIndex,
        importedSelection.endStepIndex + 1,
      );
      return {
        key: `${tab?.id ?? 'tab'}:${importedSelection.startStepIndex}:${importedSelection.endStepIndex}`,
        selectedNotes: selectedSteps.flatMap((step) => step.notes),
        startNotes: playback.steps[importedSelection.startStepIndex]?.notes ?? [],
        endNotes: playback.steps[importedSelection.endStepIndex]?.notes ?? [],
      };
    },
    [importedSelection, playback.steps, tab?.id],
  );
  const importedOnionSkinNotes = useMemo(
    () => (
      isOnionSkinEnabled
        ? getUpcomingOnionSkinNotes({
            steps: playback.steps,
            currentStepIndex: playback.currentStepIndex,
            depth: onionSkinDepth,
            range: importedSelection,
          })
        : EMPTY_ONION_SKIN_NOTES
    ),
    [
      importedSelection,
      isOnionSkinEnabled,
      onionSkinDepth,
      playback.currentStepIndex,
      playback.steps,
    ],
  );

  const nextRampLevel = getNextSpeedRampLevel(
    rampPercent,
    importedTempo,
    speedRampSettings,
  );
  const completedLoopCount = playback.completedLoopCount;
  const setImportedPlaybackRate = playback.setPlaybackRate;
  const latestTempoContextRef = useRef({
    completedLoopCount,
    currentTempo,
    importedTempo,
  });
  latestTempoContextRef.current = {
    completedLoopCount,
    currentTempo,
    importedTempo,
  };

  function resetRampProgress(
    nextTempo = currentTempo,
    nextObservedLoopCount = playback.completedLoopCount,
  ) {
    setCompletedRampLoops(0);
    setRampPercent(getTempoPercent(nextTempo, importedTempo));
    observedLoopCount.current = nextObservedLoopCount;
  }

  function changeTempo(nextTempo: number) {
    onTempoChange(nextTempo);
    playback.setPlaybackRate(nextTempo / importedTempo);
    resetRampProgress(nextTempo);
  }

  function changeSpeedRampSettings(settings: SpeedRampSettings) {
    onSpeedRampSettingsChange(settings);
    resetRampProgress();
  }

  function toggleSpeedRamp() {
    onToggleSpeedRamp();
    resetRampProgress();
  }

  useEffect(() => {
    const latest = latestTempoContextRef.current;
    setCompletedRampLoops(0);
    setRampPercent(getTempoPercent(latest.currentTempo, latest.importedTempo));
    observedLoopCount.current = latest.completedLoopCount;
  }, [tab?.id]);

  useEffect(() => {
    const newlyCompletedLoops = completedLoopCount - observedLoopCount.current;
    observedLoopCount.current = completedLoopCount;

    if (
      newlyCompletedLoops <= 0 ||
      !isSpeedRampEnabled ||
      state !== 'imported' ||
      nextRampLevel === null
    ) {
      return;
    }

    const nextCompletedLoops = completedRampLoops + newlyCompletedLoops;
    if (nextCompletedLoops < speedRampSettings.loopsPerIncrease) {
      setCompletedRampLoops(nextCompletedLoops);
      return;
    }

    setCompletedRampLoops(nextCompletedLoops % speedRampSettings.loopsPerIncrease);
    setRampPercent(nextRampLevel.percent);
    onTempoChange(nextRampLevel.tempo);
    setImportedPlaybackRate(nextRampLevel.tempo / importedTempo);
  }, [
    completedRampLoops,
    completedLoopCount,
    importedTempo,
    isSpeedRampEnabled,
    nextRampLevel?.percent,
    nextRampLevel?.tempo,
    onTempoChange,
    setImportedPlaybackRate,
    speedRampSettings.loopsPerIncrease,
    state,
  ]);

  function selectPreset(nextPreset: TinyLoopPreset) {
    const range = getTinyLoopRangeFromIndex({
      preset: nextPreset,
      currentStepIndex: playback.currentStepIndex,
      index: tinyLoopTimelineIndex,
    });
    if (!range) return;
    playback.pause();
    resetRampProgress();
    const nextSelection = createPresetLoopSelection(range, nextPreset);
    onPresetChange(nextPreset);
    onSelectionChange(nextSelection);
    playback.seek(nextSelection.startStepIndex);
  }

  function selectMarquee(noteIds: string[]) {
    const nextSelection = createMarqueeLoopSelection(noteIds, playback.steps);
    if (!nextSelection) return;

    playback.pause();
    resetRampProgress();
    onSelectionChange(nextSelection);
    playback.seek(nextSelection.startStepIndex);
  }

  function selectSavedLoop(loop: SavedLoop) {
    if (stepCount === 0) return;
    const clampedStart = Math.min(stepCount - 1, Math.max(0, loop.startStepIndex));
    const clampedEnd = Math.min(stepCount - 1, Math.max(clampedStart, loop.endStepIndex));
    playback.pause();
    resetRampProgress();
    onSelectionChange({
      startStepIndex: clampedStart,
      endStepIndex: clampedEnd,
      mode: 'custom',
      label: loop.name,
    });
    playback.seek(clampedStart);
  }

  function saveCurrentLoop() {
    if (!importedSelection || !onSaveLoop) return;
    const trimmed = loopNameDraft.trim() || `Loop ${savedLoops.length + 1}`;
    onSaveLoop(trimmed, importedSelection.startStepIndex, importedSelection.endStepIndex);
    setLoopNameDraft('');
  }

  function playImportedLoop(includeCountIn: boolean) {
    if (!importedSelection) return;
    playback.playRange(
      importedSelection,
      includeCountIn && isCountInEnabled
        ? getCountInBeats(countInBars, importedTimeSignature.numerator)
        : 0,
      currentTempo / importedTempo,
      importedTimeSignature.denominator,
    );
    resetRampProgress(currentTempo, 0);
  }

  function setKeyboardLoopBoundary(boundary: 'start' | 'end') {
    if (!importedSelection) return;
    const nextSelection = updateTinyLoopSelection(
      importedSelection,
      boundary,
      playback.currentStepIndex,
      playback.steps.length,
    );
    playback.pause();
    resetRampProgress();
    onSelectionChange(nextSelection);
    playback.seek(nextSelection.startStepIndex);
  }

  usePlaybackKeyboardShortcuts({
    enabled: state === 'imported' && tab !== null && !isModalOpen,
    hasSteps: stepCount > 0,
    isPlaying: playback.isPlaying || playback.isCountingIn,
    onPause: playback.pause,
    onPlay: () => playImportedLoop(true),
    onRestart: () => playImportedLoop(false),
    onStepBackward: playback.stepBackward,
    onStepForward: playback.stepForward,
    onToggleMetronome,
    onSetLoopBoundary: setKeyboardLoopBoundary,
  });

  const importedPresetCard = (
    <div className="tiny-loop-card tiny-loop-imported-card">
      <div className="section-heading">
        <div className="section-title">
          <Repeat size={18} />
          <h3>Imported Tab Loops</h3>
        </div>
      </div>
      <div className="tiny-loop-preset-grid" aria-label="Loop presets">
        {TINY_LOOP_PRESETS.map((option) => (
          <button
            className={importedSelection?.mode === 'preset' && preset === option.id ? 'selected' : ''}
            disabled={stepCount === 0}
            key={option.id}
            onClick={() => selectPreset(option.id)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="helper-text">Press [ to set the loop start and ] to set the loop end.</p>
    </div>
  );

  const savedLoopsCard = onSaveLoop ? (
    <div className="tiny-loop-card saved-loops-card">
      <div className="section-heading">
        <div className="section-title">
          <Bookmark size={18} />
          <h3>Saved Loops</h3>
        </div>
      </div>
      <form
        className="saved-loop-form"
        onSubmit={(event) => {
          event.preventDefault();
          saveCurrentLoop();
        }}
      >
        <input
          aria-label="Loop name"
          maxLength={60}
          placeholder="Name this loop (e.g. Solo intro)"
          type="text"
          value={loopNameDraft}
          onChange={(event) => setLoopNameDraft(event.currentTarget.value)}
        />
        <button
          className="secondary-action"
          disabled={!importedSelection}
          type="submit"
        >
          Save loop
        </button>
      </form>
      {savedLoops.length === 0 ? (
        <p className="helper-text">No saved loops for this song yet.</p>
      ) : (
        <ul className="saved-loops-list">
          {savedLoops.map((loop) => {
            const isSelected =
              importedSelection?.startStepIndex === loop.startStepIndex &&
              importedSelection?.endStepIndex === loop.endStepIndex;
            return (
              <li className={isSelected ? 'saved-loop-row active' : 'saved-loop-row'} key={loop.id}>
                <button
                  className="saved-loop-select"
                  type="button"
                  onClick={() => selectSavedLoop(loop)}
                >
                  <strong>{loop.name}</strong>
                  <span>Steps {loop.startStepIndex + 1}–{loop.endStepIndex + 1}</span>
                </button>
                {onDeleteSavedLoop ? (
                  <button
                    aria-label={`Delete saved loop ${loop.name}`}
                    className="icon-button"
                    title="Delete loop"
                    type="button"
                    onClick={() => onDeleteSavedLoop(loop.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  ) : null;

  const importedHeading = tab ? (
    <section className="tiny-loop-imported-heading">
      <div className="page-title">
        <div>
          <p className="eyebrow">Focused loop practice</p>
          <h2>Tiny Loops</h2>
        </div>
        <Repeat size={22} />
      </div>
      <CurrentTabSummary
        capo={capo}
        practiceStats={practiceStats}
        tab={tab}
        transpose={transpose}
      />
    </section>
  ) : null;
  const importedPracticeControls = (
    <PracticeControlsPanel
      isSoundEnabled={isSoundEnabled}
      isMetronomeEnabled={isMetronomeEnabled}
      isOnionSkinEnabled={isOnionSkinEnabled}
      onToggleSound={onToggleSound}
      onToggleMetronome={onToggleMetronome}
      onToggleOnionSkin={onToggleOnionSkin}
    />
  );
  const importedTempoPanel = tab ? (
    <TempoPanel
      currentTempo={currentTempo}
      originalTempo={tab.tempo.bpm}
      onTempoChange={changeTempo}
    />
  ) : null;
  const importedSpeedRamp = (
    <SpeedRampModule
      completedLoops={completedRampLoops}
      isEnabled={isSpeedRampEnabled}
      isMaximumReached={isSpeedRampEnabled && nextRampLevel === null}
      nextPercent={nextRampLevel?.percent ?? null}
      onSettingsChange={changeSpeedRampSettings}
      onToggle={toggleSpeedRamp}
      settings={speedRampSettings}
    />
  );
  const importedPlayback = (
    <ViewPlayControlModule
      displayControl={isDesktop ? (
        <PracticeVisualizationControl
          allowBoth
          compact
          value={practiceVisualization}
          onChange={onPracticeVisualizationChange}
        />
      ) : undefined}
      isMetronomeEnabled={isMetronomeEnabled}
      isPlaybackActive={playback.isPlaying || playback.isCountingIn}
      isSoundEnabled={isSoundEnabled}
      metronomeClock={{
        audible: playback.isCountingIn || shouldPlayMetronome({
          metronomeEnabled: isMetronomeEnabled,
          playbackRunning: playback.isPlaying,
        }),
        beatUnit: activeTimeSignature.denominator,
        beatsPerMeasure: activeTimeSignature.numerator,
        resetKey: playback.transportRevision,
        running: playback.isCountingIn || playback.isPlaying,
        tempo: currentTempo,
        volume: metronomeVolume,
      }}
      playback={playback}
      showPosition={false}
      showSlider={false}
      showStepNavigation={false}
      onPlay={() => playImportedLoop(true)}
      onRestart={() => playImportedLoop(false)}
      onToggleMetronome={onToggleMetronome}
      onToggleSound={onToggleSound}
    />
  );
  const importedVisualization = tab ? (
    <>
      {practiceVisualization !== 'tab' ? (
        <GuitarNeckModule
          activeNotes={playback.activeNotes}
          capo={capo}
          isLeftHanded={isLeftHanded}
          onionSkinNotes={importedOnionSkinNotes}
          orientation={neckOrientation}
          pitchShiftSemitones={pitchShiftSemitones}
          tuning={tuning}
          tuningMidi={tuningMidi}
          onNoteClick={onNotePreview}
          scaleRoot={scaleRoot}
          scaleType="off"
          onScaleRootChange={onScaleRootChange}
          onScaleTypeChange={onScaleTypeChange}
          onNeckOrientationChange={onNeckOrientationChange}
          showScaleSelector={false}
        />
      ) : null}
      {practiceVisualization !== 'neck' ? (
        <TabDisplayModule
          text={viewMode === 'normal' ? tab.tabText : tab.flippedTabText}
          chordDiagrams={tab.chordDiagrams ?? []}
          activeNotes={playback.activeNotes}
          autoScrollEnabled={isAutoScrollEnabled}
          onionSkinNotes={importedOnionSkinNotes}
          loopSelection={importedLoopHighlight}
          marqueeNoteIds={importedSelection?.marqueeNoteIds}
          notes={tab.tracks[0]?.notes ?? []}
          viewMode={viewMode}
          showFileNotes={false}
          showTimelineNavigator
          supplementalText={tab.supplementalText}
          onMarqueeSelection={selectMarquee}
          onOpenSupplemental={onOpenSupplemental}
          onNoteClick={onNotePreview}
          onTimelineViewportResize={playback.pause}
          onViewModeChange={onViewModeChange}
        />
      ) : null}
    </>
  ) : null;

  return (
    <section className="page-panel tiny-loops-page">
      {state === 'empty' ? (
        <>
          <div className="page-title">
            <div>
              <p className="eyebrow">Focused loop practice</p>
              <h2>Tiny Loops</h2>
            </div>
            <Repeat size={22} />
          </div>
          <section className="tiny-loop-empty-state">
            <div className="tiny-loop-card tiny-loop-load-card">
              <div className="section-title">
                <Library size={18} />
                <h3>Load an existing tab</h3>
              </div>
              <p>Import a guitar tab or choose one from Library.</p>
              <div className="tiny-loop-start-actions">
                <button className="primary-action" type="button" onClick={() => onNavigate('practice')}>Import a tab</button>
                <button className="secondary-action" type="button" onClick={() => onNavigate('library')}>Choose a saved tab</button>
              </div>
            </div>
          </section>
        </>
      ) : null}
      {state === 'imported' && tab ? (
        <>
          {importedHeading}
          <section className="tiny-loop-practice-layout">
            <aside className="tiny-loop-side-panel">
              {importedPracticeControls}
              {importedTempoPanel}
              {importedSpeedRamp}
              {importedPresetCard}
              {savedLoopsCard}
            </aside>
            <section className="tiny-loop-main-panel">
              {importedPlayback}
              {importedVisualization}
            </section>
          </section>
        </>
      ) : null}
    </section>
  );
}
