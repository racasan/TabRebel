import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ProfilerOnRenderCallback,
} from 'react';
import { isSupportedAsciiFile, parseAsciiTab } from './parsing/asciiTab';
import {
  playGuitarNotePreview,
  type GuitarNotePosition,
} from './audio/guitarAudio';
import {
  getFreePatsStatus,
  stopFreePatsPlayer,
  subscribeToFreePatsStatus,
} from './audio/freePatsPlayer';
import {
  clampCapo,
  clampTranspose,
  getEffectivePitchShift,
  resolveTuningOpenMidi,
} from './audio/guitarTuning';
import type { GuitarTone } from './audio/guitarTone';
import {
  isSupportedGuitarProFile,
  parseGuitarProTrackChoices,
  type GuitarProTrackChoice,
} from './importers/guitarPro/guitarProImporter';
import {
  getImportRejectionMessage,
  NO_COMPATIBLE_GUITAR_TRACK_WARNING,
} from './importers/importValidation';
import {
  type TinyLoopPreset,
  type TinyLoopSelection,
} from './practice/tinyLoops';
import {
  normalizeSpeedRampSettings,
  type SpeedRampSettings,
} from './practice/speedRamp';
import { loadStarterTab, type StarterTabDefinition } from './practice/starterTabs';
import {
  clearLibrary,
  deleteLibraryItem,
  exportLibraryJson,
  importLibraryJson,
  loadLibrary,
  recordLibraryPracticeSession,
  saveLibraryItem,
  takeLibraryLoadWarning,
  updateLibraryItemFavorite,
  updateLibraryItemSavedLoops,
  updateLibraryItemSourceLocation,
  type LibraryWriteError,
} from './storage/libraryStore';
import {
  loadAppPreferences,
  resetAppPreferences,
  saveAppPreferences,
  type AppPreferences,
  type TabStringStyle,
} from './storage/preferencesStore';
import {
  type ScaleRoot,
  type ScaleType,
} from './components/guitarNeckModel';
import { formatFileName } from './utils/formatFileName';
import { desktopTabFileToFile } from './utils/desktopFile';
import { getImportSuccessMessage } from './utils/importSummary';
import { buildExportTabText, downloadTextFile, getExportFileName } from './utils/tabExport';
import type { DesktopTabFile } from './types/desktop';
import type { ImportedTab, LibraryItem, NeckOrientation, SavedLoop, ViewMode } from './types/tab';
import { LibraryPage } from './modules/LibraryPage';
import {
  GuitarProTrackDialog,
  KeyboardShortcutDialog,
  PasteTabDialog,
  SupplementalTextDialog,
} from './modules/AppDialogs';
import { ChordsPage } from './modules/ChordsPage';
import { SettingsPage } from './modules/SettingsPage';
import {
  ScalesPage,
  type ScalesPracticeSession,
} from './modules/ScalesPage';
import { type TinyLoopsState } from './modules/TinyLoopsPage';
import {
  ImportedTabSessionHost,
  type LoadedTabSessionSeed,
} from './modules/ImportedTabSessionHost';
import type { PracticeVisualization } from './modules/PracticeVisualizationControl';
import { APP_PAGES, isElectronDesktop, type AppPage } from './platform/platformServices';
import { DesktopAppShell } from './shell/DesktopAppShell';
export { GuitarNeckModule as GuitarNeck } from './modules/GuitarNeckModule';
export { TabDisplayModule as TabDisplay } from './modules/TabDisplayModule';

type VisualMode = AppPreferences['visualMode'];

interface PendingGuitarProImport {
  displayName: string;
  choices: GuitarProTrackChoice[];
}

const DEFAULT_SCALE_ROOT: ScaleRoot = 'C';
const DEFAULT_SCALE_TYPE: ScaleType = 'major';

interface AppProps {
  onShellRender?: ProfilerOnRenderCallback;
}

export default function App({ onShellRender }: AppProps = {}) {
  const [initialPreferences] = useState(() => loadAppPreferences());
  const [activePage, setActivePage] = useState<AppPage>('practice');
  const [loadedSessionSeed, setLoadedSessionSeed] = useState<LoadedTabSessionSeed | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(initialPreferences.defaultTabView);
  const [defaultTabView, setDefaultTabView] = useState<ViewMode>(initialPreferences.defaultTabView);
  const [neckOrientation, setNeckOrientation] = useState<NeckOrientation>(initialPreferences.neckOrientation);
  const [isLeftHanded, setIsLeftHanded] = useState(initialPreferences.isLeftHanded);
  const [currentTempo, setCurrentTempo] = useState(120);
  const [capo, setCapo] = useState(0);
  const [transpose, setTranspose] = useState(0);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(() => loadLibrary());
  const [libraryStatusMessage, setLibraryStatusMessage] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState('Load a .txt, .tab, .text, .gp3, .gp4, .gp5, .gpx, or .gp file to start practicing.');
  const [isSupplementalOpen, setIsSupplementalOpen] = useState(false);
  const [isShortcutHelpOpen, setIsShortcutHelpOpen] = useState(false);
  const [isPasteDialogOpen, setIsPasteDialogOpen] = useState(false);
  const [pasteErrorMessage, setPasteErrorMessage] = useState<string | null>(null);
  const [pendingGuitarProImport, setPendingGuitarProImport] = useState<PendingGuitarProImport | null>(null);
  const [isSoundEnabled, setIsSoundEnabled] = useState(initialPreferences.isSoundEnabled);
  const [isMetronomeEnabled, setIsMetronomeEnabled] = useState(initialPreferences.isMetronomeEnabled);
  const [visualMode, setVisualMode] = useState<VisualMode>(initialPreferences.visualMode);
  const [tabStringStyle, setTabStringStyle] = useState<TabStringStyle>(initialPreferences.tabStringStyle);
  const [guitarVolume, setGuitarVolume] = useState(initialPreferences.guitarVolume);
  const [guitarTone, setGuitarTone] = useState<GuitarTone>(initialPreferences.guitarTone);
  const [metronomeVolume, setMetronomeVolume] = useState(initialPreferences.metronomeVolume);
  const [isPracticeOnionSkinEnabled, setIsPracticeOnionSkinEnabled] = useState(
    initialPreferences.isPracticeOnionSkinEnabled,
  );
  const [isTinyLoopsOnionSkinEnabled, setIsTinyLoopsOnionSkinEnabled] = useState(
    initialPreferences.isTinyLoopsOnionSkinEnabled,
  );
  const [onionSkinDepth, setOnionSkinDepth] = useState(initialPreferences.onionSkinDepth);
  const [isAutoScrollEnabled, setIsAutoScrollEnabled] = useState(
    initialPreferences.isAutoScrollEnabled,
  );
  const [isCountInEnabled, setIsCountInEnabled] = useState(initialPreferences.isCountInEnabled);
  const [countInBars, setCountInBars] = useState(initialPreferences.countInBars);
  const [scaleRoot, setScaleRoot] = useState<ScaleRoot>(DEFAULT_SCALE_ROOT);
  const [scaleType, setScaleType] = useState<ScaleType>(DEFAULT_SCALE_TYPE);
  const [hasPracticeScaleSelection, setHasPracticeScaleSelection] = useState(false);
  const [scalesPracticeSession, setScalesPracticeSession] = useState<ScalesPracticeSession>({
    bars: 1,
    mode: 'scale-run',
    originalTempo: 120,
    scale: null,
  });
  const [scalesVisualization, setScalesVisualization] = useState<PracticeVisualization>('both');
  const [tinyLoopsState, setTinyLoopsState] = useState<TinyLoopsState>('empty');
  const [tinyLoopPreset, setTinyLoopPreset] = useState<TinyLoopPreset>('one-bar');
  const [tinyLoopSelection, setTinyLoopSelection] = useState<TinyLoopSelection | null>(null);
  const [isTinyLoopSpeedRampEnabled, setIsTinyLoopSpeedRampEnabled] = useState(false);
  const [speedRampSettings, setSpeedRampSettings] = useState<SpeedRampSettings>({
    increasePercent: initialPreferences.speedRampIncreasePercent,
    loopsPerIncrease: initialPreferences.speedRampLoopsPerIncrease,
    maximumPercent: initialPreferences.speedRampMaximumPercent,
  });

  const isDesktop = isElectronDesktop();
  const currentTab = loadedSessionSeed?.tab ?? null;
  const currentLibraryItem = useMemo(
    () => (currentTab ? libraryItems.find((item) => item.id === currentTab.id) ?? null : null),
    [currentTab, libraryItems],
  );
  const activeTuningMidi = useMemo(
    () => resolveTuningOpenMidi(currentTab?.tracks[0]?.tuning, currentTab?.tracks[0]?.tuningMidi),
    [currentTab],
  );
  const pitchShiftSemitones = getEffectivePitchShift(capo, transpose);
  const isModalOpen =
    isShortcutHelpOpen ||
    isPasteDialogOpen ||
    (isSupplementalOpen && currentTab !== null) ||
    pendingGuitarProImport !== null;
  const soundFontStatus = useSyncExternalStore(
    subscribeToFreePatsStatus,
    getFreePatsStatus,
    getFreePatsStatus,
  );

  useEffect(() => {
    saveAppPreferences({
      countInBars,
      defaultTabView,
      guitarTone,
      guitarVolume,
      isAutoScrollEnabled,
      isCountInEnabled,
      isLeftHanded,
      isMetronomeEnabled,
      isPracticeOnionSkinEnabled,
      isSoundEnabled,
      isTinyLoopsOnionSkinEnabled,
      metronomeVolume,
      neckOrientation,
      onionSkinDepth,
      speedRampIncreasePercent: speedRampSettings.increasePercent,
      speedRampLoopsPerIncrease: speedRampSettings.loopsPerIncrease,
      speedRampMaximumPercent: speedRampSettings.maximumPercent,
      tabStringStyle,
      visualMode,
    });
  }, [
    countInBars,
    defaultTabView,
    guitarTone,
    guitarVolume,
    isAutoScrollEnabled,
    isCountInEnabled,
    isLeftHanded,
    isMetronomeEnabled,
    isPracticeOnionSkinEnabled,
    isSoundEnabled,
    isTinyLoopsOnionSkinEnabled,
    metronomeVolume,
    neckOrientation,
    onionSkinDepth,
    speedRampSettings,
    tabStringStyle,
    visualMode,
  ]);

  useEffect(() => {
    const warning = takeLibraryLoadWarning();
    if (warning) setImportMessage(warning);
  }, []);

  // Reading a file is asynchronous, so only the most recent import may change the app.
  const importRequestRef = useRef(0);
  const handleFileRef = useRef(handleFile);
  handleFileRef.current = handleFile;
  // The desktop app hands over its launch file once, so a repeated effect reuses the request.
  const initialFileRequestRef = useRef<Promise<DesktopTabFile | null> | null>(null);

  // Windows "Open With" and command-line tab file opening via Electron IPC.
  useEffect(() => {
    const desktopApi = typeof window !== 'undefined' ? window.tabRebelDesktop : undefined;
    if (!desktopApi) return;

    let cancelled = false;
    initialFileRequestRef.current ??= desktopApi.getInitialTabFile?.() ?? Promise.resolve(null);
    initialFileRequestRef.current
      .then((initialFile) => {
        if (!cancelled && initialFile) {
          void handleFileRef.current(desktopTabFileToFile(initialFile));
        }
      })
      .catch(() => {
        if (!cancelled) setImportMessage('The tab file used to open TabRebel could not be read.');
      });

    const unsubscribe = desktopApi.onOpenedTabFile?.((openedFile) => {
      setActivePage('practice');
      void handleFileRef.current(desktopTabFileToFile(openedFile));
    });
    const unsubscribeErrors = desktopApi.onTabFileError?.((message) => {
      setActivePage('practice');
      setImportMessage(message);
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
      unsubscribeErrors?.();
    };
  }, []);

  // Direct Ctrl+V ASCII tab pasting when on Practice without an open modal or focused input.
  useEffect(() => {
    if (activePage !== 'practice' || isModalOpen) return;

    function handleWindowPaste(event: ClipboardEvent): void {
      if (isEditableTarget(event.target)) return;
      const text = event.clipboardData?.getData('text/plain');
      if (!text || text.trim().length < 18) return;

      const parsed = parseAsciiTab(text, 'Pasted tab.txt');
      if (getImportRejectionMessage(parsed)) return;

      event.preventDefault();
      commitImportedTab(parsed, 'Pasted tab');
    }

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [activePage, isModalOpen, defaultTabView, neckOrientation]);

  function previewNote(note: GuitarNotePosition): void {
    if (!isSoundEnabled) return;
    playGuitarNotePreview(
      note,
      guitarVolume,
      guitarTone,
      soundFontStatus,
      activePage === 'scales' ? undefined : activeTuningMidi,
      activePage === 'scales' ? 0 : pitchShiftSemitones,
    );
  }

  function changeGuitarTone(tone: GuitarTone): void {
    stopFreePatsPlayer();
    setGuitarTone(tone);
  }

  function handleResetSettings(): void {
    stopFreePatsPlayer();
    const defaults = resetAppPreferences();
    setDefaultTabView(defaults.defaultTabView);
    setViewMode(defaults.defaultTabView);
    setNeckOrientation(defaults.neckOrientation);
    setIsLeftHanded(defaults.isLeftHanded);
    setVisualMode(defaults.visualMode);
    setTabStringStyle(defaults.tabStringStyle);
    setGuitarTone(defaults.guitarTone);
    setGuitarVolume(defaults.guitarVolume);
    setMetronomeVolume(defaults.metronomeVolume);
    setIsSoundEnabled(defaults.isSoundEnabled);
    setIsMetronomeEnabled(defaults.isMetronomeEnabled);
    setIsPracticeOnionSkinEnabled(defaults.isPracticeOnionSkinEnabled);
    setIsTinyLoopsOnionSkinEnabled(defaults.isTinyLoopsOnionSkinEnabled);
    setOnionSkinDepth(defaults.onionSkinDepth);
    setIsAutoScrollEnabled(defaults.isAutoScrollEnabled);
    setIsCountInEnabled(defaults.isCountInEnabled);
    setCountInBars(defaults.countInBars);
    setSpeedRampSettings({
      increasePercent: defaults.speedRampIncreasePercent,
      loopsPerIncrease: defaults.speedRampLoopsPerIncrease,
      maximumPercent: defaults.speedRampMaximumPercent,
    });
  }

  async function handleFile(file: File) {
    const requestId = importRequestRef.current + 1;
    importRequestRef.current = requestId;
    const isCurrent = () => importRequestRef.current === requestId;

    if (!isSupportedAsciiFile(file.name) && !isSupportedGuitarProFile(file.name)) {
      setImportMessage('That file type is not supported yet. Please choose .txt, .tab, .text, .gp3, .gp4, .gp5, .gpx, or .gp.');
      return;
    }

    try {
      const displayName = formatFileName(file.name);
      if (isSupportedGuitarProFile(file.name)) {
        const choices = await parseGuitarProTrackChoices(await file.arrayBuffer(), file.name);
        if (!isCurrent()) return;
        if (choices.length === 0) {
          throw new Error(NO_COMPATIBLE_GUITAR_TRACK_WARNING);
        }
        if (choices.length > 1) {
          setPendingGuitarProImport({ displayName, choices });
          setImportMessage(`Choose one of ${choices.length} compatible guitar tracks from ${displayName}.`);
          return;
        }
        commitImportedTab(choices[0].tab, displayName);
        return;
      }

      const text = await file.text();
      if (isCurrent()) commitImportedTab(parseAsciiTab(text, file.name), displayName);
    } catch (error) {
      if (!isCurrent()) return;
      const message = error instanceof Error ? error.message : 'The file could not be imported.';
      setImportMessage(message);
    }
  }

  function handlePasteTabSubmit(rawText: string, customTitle: string): void {
    const trimmedTitle = customTitle.trim();
    const fileName = trimmedTitle ? `${trimmedTitle}.txt` : 'Pasted tab.txt';
    const parsed = parseAsciiTab(rawText, fileName);
    const tabWithTitle = trimmedTitle ? { ...parsed, title: trimmedTitle } : parsed;
    const rejectionMessage = getImportRejectionMessage(tabWithTitle);
    if (rejectionMessage) {
      setPasteErrorMessage(rejectionMessage);
      return;
    }
    commitImportedTab(tabWithTitle, trimmedTitle || 'Pasted tab');
    setIsPasteDialogOpen(false);
    setPasteErrorMessage(null);
  }

  function handleLoadStarterTab(starter: StarterTabDefinition): void {
    const tab = loadStarterTab(starter);
    commitImportedTab(tab, starter.title);
  }

  function commitImportedTab(parsed: ImportedTab, displayName: string): void {
    const rejectionMessage = getImportRejectionMessage(parsed);
    if (rejectionMessage) throw new Error(rejectionMessage);
    supersedePendingImport();
    setLoadedSessionSeed({
      tab: parsed,
      tempo: parsed.tempo.bpm,
      viewMode: defaultTabView,
      neckOrientation,
      playbackPosition: 0,
    });
    setCurrentTempo(parsed.tempo.bpm);
    setCapo(clampCapo(parsed.tracks[0]?.capo ?? 0));
    setTranspose(0);
    setViewMode(defaultTabView);
    setHasPracticeScaleSelection(false);
    setTinyLoopPreset('one-bar');
    setTinyLoopSelection(null);
    setTinyLoopsState('imported');
    setImportMessage(getImportSuccessMessage(parsed, displayName));
  }

  function supersedePendingImport(): void {
    importRequestRef.current += 1;
    setPendingGuitarProImport(null);
  }

  function selectGuitarProTrack(choice: GuitarProTrackChoice): void {
    const pendingImport = pendingGuitarProImport;
    if (!pendingImport) return;
    try {
      commitImportedTab(choice.tab, pendingImport.displayName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The selected track could not be imported.';
      setImportMessage(message);
    }
  }

  function cancelGuitarProTrackSelection(): void {
    setPendingGuitarProImport(null);
    setImportMessage('Track selection canceled. No new tab was loaded.');
  }

  async function chooseDesktopFile() {
    try {
      const desktopFile = await window.tabRebelDesktop?.openTabFile();
      if (desktopFile) await handleFile(desktopTabFileToFile(desktopFile));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The native file picker could not be opened.';
      setImportMessage(message);
    }
  }

  function saveCurrentTab(playbackPosition: number) {
    if (!currentTab) return;
    const result = saveLibraryItem(currentTab, currentTempo, viewMode, neckOrientation, playbackPosition);
    setLibraryItems(result.items);
    setImportMessage(result.ok
      ? `${formatFileName(currentTab.title)} was saved to the local library.`
      : getLibraryWriteWarning(result.error));
  }

  function openLibraryItem(item: LibraryItem) {
    supersedePendingImport();
    setLoadedSessionSeed({
      tab: item.tab,
      tempo: item.lastUsedTempo,
      viewMode: item.lastViewMode,
      neckOrientation: item.lastNeckOrientation,
      playbackPosition: item.lastPlaybackPosition,
    });
    setCurrentTempo(item.lastUsedTempo);
    setCapo(clampCapo(item.tab.tracks[0]?.capo ?? 0));
    setTranspose(0);
    setViewMode(item.lastViewMode);
    setNeckOrientation(item.lastNeckOrientation);
    setHasPracticeScaleSelection(false);
    setTinyLoopPreset('one-bar');
    setTinyLoopSelection(null);
    setTinyLoopsState('imported');
    setActivePage('practice');
    const result = saveLibraryItem(item.tab, item.lastUsedTempo, item.lastViewMode, item.lastNeckOrientation, item.lastPlaybackPosition);
    setLibraryItems(result.items);
    if (!result.ok) setImportMessage(getLibraryWriteWarning(result.error));
  }

  function handleSaveNamedLoop(name: string, startStepIndex: number, endStepIndex: number): void {
    if (!currentTab) return;
    // Ensure the tab is in the library so named loops persist across sessions.
    let existingLoops = currentLibraryItem?.savedLoops ?? [];
    if (!currentLibraryItem) {
      const saved = saveLibraryItem(currentTab, currentTempo, viewMode, neckOrientation, startStepIndex);
      setLibraryItems(saved.items);
      if (!saved.ok) {
        setImportMessage(getLibraryWriteWarning(saved.error));
        return;
      }
      existingLoops = saved.value.savedLoops ?? [];
    }

    const newLoop: SavedLoop = {
      id: `loop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      startStepIndex,
      endStepIndex,
      createdAt: new Date().toISOString(),
    };
    applyLibraryMutationResult(
      updateLibraryItemSavedLoops(currentTab.id, [...existingLoops, newLoop]),
    );
  }

  function handleDeleteNamedLoop(loopId: string): void {
    if (!currentTab || !currentLibraryItem) return;
    const nextLoops = (currentLibraryItem.savedLoops ?? []).filter((loop) => loop.id !== loopId);
    applyLibraryMutationResult(updateLibraryItemSavedLoops(currentTab.id, nextLoops));
  }

  function handleRecordPractice(tabId: string, session: { bpm: number; durationMs: number }): void {
    applyLibraryMutationResult(recordLibraryPracticeSession(tabId, session));
  }

  function handleExportTab(): void {
    if (!currentTab) return;
    const content = buildExportTabText(currentTab, viewMode, { capo, transpose });
    downloadTextFile(getExportFileName(currentTab, viewMode), content);
  }

  function handlePrintTab(): void {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  function handleExportLibrary(): void {
    const content = exportLibraryJson();
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`tabrebel-library-${dateStamp}.json`, content);
    setLibraryStatusMessage('Library backup exported as JSON.');
  }

  function handleImportLibrary(rawJson: string): void {
    const result = importLibraryJson(rawJson);
    setLibraryItems(result.items);
    if (result.ok) {
      setLibraryStatusMessage(
        `Imported ${result.value} ${result.value === 1 ? 'tab' : 'tabs'} from backup.`,
      );
    } else {
      setLibraryStatusMessage(result.error.message);
    }
  }

  function handleImportLibraryError(): void {
    setLibraryStatusMessage('The backup file could not be read.');
  }

  function handleClearLibrary(): void {
    const result = clearLibrary();
    setLibraryItems(result.items);
    setLibraryStatusMessage(
      result.ok
        ? `Cleared ${result.value} saved ${result.value === 1 ? 'tab' : 'tabs'} from this device.`
        : getLibraryWriteWarning(result.error),
    );
  }

  function removeLibraryItem(id: string) {
    applyLibraryMutationResult(deleteLibraryItem(id));
  }

  function changeLibraryItemFavorite(id: string, isFavorite: boolean) {
    applyLibraryMutationResult(updateLibraryItemFavorite(id, isFavorite));
  }

  function changeLibraryItemLocation(id: string, sourceLocation: string) {
    applyLibraryMutationResult(updateLibraryItemSourceLocation(id, sourceLocation));
  }

  function applyLibraryMutationResult(result: { items: LibraryItem[]; ok: boolean; error?: LibraryWriteError }) {
    setLibraryItems(result.items);
    if (!result.ok && result.error) setImportMessage(getLibraryWriteWarning(result.error));
  }

  function selectScaleRoot(root: ScaleRoot) {
    setScaleRoot(root);
    setHasPracticeScaleSelection(true);
  }

  function selectScaleType(type: ScaleType) {
    setScaleType(type);
    setHasPracticeScaleSelection(true);
  }

  return (
    <main
      className={[
        'app-shell',
        visualMode === 'dark' ? 'theme-dark' : '',
        tabStringStyle === 'solid' ? 'tab-string-style-solid' : '',
      ].filter(Boolean).join(' ')}
    >
      <DesktopAppShell
        activePage={activePage}
        pages={APP_PAGES}
        onOpenShortcutHelp={() => setIsShortcutHelpOpen(true)}
        onPageChange={(page) => {
          setLibraryStatusMessage(null);
          setActivePage(page);
        }}
        onShellRender={onShellRender}
      >
        <section className="page-frame" role="tabpanel" aria-label={`${APP_PAGES.find((page) => page.id === activePage)?.label} page`}>
          <ImportedTabSessionHost
            activePage={activePage}
            isDesktop={isDesktop}
            isModalOpen={isModalOpen}
            seed={loadedSessionSeed}
            currentTempo={currentTempo}
            capo={capo}
            transpose={transpose}
            isLeftHanded={isLeftHanded}
            viewMode={viewMode}
            neckOrientation={neckOrientation}
            scaleRoot={scaleRoot}
            scaleType={scaleType}
            hasPracticeScaleSelection={hasPracticeScaleSelection}
            tinyLoopsState={tinyLoopsState}
            tinyLoopPreset={tinyLoopPreset}
            tinyLoopSelection={tinyLoopSelection}
            savedLoops={currentLibraryItem?.savedLoops ?? []}
            practiceStats={currentLibraryItem?.practiceStats}
            isTinyLoopSpeedRampEnabled={isTinyLoopSpeedRampEnabled}
            speedRampSettings={speedRampSettings}
            isAutoScrollEnabled={isAutoScrollEnabled}
            isSoundEnabled={isSoundEnabled}
            isMetronomeEnabled={isMetronomeEnabled}
            metronomeVolume={metronomeVolume}
            isPracticeOnionSkinEnabled={isPracticeOnionSkinEnabled}
            isTinyLoopsOnionSkinEnabled={isTinyLoopsOnionSkinEnabled}
            onionSkinDepth={onionSkinDepth}
            isCountInEnabled={isCountInEnabled}
            countInBars={countInBars}
            guitarVolume={guitarVolume}
            guitarTone={guitarTone}
            pendingTrackSelection={pendingGuitarProImport !== null}
            importMessage={importMessage}
            libraryItems={libraryItems}
            onFile={handleFile}
            onChooseFile={typeof window !== 'undefined' && window.tabRebelDesktop ? chooseDesktopFile : undefined}
            onOpenPasteDialog={() => {
              setPasteErrorMessage(null);
              setIsPasteDialogOpen(true);
            }}
            onLoadStarterTab={handleLoadStarterTab}
            onSave={saveCurrentTab}
            onOpenLibraryItem={openLibraryItem}
            onFavoriteChange={changeLibraryItemFavorite}
            onNavigate={setActivePage}
            onCurrentTempoChange={setCurrentTempo}
            onCapoChange={(value) => setCapo(clampCapo(value))}
            onTransposeChange={(value) => setTranspose(clampTranspose(value))}
            onViewModeChange={setViewMode}
            onNeckOrientationChange={setNeckOrientation}
            onScaleRootChange={setScaleRoot}
            onScaleTypeChange={setScaleType}
            onTinyLoopPresetChange={setTinyLoopPreset}
            onTinyLoopSelectionChange={setTinyLoopSelection}
            onSaveLoop={handleSaveNamedLoop}
            onDeleteSavedLoop={handleDeleteNamedLoop}
            onRecordPractice={handleRecordPractice}
            onSpeedRampSettingsChange={(settings) => {
              setSpeedRampSettings(normalizeSpeedRampSettings(settings));
            }}
            onToggleSpeedRamp={() => {
              setIsTinyLoopSpeedRampEnabled((enabled) => !enabled);
            }}
            onToggleMetronome={() => setIsMetronomeEnabled((enabled) => !enabled)}
            onTogglePracticeOnionSkin={() => {
              setIsPracticeOnionSkinEnabled((enabled) => !enabled);
            }}
            onToggleTinyLoopsOnionSkin={() => {
              setIsTinyLoopsOnionSkinEnabled((enabled) => !enabled);
            }}
            onToggleSound={() => setIsSoundEnabled((enabled) => !enabled)}
            onNotePreview={previewNote}
            onExportTab={handleExportTab}
            onPrintTab={handlePrintTab}
            onOpenSupplemental={() => setIsSupplementalOpen(true)}
          />

          {activePage === 'library' ? (
            <LibraryPage
              items={libraryItems}
              statusMessage={libraryStatusMessage}
              onClearLibrary={handleClearLibrary}
              onDelete={removeLibraryItem}
              onExportLibrary={handleExportLibrary}
              onFavoriteChange={changeLibraryItemFavorite}
              onImportLibrary={handleImportLibrary}
            onImportLibraryError={handleImportLibraryError}
              onLocationChange={changeLibraryItemLocation}
              onOpen={openLibraryItem}
            />
          ) : null}

          {activePage === 'scales' ? (
            <ScalesPage
              currentTempo={currentTempo}
              guitarTone={guitarTone}
              guitarVolume={guitarVolume}
              isLeftHanded={isLeftHanded}
              isMetronomeEnabled={isMetronomeEnabled}
              isModalOpen={isModalOpen}
              isSoundEnabled={isSoundEnabled}
              metronomeVolume={metronomeVolume}
              neckOrientation={neckOrientation}
              practiceSession={scalesPracticeSession}
              scaleRoot={scaleRoot}
              scaleType={scaleType}
              visualization={scalesVisualization}
              viewMode={viewMode}
              isAutoScrollEnabled={isAutoScrollEnabled}
              onNeckOrientationChange={setNeckOrientation}
              onNotePreview={previewNote}
              onPracticeSessionChange={setScalesPracticeSession}
              onScaleRootChange={selectScaleRoot}
              onScaleTypeChange={selectScaleType}
              onTempoChange={setCurrentTempo}
              onToggleMetronome={() => setIsMetronomeEnabled((enabled) => !enabled)}
              onToggleSound={() => setIsSoundEnabled((enabled) => !enabled)}
              onVisualizationChange={setScalesVisualization}
              onViewModeChange={setViewMode}
            />
          ) : null}

          {activePage === 'chords' ? <ChordsPage /> : null}

          {activePage === 'settings' ? (
            <SettingsPage
              defaultTabView={defaultTabView}
              guitarTone={guitarTone}
              soundFontStatus={soundFontStatus}
              isSoundEnabled={isSoundEnabled}
              isMetronomeEnabled={isMetronomeEnabled}
              isLeftHanded={isLeftHanded}
              neckOrientation={neckOrientation}
              visualMode={visualMode}
              tabStringStyle={tabStringStyle}
              guitarVolume={guitarVolume}
              metronomeVolume={metronomeVolume}
              isOnionSkinEnabled={isPracticeOnionSkinEnabled}
              onionSkinDepth={onionSkinDepth}
              isCountInEnabled={isCountInEnabled}
              isAutoScrollEnabled={isAutoScrollEnabled}
              countInBars={countInBars}
              onToggleSound={() => setIsSoundEnabled((enabled) => !enabled)}
              onToggleMetronome={() => setIsMetronomeEnabled((enabled) => !enabled)}
              onToggleOnionSkin={() => setIsPracticeOnionSkinEnabled((enabled) => !enabled)}
              onToggleCountIn={() => setIsCountInEnabled((enabled) => !enabled)}
              onToggleAutoScroll={() => setIsAutoScrollEnabled((enabled) => !enabled)}
              onToggleLeftHanded={() => setIsLeftHanded((enabled) => !enabled)}
              onDefaultTabViewChange={setDefaultTabView}
              onNeckOrientationChange={setNeckOrientation}
              onVisualModeChange={setVisualMode}
              onTabStringStyleChange={setTabStringStyle}
              onGuitarVolumeChange={setGuitarVolume}
              onGuitarToneChange={changeGuitarTone}
              onMetronomeVolumeChange={setMetronomeVolume}
              onOnionSkinDepthChange={setOnionSkinDepth}
              onCountInBarsChange={setCountInBars}
              onResetSettings={handleResetSettings}
            />
          ) : null}
        </section>
      </DesktopAppShell>
      {isSupplementalOpen && currentTab ? (
        <SupplementalTextDialog
          title={currentTab.title}
          text={currentTab.supplementalText}
          onClose={() => setIsSupplementalOpen(false)}
        />
      ) : null}
      {isPasteDialogOpen ? (
        <PasteTabDialog
          errorMessage={pasteErrorMessage}
          onCancel={() => {
            setIsPasteDialogOpen(false);
            setPasteErrorMessage(null);
          }}
          onSubmit={handlePasteTabSubmit}
        />
      ) : null}
      {pendingGuitarProImport ? (
        <GuitarProTrackDialog
          choices={pendingGuitarProImport.choices}
          fileName={pendingGuitarProImport.displayName}
          onCancel={cancelGuitarProTrackSelection}
          onSelect={selectGuitarProTrack}
        />
      ) : null}
      {isShortcutHelpOpen ? (
        <KeyboardShortcutDialog onClose={() => setIsShortcutHelpOpen(false)} />
      ) : null}
    </main>
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  return (
    target.isContentEditable ||
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT'
  );
}

function getLibraryWriteWarning(error: LibraryWriteError): string {
  if (error.kind === 'quota') {
    return 'The library could not be updated because this device has no available browser storage. Your existing saved tabs are unchanged.';
  }
  return 'The library could not be updated. Your existing saved tabs are unchanged. Please try again.';
}
