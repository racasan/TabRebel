import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ClipboardPaste, Music } from 'lucide-react';
import { useGuitarAudio, type GuitarNotePosition } from '../audio/guitarAudio';
import { getEffectivePitchShift, resolveTuningOpenMidi } from '../audio/guitarTuning';
import { getTempoAtStep, getTimeSignatureForMeasure, shouldPlayMetronome } from '../audio/metronome';
import type { GuitarTone } from '../audio/guitarTone';
import { usePlaybackEngine } from '../playback/playbackEngine';
import {
  createPresetLoopSelection,
  getTinyLoopRange,
  type TinyLoopPreset,
  type TinyLoopSelection,
} from '../practice/tinyLoops';
import type { SpeedRampSettings } from '../practice/speedRamp';
import { STARTER_TABS, type StarterTabDefinition } from '../practice/starterTabs';
import type { ScaleRoot, ScaleType } from '../components/guitarNeckModel';
import type {
  ImportedTab,
  LibraryItem,
  NeckOrientation,
  PracticeStats,
  SavedLoop,
  TabNoteEvent,
  ViewMode,
} from '../types/tab';
import { getUpcomingOnionSkinNotes, MAX_ONION_SKIN_DEPTH } from '../utils/tabHighlight';
import { usePlaybackKeyboardShortcuts } from '../utils/keyboardShortcuts';
import { CapoTransposeModule } from './CapoTransposeModule';
import { GuitarNeckModule } from './GuitarNeckModule';
import { ImportedTabInfoModule as CurrentTabSummary } from './ImportedTabInfoModule';
import { ImportModule as ImportPanel } from './ImportModule';
import { ModuleStack } from './ModuleStack';
import { PracticeControlsModule as PracticeControlsPanel } from './PracticeControlsModule';
import { SavedTabsModule } from './SavedTabsModule';
import { TabDisplayModule } from './TabDisplayModule';
import { TempoControlModule as TempoPanel } from './TempoControlModule';
import { TinyLoopsPage, type TinyLoopsState } from './TinyLoopsPage';
import { ViewPlayControlModule } from './ViewPlayControlModule';
import { getPageModules, type AppModuleId } from './moduleCatalog';
import {
  DEFAULT_DESKTOP_PRACTICE_VISUALIZATION,
  PracticeVisualizationControl,
  type PracticeVisualization,
} from './PracticeVisualizationControl';

export interface LoadedTabSessionSeed {
  tab: ImportedTab;
  tempo: number;
  viewMode: ViewMode;
  neckOrientation: NeckOrientation;
  playbackPosition: number;
}

interface ImportedTabSessionHostProps {
  activePage: 'practice' | 'library' | 'tiny-loops' | 'scales' | 'chords' | 'settings';
  isDesktop: boolean;
  isModalOpen?: boolean;
  seed: LoadedTabSessionSeed | null;
  currentTempo: number;
  capo: number;
  transpose: number;
  isLeftHanded: boolean;
  viewMode: ViewMode;
  neckOrientation: NeckOrientation;
  scaleRoot: ScaleRoot;
  scaleType: ScaleType;
  hasPracticeScaleSelection: boolean;
  tinyLoopsState: TinyLoopsState;
  tinyLoopPreset: TinyLoopPreset;
  tinyLoopSelection: TinyLoopSelection | null;
  savedLoops: SavedLoop[];
  practiceStats?: PracticeStats;
  isTinyLoopSpeedRampEnabled: boolean;
  speedRampSettings: SpeedRampSettings;
  isAutoScrollEnabled: boolean;
  isSoundEnabled: boolean;
  isMetronomeEnabled: boolean;
  metronomeVolume: number;
  isPracticeOnionSkinEnabled: boolean;
  isTinyLoopsOnionSkinEnabled: boolean;
  onionSkinDepth: number;
  isCountInEnabled: boolean;
  countInBars: number;
  guitarVolume: number;
  guitarTone: GuitarTone;
  pendingTrackSelection: boolean;
  importMessage: string;
  libraryItems: LibraryItem[];
  onFile: (file: File) => Promise<void>;
  onChooseFile?: () => Promise<void>;
  onOpenPasteDialog: () => void;
  onLoadStarterTab: (starter: StarterTabDefinition) => void;
  onSave: (playbackPosition: number) => void;
  onOpenLibraryItem: (item: LibraryItem) => void;
  onFavoriteChange: (id: string, isFavorite: boolean) => void;
  onNavigate: (page: 'practice' | 'library') => void;
  onCurrentTempoChange: (tempo: number) => void;
  onCapoChange: (capo: number) => void;
  onTransposeChange: (transpose: number) => void;
  onViewModeChange: (viewMode: ViewMode) => void;
  onNeckOrientationChange: (orientation: NeckOrientation) => void;
  onScaleRootChange: (root: ScaleRoot) => void;
  onScaleTypeChange: (type: ScaleType) => void;
  onTinyLoopPresetChange: (preset: TinyLoopPreset) => void;
  onTinyLoopSelectionChange: (selection: TinyLoopSelection | null) => void;
  onSaveLoop: (name: string, startStepIndex: number, endStepIndex: number) => void;
  onDeleteSavedLoop: (loopId: string) => void;
  onRecordPractice: (tabId: string, session: { bpm: number; durationMs: number }) => void;
  onSpeedRampSettingsChange: (settings: SpeedRampSettings) => void;
  onToggleSpeedRamp: () => void;
  onToggleMetronome: () => void;
  onTogglePracticeOnionSkin: () => void;
  onToggleTinyLoopsOnionSkin: () => void;
  onToggleSound: () => void;
  onNotePreview: (note: GuitarNotePosition) => void;
  onExportTab: () => void;
  onPrintTab: () => void;
  onOpenSupplemental: () => void;
}

const EMPTY_NOTES: TabNoteEvent[] = [];
const EMPTY_ONION_SKIN_NOTES: ReturnType<typeof getUpcomingOnionSkinNotes> = [];
const MIN_PRACTICE_RECORD_MS = 3000;

export function ImportedTabSessionHost({
  activePage,
  isDesktop,
  isModalOpen = false,
  seed,
  currentTempo,
  capo,
  transpose,
  isLeftHanded,
  viewMode,
  neckOrientation,
  scaleRoot,
  scaleType,
  hasPracticeScaleSelection,
  tinyLoopsState,
  tinyLoopPreset,
  tinyLoopSelection,
  savedLoops,
  practiceStats,
  isTinyLoopSpeedRampEnabled,
  speedRampSettings,
  isAutoScrollEnabled,
  isSoundEnabled,
  isMetronomeEnabled,
  metronomeVolume,
  isPracticeOnionSkinEnabled,
  isTinyLoopsOnionSkinEnabled,
  onionSkinDepth,
  isCountInEnabled,
  countInBars,
  guitarVolume,
  guitarTone,
  pendingTrackSelection,
  importMessage,
  libraryItems,
  onFile,
  onChooseFile,
  onOpenPasteDialog,
  onLoadStarterTab,
  onSave,
  onOpenLibraryItem,
  onFavoriteChange,
  onNavigate,
  onCurrentTempoChange,
  onCapoChange,
  onTransposeChange,
  onViewModeChange,
  onNeckOrientationChange,
  onScaleRootChange,
  onScaleTypeChange,
  onTinyLoopPresetChange,
  onTinyLoopSelectionChange,
  onSaveLoop,
  onDeleteSavedLoop,
  onRecordPractice,
  onSpeedRampSettingsChange,
  onToggleSpeedRamp,
  onToggleMetronome,
  onTogglePracticeOnionSkin,
  onToggleTinyLoopsOnionSkin,
  onToggleSound,
  onNotePreview,
  onExportTab,
  onPrintTab,
  onOpenSupplemental,
}: ImportedTabSessionHostProps) {
  const currentTab = seed?.tab ?? null;
  const activeTrack = currentTab?.tracks[0];
  const activeTuning = activeTrack?.tuning;
  const activeTuningMidi = useMemo(
    () => resolveTuningOpenMidi(activeTrack?.tuning, activeTrack?.tuningMidi),
    [activeTrack?.tuning, activeTrack?.tuningMidi],
  );
  const pitchShiftSemitones = getEffectivePitchShift(capo, transpose);
  const [practiceVisualization, setPracticeVisualization] = useState<PracticeVisualization>(
    DEFAULT_DESKTOP_PRACTICE_VISUALIZATION,
  );
  const notes = activeTrack?.notes ?? EMPTY_NOTES;
  const playback = usePlaybackEngine(
    notes,
    currentTempo,
    currentTab?.sourceFormat === 'guitar-pro' ? 'written' : 'stepped',
    currentTab?.playOrder,
  );
  useGuitarAudio(
    playback,
    isSoundEnabled,
    guitarVolume,
    guitarTone,
    activeTuningMidi,
    pitchShiftSemitones,
  );
  const previousTone = useRef(guitarTone);

  // Track active practice sessions per tab and flush on pause/stop/tab change/unmount.
  const activeSessionRef = useRef<{ tabId: string; startedAt: number; peakBpm: number } | null>(null);
  const onRecordPracticeRef = useRef(onRecordPractice);
  onRecordPracticeRef.current = onRecordPractice;

  function flushPracticeSession(): void {
    const session = activeSessionRef.current;
    activeSessionRef.current = null;
    if (!session) return;
    const durationMs = Date.now() - session.startedAt;
    if (durationMs >= MIN_PRACTICE_RECORD_MS) {
      onRecordPracticeRef.current(session.tabId, {
        bpm: session.peakBpm,
        durationMs,
      });
    }
  }

  useEffect(() => {
    if (playback.isPlaying && currentTab) {
      if (!activeSessionRef.current || activeSessionRef.current.tabId !== currentTab.id) {
        flushPracticeSession();
        activeSessionRef.current = {
          tabId: currentTab.id,
          startedAt: Date.now(),
          peakBpm: currentTempo,
        };
      } else {
        activeSessionRef.current.peakBpm = Math.max(activeSessionRef.current.peakBpm, currentTempo);
      }
      return;
    }
    flushPracticeSession();
  }, [currentTab?.id, currentTempo, playback.isPlaying]);

  // Closing the window does not unmount React, so the session is also saved on pagehide.
  useEffect(() => {
    window.addEventListener('pagehide', flushPracticeSession);
    return () => {
      window.removeEventListener('pagehide', flushPracticeSession);
      flushPracticeSession();
    };
  }, []);

  const activeMeasure = playback.steps[playback.currentStepIndex]?.notes[0]?.measure ?? 1;
  const activeTimeSignature = getTimeSignatureForMeasure(
    currentTab?.timeSignatures,
    activeMeasure,
  );

  const activeTempo = getTempoAtStep(currentTab, playback.steps[playback.currentStepIndex], currentTempo);

  function getPracticePlaybackRate(tempo = currentTempo): number {
    if (!currentTab || currentTab.tempo.bpm <= 0) return 1;
    return tempo / currentTab.tempo.bpm;
  }

  function playPractice(): void {
    playback.play();
    playback.setPlaybackRate(getPracticePlaybackRate());
  }

  function restartPractice(): void {
    playback.setPlaybackRate(getPracticePlaybackRate());
    playback.restart(true);
  }

  function changePracticeTempo(tempo: number): void {
    onCurrentTempoChange(tempo);
    playback.setPlaybackRate(getPracticePlaybackRate(tempo));
  }

  usePlaybackKeyboardShortcuts({
    enabled: activePage === 'practice' && currentTab !== null && !pendingTrackSelection && !isModalOpen,
    hasSteps: playback.steps.length > 0,
    isPlaying: playback.isPlaying,
    onPause: playback.pause,
    onPlay: playPractice,
    onRestart: restartPractice,
    onStepBackward: playback.stepBackward,
    onStepForward: playback.stepForward,
    onToggleMetronome,
  });

  useEffect(() => {
    if (!seed) return;
    playback.stop();
    if (seed.playbackPosition > 0) {
      const timer = window.setTimeout(() => playback.seek(seed.playbackPosition), 0);
      return () => window.clearTimeout(timer);
    }
  }, [playback.seek, playback.stop, seed]);

  useEffect(() => {
    if (activePage !== 'practice' && activePage !== 'tiny-loops') playback.pause();
    if (activePage !== 'tiny-loops') playback.releaseRange();
  }, [activePage, playback.pause, playback.releaseRange]);

  useEffect(() => {
    if (previousTone.current === guitarTone) return;
    previousTone.current = guitarTone;
    playback.stop();
  }, [guitarTone, playback.stop]);

  useEffect(() => {
    if (tinyLoopsState !== 'imported' || !currentTab || playback.steps.length === 0) return;
    const range = getTinyLoopRange({
      preset: 'one-bar',
      currentStepIndex: 0,
      steps: playback.steps,
    });
    onTinyLoopPresetChange('one-bar');
    onTinyLoopSelectionChange(range ? createPresetLoopSelection(range, 'one-bar') : null);
    playback.seek(0);
  }, [
    currentTab,
    onTinyLoopPresetChange,
    onTinyLoopSelectionChange,
    playback.seek,
    playback.steps,
    tinyLoopsState,
  ]);

  const tabText = currentTab
    ? (viewMode === 'normal' ? currentTab.tabText : currentTab.flippedTabText)
    : '';
  const shouldRenderGuitarNeck = practiceVisualization !== 'tab';
  const shouldRenderTabDisplay = practiceVisualization !== 'neck';
  const onionSkinNotes = useMemo(
    () => (
      isPracticeOnionSkinEnabled
        ? getUpcomingOnionSkinNotes({
            steps: playback.getUpcomingSteps(MAX_ONION_SKIN_DEPTH),
            currentStepIndex: -1,
            depth: onionSkinDepth,
          })
        : EMPTY_ONION_SKIN_NOTES
    ),
    [
      isPracticeOnionSkinEnabled,
      onionSkinDepth,
      playback.getUpcomingSteps,
    ],
  );

  const practiceModules: Partial<Record<AppModuleId, ReactNode>> = {
    import: (
      <ImportPanel
        hasTab={currentTab !== null}
        message={importMessage}
        onFile={onFile}
        onChooseFile={onChooseFile}
        onOpenPasteDialog={onOpenPasteDialog}
        onSave={() => onSave(playback.currentStepIndex)}
      />
    ),
    'saved-tabs': (
      <SavedTabsModule
        items={libraryItems}
        onFavoriteChange={onFavoriteChange}
        onManageLibrary={() => onNavigate('library')}
        onOpen={onOpenLibraryItem}
      />
    ),
    'practice-controls': (
      <PracticeControlsPanel
        isSoundEnabled={isSoundEnabled}
        isMetronomeEnabled={isMetronomeEnabled}
        isOnionSkinEnabled={isPracticeOnionSkinEnabled}
        onToggleSound={onToggleSound}
        onToggleMetronome={onToggleMetronome}
        onToggleOnionSkin={onTogglePracticeOnionSkin}
      />
    ),
    'tempo-control': currentTab ? (
      <TempoPanel
        currentTempo={currentTempo}
        originalTempo={currentTab.tempo.bpm}
        onTempoChange={changePracticeTempo}
      />
    ) : null,
    'capo-transpose': currentTab ? (
      <CapoTransposeModule
        capo={capo}
        transpose={transpose}
        onCapoChange={onCapoChange}
        onTransposeChange={onTransposeChange}
      />
    ) : null,
    'imported-tab-info': currentTab ? (
      <CurrentTabSummary
        capo={capo}
        practiceStats={practiceStats}
        tab={currentTab}
        transpose={transpose}
      />
    ) : null,
    'view-play-control': currentTab ? (
      <ViewPlayControlModule
        displayControl={isDesktop ? (
          <PracticeVisualizationControl
            allowBoth
            compact
            value={practiceVisualization}
            onChange={setPracticeVisualization}
          />
        ) : undefined}
        isMetronomeEnabled={isMetronomeEnabled}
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
          tempo: activeTempo,
          volume: metronomeVolume,
        }}
        playback={playback}
        positionDisplay="toolbar"
        onPlay={playPractice}
        onRestart={restartPractice}
        onToggleMetronome={onToggleMetronome}
        onToggleSound={onToggleSound}
      />
    ) : null,
    'guitar-neck': (!currentTab || shouldRenderGuitarNeck) ? (
      <GuitarNeckModule
        activeNotes={currentTab ? playback.activeNotes : []}
        capo={capo}
        isLeftHanded={isLeftHanded}
        onionSkinNotes={currentTab ? onionSkinNotes : EMPTY_ONION_SKIN_NOTES}
        orientation={neckOrientation}
        pitchShiftSemitones={pitchShiftSemitones}
        tuning={activeTuning}
        tuningMidi={activeTuningMidi}
        onNoteClick={onNotePreview}
        scaleRoot={scaleRoot}
        scaleType={hasPracticeScaleSelection ? scaleType : 'off'}
        onScaleRootChange={onScaleRootChange}
        onScaleTypeChange={onScaleTypeChange}
        onNeckOrientationChange={onNeckOrientationChange}
        showScaleSelector={false}
      />
    ) : null,
    'tab-display': currentTab && shouldRenderTabDisplay ? (
      <TabDisplayModule
        text={tabText}
        chordDiagrams={currentTab.chordDiagrams ?? []}
        activeNotes={playback.activeNotes}
        autoScrollEnabled={isAutoScrollEnabled}
        onionSkinNotes={onionSkinNotes}
        notes={notes}
        repeatMarks={currentTab.repeatMarks}
        viewMode={viewMode}
        supplementalText={currentTab.supplementalText}
        onExportTab={onExportTab}
        onPrintTab={onPrintTab}
        onOpenSupplemental={onOpenSupplemental}
        onNoteClick={onNotePreview}
        onViewModeChange={onViewModeChange}
      />
    ) : null,
  };

  return (
    <>
      {activePage === 'practice' ? (
        <section className="workbench">
          <aside className="side-panel">
            <ModuleStack
              moduleIds={getPageModules('practice', 'sidebar')}
              modules={practiceModules}
            />
          </aside>

          <section className="main-panel">
            <ModuleStack
              moduleIds={getPageModules('practice', 'main')}
              modules={practiceModules}
            />
            {!currentTab ? (
              <EmptyPracticeState
                onLoadStarterTab={onLoadStarterTab}
                onOpenPasteDialog={onOpenPasteDialog}
              />
            ) : null}
          </section>
        </section>
      ) : null}

      {activePage === 'tiny-loops' ? (
        <TinyLoopsPage
          isDesktop={isDesktop}
          isModalOpen={isModalOpen || pendingTrackSelection}
          practiceVisualization={practiceVisualization}
          state={tinyLoopsState}
          tab={currentTab}
          playback={playback}
          currentTempo={currentTempo}
          capo={capo}
          transpose={transpose}
          pitchShiftSemitones={pitchShiftSemitones}
          tuning={activeTuning}
          tuningMidi={activeTuningMidi}
          isLeftHanded={isLeftHanded}
          neckOrientation={neckOrientation}
          scaleRoot={scaleRoot}
          viewMode={viewMode}
          isAutoScrollEnabled={isAutoScrollEnabled}
          preset={tinyLoopPreset}
          selection={tinyLoopSelection}
          savedLoops={savedLoops}
          practiceStats={practiceStats}
          isSoundEnabled={isSoundEnabled}
          isMetronomeEnabled={isMetronomeEnabled}
          metronomeVolume={metronomeVolume}
          isOnionSkinEnabled={isTinyLoopsOnionSkinEnabled}
          onionSkinDepth={onionSkinDepth}
          isCountInEnabled={isCountInEnabled}
          countInBars={countInBars}
          isSpeedRampEnabled={isTinyLoopSpeedRampEnabled}
          speedRampSettings={speedRampSettings}
          onNavigate={onNavigate}
          onNeckOrientationChange={onNeckOrientationChange}
          onNotePreview={onNotePreview}
          onPresetChange={onTinyLoopPresetChange}
          onScaleRootChange={onScaleRootChange}
          onScaleTypeChange={onScaleTypeChange}
          onSelectionChange={onTinyLoopSelectionChange}
          onSaveLoop={onSaveLoop}
          onDeleteSavedLoop={onDeleteSavedLoop}
          onTempoChange={onCurrentTempoChange}
          onSpeedRampSettingsChange={onSpeedRampSettingsChange}
          onToggleSpeedRamp={onToggleSpeedRamp}
          onToggleMetronome={onToggleMetronome}
          onToggleOnionSkin={onToggleTinyLoopsOnionSkin}
          onToggleSound={onToggleSound}
          onViewModeChange={onViewModeChange}
          onOpenSupplemental={onOpenSupplemental}
          onPracticeVisualizationChange={setPracticeVisualization}
        />
      ) : null}
    </>
  );
}

function EmptyPracticeState({
  onLoadStarterTab,
  onOpenPasteDialog,
}: {
  onLoadStarterTab: (starter: StarterTabDefinition) => void;
  onOpenPasteDialog: () => void;
}) {
  return (
    <section className="empty-practice-state" aria-label="No tab loaded">
      <div>
        <p className="eyebrow">Ready to practice</p>
        <h2>No tab loaded</h2>
        <p>
          Import a tab file, paste an ASCII tab (or press Ctrl+V), or try one of the built-in
          starter riffs below.
        </p>
        <div className="empty-practice-quick-actions">
          <button className="secondary-action" type="button" onClick={onOpenPasteDialog}>
            <ClipboardPaste size={15} />
            Paste ASCII tab
          </button>
        </div>
        <div className="starter-tabs-section">
          <p className="eyebrow">Try a built-in riff</p>
          <div className="starter-tabs-grid">
            {STARTER_TABS.map((starter) => (
              <button
                className="starter-tab-card"
                key={starter.id}
                type="button"
                onClick={() => onLoadStarterTab(starter)}
              >
                <span className="starter-tab-title">
                  <Music size={15} />
                  <strong>{starter.title}</strong>
                </span>
                <span className="starter-tab-subtitle">{starter.subtitle}</span>
                <span className="starter-tab-meta">
                  {starter.tuningLabel} · {starter.bpm} BPM
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
