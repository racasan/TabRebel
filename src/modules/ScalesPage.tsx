import { useEffect, useMemo } from 'react';
import { Guitar } from 'lucide-react';
import type { GuitarNotePosition } from '../audio/guitarAudio';
import { useGuitarAudio } from '../audio/guitarAudio';
import type { GuitarTone } from '../audio/guitarTone';
import { shouldPlayMetronome } from '../audio/metronome';
import {
  type ScaleRoot,
  type ScaleType,
} from '../components/guitarNeckModel';
import { usePlaybackEngine } from '../playback/playbackEngine';
import {
  formatGeneratedPracticeTab,
  generatePracticeExercise,
  type GeneratedExerciseMode,
} from '../practice/generatedPractice';
import type { NeckOrientation, TabNoteEvent, ViewMode } from '../types/tab';
import { usePlaybackKeyboardShortcuts } from '../utils/keyboardShortcuts';
import { GuitarNeckModule, ScaleSelectorModule } from './GuitarNeckModule';
import {
  ScaleBarsModule as ScaleBarsPanel,
  ScaleMethodModule as ScaleMethodPanel,
} from './ScaleDetailsModule';
import { TabDisplayModule } from './TabDisplayModule';
import { TempoControlModule as TempoPanel } from './TempoControlModule';
import { ViewPlayControlModule } from './ViewPlayControlModule';
import {
  PracticeVisualizationControl,
  type PracticeVisualization,
} from './PracticeVisualizationControl';

export interface ScalesPracticeSession {
  bars: number;
  mode: GeneratedExerciseMode;
  originalTempo: number;
  scale: {
    root: ScaleRoot;
    scaleType: ScaleType;
  } | null;
}

export interface ScalesPageProps {
  currentTempo: number;
  guitarTone: GuitarTone;
  guitarVolume: number;
  isAutoScrollEnabled: boolean;
  isLeftHanded?: boolean;
  isMetronomeEnabled: boolean;
  isModalOpen?: boolean;
  isSoundEnabled: boolean;
  metronomeVolume: number;
  neckOrientation: NeckOrientation;
  practiceSession: ScalesPracticeSession;
  scaleRoot: ScaleRoot;
  scaleType: ScaleType;
  visualization: PracticeVisualization;
  viewMode: ViewMode;
  onNeckOrientationChange: (orientation: NeckOrientation) => void;
  onNotePreview: (note: GuitarNotePosition) => void;
  onPracticeSessionChange: (session: ScalesPracticeSession) => void;
  onScaleRootChange: (root: ScaleRoot) => void;
  onScaleTypeChange: (type: ScaleType) => void;
  onTempoChange: (tempo: number) => void;
  onToggleMetronome: () => void;
  onToggleSound: () => void;
  onVisualizationChange: (visualization: PracticeVisualization) => void;
  onViewModeChange: (viewMode: ViewMode) => void;
}

const EMPTY_GENERATED_SCALE_NOTES: TabNoteEvent[] = [];

export function ScalesPage({
  currentTempo,
  guitarTone,
  guitarVolume,
  isAutoScrollEnabled,
  isLeftHanded = false,
  isMetronomeEnabled,
  isModalOpen = false,
  isSoundEnabled,
  metronomeVolume,
  neckOrientation,
  practiceSession,
  scaleRoot,
  scaleType,
  visualization,
  viewMode,
  onNeckOrientationChange,
  onNotePreview,
  onPracticeSessionChange,
  onScaleRootChange,
  onScaleTypeChange,
  onTempoChange,
  onToggleMetronome,
  onToggleSound,
  onVisualizationChange,
  onViewModeChange,
}: ScalesPageProps) {
  const generatedBars = practiceSession.bars;
  const generatedMode = practiceSession.mode;
  const generatedExerciseScale = practiceSession.scale;
  const generatedOriginalTempo = practiceSession.originalTempo;
  const isCreateToolbarVisible = generatedExerciseScale !== null;
  const effectiveGeneratedBars = generatedMode === 'scale-run' ? 4 : generatedBars;
  const generatedExercise = useMemo(
    () =>
      generatedExerciseScale
        ? generatePracticeExercise({
            bars: effectiveGeneratedBars,
            mode: generatedMode,
            root: generatedExerciseScale.root,
            scaleType: generatedExerciseScale.scaleType,
            tempo: generatedOriginalTempo,
          })
        : null,
    [effectiveGeneratedBars, generatedExerciseScale, generatedMode, generatedOriginalTempo],
  );
  const generatedTab = useMemo(
    () => (generatedExercise ? formatGeneratedPracticeTab(generatedExercise) : null),
    [generatedExercise],
  );
  const scalePlaybackNotes = generatedTab?.notes ?? EMPTY_GENERATED_SCALE_NOTES;
  const scalePlayback = usePlaybackEngine(scalePlaybackNotes, currentTempo);
  useGuitarAudio(
    scalePlayback,
    isSoundEnabled,
    guitarVolume,
    guitarTone,
  );

  function getScalePlaybackRate(tempo = currentTempo): number {
    return generatedOriginalTempo > 0 ? tempo / generatedOriginalTempo : 1;
  }

  useEffect(() => {
    scalePlayback.setPlaybackRate(getScalePlaybackRate());
  }, [currentTempo, generatedOriginalTempo, scalePlayback.setPlaybackRate]);

  function playScaleExercise() {
    scalePlayback.play();
    scalePlayback.setPlaybackRate(getScalePlaybackRate());
  }

  function restartScaleExercise() {
    scalePlayback.setPlaybackRate(getScalePlaybackRate());
    scalePlayback.restart(true);
  }

  function changeScaleTempo(tempo: number) {
    onTempoChange(tempo);
    scalePlayback.setPlaybackRate(getScalePlaybackRate(tempo));
  }

  usePlaybackKeyboardShortcuts({
    enabled: generatedTab !== null && !isModalOpen,
    hasSteps: scalePlayback.steps.length > 0,
    isPlaying: scalePlayback.isPlaying,
    onPause: scalePlayback.pause,
    onPlay: playScaleExercise,
    onRestart: restartScaleExercise,
    onStepBackward: scalePlayback.stepBackward,
    onStepForward: scalePlayback.stepForward,
    onToggleMetronome,
  });

  function createScaleExercise() {
    scalePlayback.stop();
    onPracticeSessionChange({
      ...practiceSession,
      originalTempo: currentTempo,
      scale: { root: scaleRoot, scaleType },
    });
  }

  function clearGeneratedScaleExercise() {
    scalePlayback.stop();
    onPracticeSessionChange({ ...practiceSession, scale: null });
  }

  function handleScaleRootChange(root: ScaleRoot) {
    if (root !== scaleRoot) clearGeneratedScaleExercise();
    onScaleRootChange(root);
  }

  function handleScaleTypeChange(type: ScaleType) {
    if (type !== scaleType) clearGeneratedScaleExercise();
    onScaleTypeChange(type);
  }

  function handleGeneratedBarsChange(bars: number) {
    scalePlayback.stop();
    onPracticeSessionChange({ ...practiceSession, bars });
  }

  function handleGeneratedModeChange(mode: GeneratedExerciseMode) {
    scalePlayback.stop();
    onPracticeSessionChange({ ...practiceSession, mode });
  }

  return (
    <section className="page-panel scales-page">
      {!generatedTab ? (
        <>
          <div className="page-title">
            <div>
              <p className="eyebrow">Scale tools</p>
              <h2>Scale Practice</h2>
            </div>
            <Guitar size={22} />
          </div>
          <GuitarNeckModule
            activeNotes={[]}
            isLeftHanded={isLeftHanded}
            orientation={neckOrientation}
            onNoteClick={onNotePreview}
            scaleRoot={scaleRoot}
            scaleType={scaleType}
            onNeckOrientationChange={onNeckOrientationChange}
            onScaleRootChange={handleScaleRootChange}
            onScaleTypeChange={handleScaleTypeChange}
            showTechniqueHints={false}
          />
          <div className="scales-create-row">
            <button className="primary-action" type="button" onClick={createScaleExercise}>
              Create
            </button>
          </div>
        </>
      ) : null}
      {isCreateToolbarVisible && generatedExercise && generatedTab ? (
        <section className="scales-generated-workbench">
          <aside className="side-panel scales-playback-options scales-generated-sidebar">
            <div className="scales-tempo-area">
              <TempoPanel
                currentTempo={currentTempo}
                originalTempo={generatedOriginalTempo}
                onTempoChange={changeScaleTempo}
              />
            </div>
            <ScaleBarsPanel
              disabled={generatedMode === 'scale-run'}
              selectedBars={effectiveGeneratedBars}
              onBarsChange={handleGeneratedBarsChange}
            />
            <ScaleMethodPanel selectedMode={generatedMode} onModeChange={handleGeneratedModeChange} />
          </aside>
          <section className="main-panel scales-generated-main">
            <section className="panel scale-controls scales-selector-panel" aria-label="Scale selection">
              <ScaleSelectorModule
                scaleRoot={scaleRoot}
                scaleType={scaleType}
                onScaleRootChange={handleScaleRootChange}
                onScaleTypeChange={handleScaleTypeChange}
              />
            </section>
            <ViewPlayControlModule
              displayControl={(
                <PracticeVisualizationControl
                  allowBoth
                  compact
                  label="Scale display"
                  value={visualization}
                  onChange={onVisualizationChange}
                />
              )}
              isMetronomeEnabled={isMetronomeEnabled}
              isSoundEnabled={isSoundEnabled}
              metronomeClock={{
                audible: shouldPlayMetronome({
                  metronomeEnabled: isMetronomeEnabled,
                  playbackRunning: scalePlayback.isPlaying,
                }),
                beatsPerMeasure: 4,
                resetKey: scalePlayback.transportRevision,
                running: scalePlayback.isPlaying,
                tempo: currentTempo,
                volume: metronomeVolume,
              }}
              playback={scalePlayback}
              showPosition={false}
              showSlider={false}
              showStepNavigation={false}
              onPlay={playScaleExercise}
              onRestart={restartScaleExercise}
              onToggleMetronome={onToggleMetronome}
              onToggleSound={onToggleSound}
            />
            {visualization !== 'tab' ? (
              <GuitarNeckModule
                activeNotes={scalePlayback.activeNotes}
                isLeftHanded={isLeftHanded}
                orientation={neckOrientation}
                onNoteClick={onNotePreview}
                scaleRoot={scaleRoot}
                scaleType={scaleType}
                onNeckOrientationChange={onNeckOrientationChange}
                onScaleRootChange={handleScaleRootChange}
                onScaleTypeChange={handleScaleTypeChange}
                showScaleSelector={false}
                showTechniqueHints={false}
              />
            ) : null}
            {visualization !== 'neck' ? (
              <TabDisplayModule
                text={viewMode === 'normal' ? generatedTab.tabText : generatedTab.flippedTabText}
                chordDiagrams={[]}
                activeNotes={scalePlayback.activeNotes}
                alignViewControlToEnd
                autoScrollEnabled={isAutoScrollEnabled}
                notes={scalePlaybackNotes}
                viewMode={viewMode}
                showHeadingActions={false}
                supplementalText=""
                onOpenSupplemental={() => undefined}
                onNoteClick={onNotePreview}
                onViewModeChange={onViewModeChange}
              />
            ) : null}
          </section>
        </section>
      ) : null}
    </section>
  );
}
