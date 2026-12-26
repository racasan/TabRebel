import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Download, NotebookText, Printer } from 'lucide-react';
import type { ChordDiagram, TabNoteEvent, TabRepeatMark, ViewMode } from '../types/tab';
import { getPagedScrollPosition, shouldResetTabScroll } from '../utils/tabAutoScroll';
import {
  getActiveTabCells,
  getDisplayNotesForTabView,
  getOnionSkinTabCells,
  type OnionSkinNoteDepth,
} from '../utils/tabHighlight';
import { getTechniqueHints } from '../utils/tabTechniques';
import {
  getTimelineRangeFromScroll,
  getTimelineScrollLeft,
  getTimelineZoom,
  type TimelineViewportRange,
} from '../utils/timelineViewport';
import { ChordDiagramStrip } from './ChordDiagramModule';
import { buildTabRenderModel, type TabRenderModel } from './tabRenderModel';
import { TimelineViewportNavigator } from './TimelineViewportNavigator';
import { SegmentedControl } from './ViewPlayControlModule';

export interface TabDisplayModuleProps {
  text: string;
  chordDiagrams: ChordDiagram[];
  activeNotes: TabNoteEvent[];
  alignViewControlToEnd?: boolean;
  autoScrollEnabled?: boolean;
  onionSkinNotes?: OnionSkinNoteDepth[];
  loopSelection?: TabLoopSelectionHighlight;
  marqueeNoteIds?: string[];
  notes?: TabNoteEvent[];
  repeatMarks?: readonly TabRepeatMark[];
  viewMode: ViewMode;
  showHeadingActions?: boolean;
  showFileNotes?: boolean;
  showTimelineNavigator?: boolean;
  supplementalText: string;
  onExportTab?: () => void;
  onPrintTab?: () => void;
  onOpenSupplemental: () => void;
  onMarqueeSelection?: (noteIds: string[]) => void;
  onNoteClick?: (note: TabNoteEvent) => void;
  onTimelineViewportResize?: () => void;
  onViewModeChange?: (viewMode: ViewMode) => void;
}

export interface TabLoopSelectionHighlight {
  key?: string;
  selectedNotes: TabNoteEvent[];
  startNotes: TabNoteEvent[];
  endNotes: TabNoteEvent[];
}

interface MarqueePoint {
  x: number;
  y: number;
}

interface MarqueeRectangle {
  height: number;
  left: number;
  top: number;
  width: number;
}

interface ActiveMarqueeDrag {
  currentClientX: number;
  currentClientY: number;
  moved: boolean;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startContentPoint: MarqueePoint;
}

export interface TabScrollLineGeometry {
  columnWidth: number;
  contentLeft: number;
  contentTop: number;
  height: number;
  prefixLength: number;
}

export interface TabScrollGeometry {
  clientHeight: number;
  clientWidth: number;
  lines: Map<number, TabScrollLineGeometry>;
  maximumScrollLeft: number;
  protectedLeftWidth: number;
}

const MARQUEE_DRAG_THRESHOLD = 5;
const MARQUEE_EDGE_SCROLL_ZONE = 32;
const MARQUEE_MAX_SCROLL_PER_FRAME = 18;
const MARQUEE_PERSISTENT_PADDING = 5;
const EMPTY_ONION_SKIN: OnionSkinNoteDepth[] = [];
const EMPTY_MARQUEE_IDS: string[] = [];
const EMPTY_NOTES: TabNoteEvent[] = [];
const HIGHLIGHT_CLASSES = [
  'active-tab-note',
  'loop-selected-note',
  'loop-start-note',
  'loop-end-note',
  'onion-skin-note',
  'onion-skin-depth-1',
  'onion-skin-depth-2',
  'onion-skin-depth-3',
  'onion-skin-depth-4',
];

export function TabDisplayModule({
  text,
  chordDiagrams,
  activeNotes,
  alignViewControlToEnd = false,
  autoScrollEnabled = true,
  onionSkinNotes = EMPTY_ONION_SKIN,
  loopSelection,
  marqueeNoteIds = EMPTY_MARQUEE_IDS,
  notes = EMPTY_NOTES,
  repeatMarks,
  viewMode,
  showHeadingActions = true,
  showFileNotes = true,
  showTimelineNavigator = false,
  supplementalText,
  onExportTab,
  onPrintTab,
  onOpenSupplemental,
  onMarqueeSelection,
  onNoteClick,
  onTimelineViewportResize,
  onViewModeChange,
}: TabDisplayModuleProps) {
  const tabDisplayRef = useRef<HTMLPreElement>(null);
  const marqueeDragRef = useRef<ActiveMarqueeDrag | null>(null);
  const marqueeAutoScrollFrameRef = useRef<number | null>(null);
  const marqueeRefreshFrameRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const previousTextRef = useRef<string | undefined>(undefined);
  const isApplyingTimelineScrollRef = useRef(false);
  const timelineScrollFrameRef = useRef<number | null>(null);
  const followScrollFrameRef = useRef<number | null>(null);
  const cellElementIndexRef = useRef(new Map<string, HTMLElement>());
  const noteElementsByIdRef = useRef(new Map<string, HTMLElement[]>());
  const lineElementIndexRef = useRef(new Map<number, HTMLElement>());
  const scrollGeometryRef = useRef<TabScrollGeometry | null>(null);
  const persistentMarqueeContentRectRef = useRef<MarqueeRectangle | null>(null);
  const activeCellKeysRef = useRef(new Set<string>());
  const onionSkinCellKeysRef = useRef(new Set<string>());
  const loopCellKeysRef = useRef(new Set<string>());
  const activeLineIndexesRef = useRef(new Set<number>());
  const [timelineRange, setTimelineRange] = useState<TimelineViewportRange>({ start: 0, end: 1 });
  const [baselineTimelineWidth, setBaselineTimelineWidth] = useState(1);
  const [marqueeRectangle, setMarqueeRectangle] = useState<MarqueeRectangle | null>(null);

  const displayNotes = useMemo(
    () => getDisplayNotesForTabView(activeNotes, viewMode),
    [activeNotes, viewMode],
  );
  const activeCells = useMemo(() => getActiveTabCells(displayNotes), [displayNotes]);
  const onionSkinCells = useMemo(() => {
    const displayOnionSkinNotes = onionSkinNotes.map(({ depth, notes: stepNotes }) => ({
      depth,
      notes: getDisplayNotesForTabView(stepNotes, viewMode),
    }));
    return getOnionSkinTabCells(displayOnionSkinNotes);
  }, [onionSkinNotes, viewMode]);
  const activeLines = useMemo(
    () => new Set(displayNotes.map((note) => note.sourceLine)),
    [displayNotes],
  );

  const loopSelectionKey = useMemo(
    () => loopSelection?.key ?? [
      ...(loopSelection?.selectedNotes ?? []).map((note) => note.id),
      '|',
      ...(loopSelection?.startNotes ?? []).map((note) => note.id),
      '|',
      ...(loopSelection?.endNotes ?? []).map((note) => note.id),
    ].join(':'),
    [loopSelection],
  );
  const loopSelectionRef = useRef(loopSelection);
  loopSelectionRef.current = loopSelection;

  const renderModel = useMemo(
    () => buildTabRenderModel({ notes, repeatMarks, text, viewMode }),
    [notes, repeatMarks, text, viewMode],
  );
  const minimumTimelineWidth = 1 / Math.max(1, renderModel.timelineColumnCount);
  const timelineZoom = showTimelineNavigator
    ? getTimelineZoom(baselineTimelineWidth, timelineRange)
    : 1;
  const activeNoteKey = useMemo(
    () => displayNotes.map((note) => `${note.id}:${note.sourceLine}:${note.sourceColumn}:${note.fret}`).join('|'),
    [displayNotes],
  );
  const marqueeNoteKey = useMemo(() => marqueeNoteIds.join('|'), [marqueeNoteIds]);
  const marqueeNoteIdsRef = useRef(marqueeNoteIds);
  marqueeNoteIdsRef.current = marqueeNoteIds;

  function getContentPoint(clientX: number, clientY: number): MarqueePoint | null {
    const container = tabDisplayRef.current;
    if (!container) return null;

    const bounds = container.getBoundingClientRect();
    return {
      x: clamp(clientX, bounds.left, bounds.right) - bounds.left + container.scrollLeft,
      y: clamp(clientY, bounds.top, bounds.bottom) - bounds.top + container.scrollTop,
    };
  }

  function showContentRectangle(rectangle: MarqueeRectangle): void {
    const container = tabDisplayRef.current;
    if (!container) return;
    setMarqueeRectangle({
      height: rectangle.height,
      left: rectangle.left - container.scrollLeft,
      top: rectangle.top - container.scrollTop,
      width: rectangle.width,
    });
  }

  function updateLiveMarqueeRectangle(): void {
    const drag = marqueeDragRef.current;
    if (!drag?.moved) return;
    const currentPoint = getContentPoint(drag.currentClientX, drag.currentClientY);
    if (!currentPoint) return;
    showContentRectangle(getRectangleBetween(drag.startContentPoint, currentPoint));
  }

  const refreshPersistentMarqueeRectangle = useCallback((): void => {
    if (marqueeDragRef.current?.moved) return;
    const currentMarqueeNoteIds = marqueeNoteIdsRef.current;
    if (currentMarqueeNoteIds.length === 0) {
      persistentMarqueeContentRectRef.current = null;
      setMarqueeRectangle(null);
      return;
    }

    const container = tabDisplayRef.current;
    if (!container) return;

    const containerBounds = container.getBoundingClientRect();
    const scrollLeft = container.scrollLeft;
    const scrollTop = container.scrollTop;
    const noteElementsById = noteElementsByIdRef.current;
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < currentMarqueeNoteIds.length; i += 1) {
      const elements = noteElementsById.get(currentMarqueeNoteIds[i]);
      if (!elements) continue;
      for (let j = 0; j < elements.length; j += 1) {
        const bounds = elements[j].getBoundingClientRect();
        const rectLeft = bounds.left - containerBounds.left + scrollLeft;
        const rectTop = bounds.top - containerBounds.top + scrollTop;
        const rectRight = rectLeft + bounds.width;
        const rectBottom = rectTop + bounds.height;
        if (rectLeft < left) left = rectLeft;
        if (rectTop < top) top = rectTop;
        if (rectRight > right) right = rectRight;
        if (rectBottom > bottom) bottom = rectBottom;
      }
    }

    if (!Number.isFinite(left)) {
      persistentMarqueeContentRectRef.current = null;
      setMarqueeRectangle(null);
      return;
    }

    const contentRect: MarqueeRectangle = {
      height: bottom - top + MARQUEE_PERSISTENT_PADDING * 2,
      left: left - MARQUEE_PERSISTENT_PADDING,
      top: top - MARQUEE_PERSISTENT_PADDING,
      width: right - left + MARQUEE_PERSISTENT_PADDING * 2,
    };
    persistentMarqueeContentRectRef.current = contentRect;
    showContentRectangle(contentRect);
  }, []);

  function syncPersistentMarqueeToScroll(): void {
    if (marqueeDragRef.current?.moved) return;
    const cached = persistentMarqueeContentRectRef.current;
    if (!cached) {
      if (marqueeNoteIdsRef.current.length > 0) {
        refreshPersistentMarqueeRectangle();
      }
      return;
    }
    showContentRectangle(cached);
  }

  function scheduleMarqueeRefresh(): void {
    if (marqueeRefreshFrameRef.current !== null) {
      cancelAnimationFrame(marqueeRefreshFrameRef.current);
    }
    marqueeRefreshFrameRef.current = requestAnimationFrame(() => {
      marqueeRefreshFrameRef.current = null;
      refreshPersistentMarqueeRectangle();
    });
  }

  function getMarqueeHitNoteIds(rectangle: MarqueeRectangle): string[] {
    const container = tabDisplayRef.current;
    if (!container) return [];

    const containerBounds = container.getBoundingClientRect();
    const scrollLeft = container.scrollLeft;
    const scrollTop = container.scrollTop;
    const hitIds: string[] = [];

    noteElementsByIdRef.current.forEach((elements, noteId) => {
      for (let index = 0; index < elements.length; index += 1) {
        const bounds = elements[index].getBoundingClientRect();
        const noteRectangle: MarqueeRectangle = {
          height: bounds.height,
          left: bounds.left - containerBounds.left + scrollLeft,
          top: bounds.top - containerBounds.top + scrollTop,
          width: bounds.width,
        };
        if (rectanglesIntersect(rectangle, noteRectangle)) {
          hitIds.push(noteId);
          break;
        }
      }
    });
    return hitIds;
  }

  function stopMarqueeAutoScroll(): void {
    if (marqueeAutoScrollFrameRef.current === null) return;
    cancelAnimationFrame(marqueeAutoScrollFrameRef.current);
    marqueeAutoScrollFrameRef.current = null;
  }

  function continueMarqueeAutoScroll(): void {
    marqueeAutoScrollFrameRef.current = null;
    const container = tabDisplayRef.current;
    const drag = marqueeDragRef.current;
    if (!container || !drag?.moved) return;

    const bounds = container.getBoundingClientRect();
    const leftProximity = bounds.left + MARQUEE_EDGE_SCROLL_ZONE - drag.currentClientX;
    const rightProximity = drag.currentClientX - (bounds.right - MARQUEE_EDGE_SCROLL_ZONE);
    let delta = 0;
    if (leftProximity > 0) {
      delta = -Math.ceil(
        Math.min(1, leftProximity / MARQUEE_EDGE_SCROLL_ZONE) * MARQUEE_MAX_SCROLL_PER_FRAME,
      );
    } else if (rightProximity > 0) {
      delta = Math.ceil(
        Math.min(1, rightProximity / MARQUEE_EDGE_SCROLL_ZONE) * MARQUEE_MAX_SCROLL_PER_FRAME,
      );
    }

    const maximumScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const nextScrollLeft = clamp(container.scrollLeft + delta, 0, maximumScrollLeft);
    if (delta !== 0 && nextScrollLeft !== container.scrollLeft) {
      container.scrollLeft = nextScrollLeft;
      handleTimelineScroll();
      updateLiveMarqueeRectangle();
      marqueeAutoScrollFrameRef.current = requestAnimationFrame(continueMarqueeAutoScroll);
    }
  }

  function scheduleMarqueeAutoScroll(): void {
    if (marqueeAutoScrollFrameRef.current !== null) return;
    marqueeAutoScrollFrameRef.current = requestAnimationFrame(continueMarqueeAutoScroll);
  }

  function beginMarquee(event: ReactPointerEvent<HTMLPreElement>): void {
    if (!onMarqueeSelection || event.button !== 0 || event.isPrimary === false) return;
    const startContentPoint = getContentPoint(event.clientX, event.clientY);
    if (!startContentPoint) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    marqueeDragRef.current = {
      currentClientX: event.clientX,
      currentClientY: event.clientY,
      moved: false,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startContentPoint,
    };
  }

  function continueMarquee(event: ReactPointerEvent<HTMLPreElement>): void {
    const drag = marqueeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    drag.currentClientX = event.clientX;
    drag.currentClientY = event.clientY;
    if (!drag.moved) {
      drag.moved = Math.hypot(
        event.clientX - drag.startClientX,
        event.clientY - drag.startClientY,
      ) >= MARQUEE_DRAG_THRESHOLD;
    }
    if (!drag.moved) return;

    event.preventDefault();
    updateLiveMarqueeRectangle();
    scheduleMarqueeAutoScroll();
  }

  function finishMarquee(event: ReactPointerEvent<HTMLPreElement>): void {
    const drag = marqueeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    stopMarqueeAutoScroll();
    marqueeDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag.moved) {
      refreshPersistentMarqueeRectangle();
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    suppressNextClickRef.current = true;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
    }
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, 0);

    const currentPoint = getContentPoint(drag.currentClientX, drag.currentClientY);
    const selectionRectangle = currentPoint
      ? getRectangleBetween(drag.startContentPoint, currentPoint)
      : null;
    const hitNoteIds = selectionRectangle ? getMarqueeHitNoteIds(selectionRectangle) : [];
    if (hitNoteIds.length > 0) {
      onMarqueeSelection?.(hitNoteIds);
      return;
    }
    refreshPersistentMarqueeRectangle();
  }

  function cancelMarquee(event: ReactPointerEvent<HTMLPreElement>): void {
    if (marqueeDragRef.current?.pointerId !== event.pointerId) return;
    stopMarqueeAutoScroll();
    marqueeDragRef.current = null;
    setMarqueeRectangle(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    scheduleMarqueeRefresh();
  }

  function suppressClickAfterMarquee(event: ReactMouseEvent<HTMLPreElement>): void {
    if (!suppressNextClickRef.current) return;
    suppressNextClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function handleDelegatedNoteClick(event: ReactMouseEvent<HTMLPreElement>): void {
    if (!onNoteClick || !(event.target instanceof Element)) return;
    const cell = event.target.closest<HTMLElement>('[data-playable-note-id]');
    const noteId = cell?.dataset.playableNoteId;
    const note = noteId ? renderModel.noteById.get(noteId) : undefined;
    if (note) onNoteClick(note);
  }

  const refreshScrollGeometry = useCallback(() => {
    const container = tabDisplayRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const stickyLabel = container.querySelector<HTMLElement>('.sticky-string-label');
    const lines = new Map<number, TabScrollLineGeometry>();

    renderModel.lines.forEach((line) => {
      const lineElement = lineElementIndexRef.current.get(line.lineIndex);
      const timelineContent = lineElement?.querySelector<HTMLElement>('.tab-timeline-content');
      const singleCell = timelineContent?.querySelector<HTMLElement>('.tab-character:not(.tab-character-run)');
      const measuredCell = singleCell ?? timelineContent?.querySelector<HTMLElement>('.tab-character');
      if (!lineElement || !timelineContent || !measuredCell) return;

      const lineRect = lineElement.getBoundingClientRect();
      const timelineRect = timelineContent.getBoundingClientRect();
      const measuredColumns = singleCell ? 1 : Math.max(1, measuredCell.textContent?.length ?? 1);
      const columnWidth = measuredCell.getBoundingClientRect().width / measuredColumns;
      if (columnWidth <= 0) return;

      lines.set(line.lineIndex, {
        columnWidth,
        contentLeft: container.scrollLeft + timelineRect.left - containerRect.left,
        contentTop: container.scrollTop + lineRect.top - containerRect.top,
        height: lineRect.height,
        prefixLength: line.prefixLength,
      });
    });

    scrollGeometryRef.current = {
      clientHeight: container.clientHeight,
      clientWidth: container.clientWidth,
      lines,
      maximumScrollLeft: Math.max(0, container.scrollWidth - container.clientWidth),
      protectedLeftWidth: stickyLabel?.getBoundingClientRect().width ?? 0,
    };
  }, [renderModel]);

  useLayoutEffect(() => {
    const container = tabDisplayRef.current;
    if (!container) return;

    const cellIndex = new Map<string, HTMLElement>();
    const noteElementsById = new Map<string, HTMLElement[]>();
    const cellElements = container.querySelectorAll<HTMLElement>('[data-tab-cell-key]');
    for (let index = 0; index < cellElements.length; index += 1) {
      const element = cellElements[index];
      const cellKey = element.dataset.tabCellKey;
      if (cellKey) cellIndex.set(cellKey, element);
      const noteId = element.dataset.tabNoteId;
      if (noteId) {
        const list = noteElementsById.get(noteId);
        if (list) list.push(element);
        else noteElementsById.set(noteId, [element]);
      }
    }
    cellElementIndexRef.current = cellIndex;
    noteElementsByIdRef.current = noteElementsById;

    const lineIndex = new Map<number, HTMLElement>();
    const lineElements = container.querySelectorAll<HTMLElement>('[data-tab-line-index]');
    for (let index = 0; index < lineElements.length; index += 1) {
      const element = lineElements[index];
      const parsedIndex = Number(element.dataset.tabLineIndex);
      if (Number.isInteger(parsedIndex)) lineIndex.set(parsedIndex, element);
    }
    lineElementIndexRef.current = lineIndex;

    persistentMarqueeContentRectRef.current = null;
    refreshScrollGeometry();

    // React can reuse these elements for the next document, so take the highlights off them.
    return () => {
      const highlightedKeys = [
        ...activeCellKeysRef.current,
        ...onionSkinCellKeysRef.current,
        ...loopCellKeysRef.current,
      ];
      highlightedKeys.forEach((cellKey) => {
        const element = cellIndex.get(cellKey);
        if (!element) return;
        element.classList.remove(...HIGHLIGHT_CLASSES);
        delete element.dataset.activeTabNote;
        delete element.dataset.loopSelectedNote;
        delete element.dataset.loopStartNote;
        delete element.dataset.loopEndNote;
      });
      activeLineIndexesRef.current.forEach((index) => lineIndex.get(index)?.classList.remove('active-tab-line'));
      activeCellKeysRef.current = new Set();
      onionSkinCellKeysRef.current = new Set();
      loopCellKeysRef.current = new Set();
      activeLineIndexesRef.current = new Set();
    };
  }, [refreshScrollGeometry, renderModel]);

  // Loop changes only touch the affected cells. loopSelectionKey stays the same when a
  // parent render rebuilds equal note arrays.
  useLayoutEffect(() => {
    const getCells = (loopNotes: TabNoteEvent[] = []) => (
      getActiveTabCells(getDisplayNotesForTabView(loopNotes, viewMode))
    );
    const selectedCells = getCells(loopSelectionRef.current?.selectedNotes);
    const startCells = getCells(loopSelectionRef.current?.startNotes);
    const endCells = getCells(loopSelectionRef.current?.endNotes);
    const nextCells = new Set([...selectedCells, ...startCells, ...endCells]);

    new Set([...loopCellKeysRef.current, ...nextCells]).forEach((cellKey) => {
      const element = cellElementIndexRef.current.get(cellKey);
      if (!element) return;
      setCellFlag(element, 'loop-selected-note', 'loopSelectedNote', selectedCells.has(cellKey));
      setCellFlag(element, 'loop-start-note', 'loopStartNote', startCells.has(cellKey));
      setCellFlag(element, 'loop-end-note', 'loopEndNote', endCells.has(cellKey));
    });
    loopCellKeysRef.current = nextCells;
  }, [loopSelectionKey, renderModel, viewMode]);

  useLayoutEffect(() => {
    const cellIndex = cellElementIndexRef.current;
    const nextActiveCells = activeCells;
    const changedActiveCells = new Set([...activeCellKeysRef.current, ...nextActiveCells]);
    changedActiveCells.forEach((cellKey) => {
      const element = cellIndex.get(cellKey);
      if (!element) return;
      setCellFlag(element, 'active-tab-note', 'activeTabNote', nextActiveCells.has(cellKey));
    });
    activeCellKeysRef.current = new Set(nextActiveCells);

    const nextOnionSkinCells = new Set(onionSkinCells.keys());
    const changedOnionSkinCells = new Set([
      ...onionSkinCellKeysRef.current,
      ...nextOnionSkinCells,
      ...changedActiveCells,
    ]);
    changedOnionSkinCells.forEach((cellKey) => {
      const element = cellIndex.get(cellKey);
      if (!element) return;
      for (let depth = 1; depth <= 4; depth += 1) {
        element.classList.remove(`onion-skin-depth-${depth}`);
      }
      const depth = nextActiveCells.has(cellKey) ? undefined : onionSkinCells.get(cellKey);
      element.classList.toggle('onion-skin-note', depth !== undefined);
      if (depth !== undefined) element.classList.add(`onion-skin-depth-${depth}`);
    });
    onionSkinCellKeysRef.current = nextOnionSkinCells;

    const changedLines = new Set([...activeLineIndexesRef.current, ...activeLines]);
    changedLines.forEach((lineIndex) => {
      lineElementIndexRef.current
        .get(lineIndex)
        ?.classList.toggle('active-tab-line', activeLines.has(lineIndex));
    });
    activeLineIndexesRef.current = new Set(activeLines);
  }, [activeCells, activeLines, onionSkinCells, renderModel]);

  const resetTimelineViewport = useCallback(() => {
    const container = tabDisplayRef.current;
    if (!showTimelineNavigator || !container) return;

    container.style.setProperty('--tab-timeline-zoom', '1');
    container.scrollLeft = 0;
    const initialWidth = container.scrollWidth <= container.clientWidth || container.scrollWidth === 0
      ? 1
      : container.clientWidth / container.scrollWidth;
    setBaselineTimelineWidth(initialWidth);
    setTimelineRange({ start: 0, end: initialWidth });
  }, [showTimelineNavigator]);

  useLayoutEffect(() => {
    resetTimelineViewport();
  }, [resetTimelineViewport, text, viewMode]);

  useEffect(() => {
    const container = tabDisplayRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    let previousWidth = container.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = container.clientWidth;
      if (Math.abs(nextWidth - previousWidth) < 1) return;
      previousWidth = nextWidth;
      if (showTimelineNavigator) resetTimelineViewport();
      refreshScrollGeometry();
      scheduleMarqueeRefresh();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [refreshScrollGeometry, resetTimelineViewport, showTimelineNavigator]);

  useLayoutEffect(() => {
    refreshScrollGeometry();
  }, [refreshScrollGeometry, timelineZoom]);

  useLayoutEffect(() => {
    const container = tabDisplayRef.current;
    if (!showTimelineNavigator || !container) return;

    isApplyingTimelineScrollRef.current = true;
    const maximumScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    container.scrollLeft = getTimelineScrollLeft(timelineRange, maximumScrollLeft);
    syncPersistentMarqueeToScroll();
    if (timelineScrollFrameRef.current !== null) {
      cancelAnimationFrame(timelineScrollFrameRef.current);
    }
    timelineScrollFrameRef.current = requestAnimationFrame(() => {
      isApplyingTimelineScrollRef.current = false;
      timelineScrollFrameRef.current = null;
    });

    return () => {
      if (timelineScrollFrameRef.current === null) return;
      cancelAnimationFrame(timelineScrollFrameRef.current);
      timelineScrollFrameRef.current = null;
      isApplyingTimelineScrollRef.current = false;
    };
  }, [showTimelineNavigator, timelineRange, timelineZoom]);

  useLayoutEffect(() => {
    refreshPersistentMarqueeRectangle();
  }, [marqueeNoteKey, refreshPersistentMarqueeRectangle, text, timelineZoom, viewMode]);

  useEffect(() => () => {
    if (timelineScrollFrameRef.current !== null) {
      cancelAnimationFrame(timelineScrollFrameRef.current);
    }
    if (followScrollFrameRef.current !== null) {
      cancelAnimationFrame(followScrollFrameRef.current);
    }
    if (marqueeRefreshFrameRef.current !== null) {
      cancelAnimationFrame(marqueeRefreshFrameRef.current);
    }
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
    }
    stopMarqueeAutoScroll();
  }, []);

  function handleTimelineScroll() {
    const container = tabDisplayRef.current;
    if (!container) return;
    if (!showTimelineNavigator || isApplyingTimelineScrollRef.current) {
      syncPersistentMarqueeToScroll();
      return;
    }

    const maximumScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const nextRange = getTimelineRangeFromScroll(
      timelineRange,
      container.scrollLeft,
      maximumScrollLeft,
    );
    if (
      Math.abs(nextRange.start - timelineRange.start) < 0.0001 &&
      Math.abs(nextRange.end - timelineRange.end) < 0.0001
    ) {
      syncPersistentMarqueeToScroll();
      return;
    }
    setTimelineRange(nextRange);
    syncPersistentMarqueeToScroll();
  }

  useLayoutEffect(() => {
    const container = tabDisplayRef.current;
    if (!container) return;
    if (shouldResetTabScroll(previousTextRef.current, text)) {
      container.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      previousTextRef.current = text;
      return;
    }
    previousTextRef.current = text;
    if (!autoScrollEnabled) return;
    if (followScrollFrameRef.current !== null) {
      cancelAnimationFrame(followScrollFrameRef.current);
    }
    followScrollFrameRef.current = requestAnimationFrame(() => {
      followScrollFrameRef.current = null;
      const geometry = scrollGeometryRef.current;
      const target = geometry
        ? getActiveScrollTargetMetrics(displayNotes, geometry)
        : null;
      if (!geometry || !target) return;
      const position = getPagedScrollPosition(
        {
          clientHeight: geometry.clientHeight,
          clientWidth: geometry.clientWidth,
          maximumScrollLeft: geometry.maximumScrollLeft,
          protectedLeftWidth: geometry.protectedLeftWidth,
          scrollTop: container.scrollTop,
          scrollLeft: container.scrollLeft,
        },
        target,
      );
      if (
        Math.abs(position.top - container.scrollTop) < 0.5 &&
        Math.abs(position.left - container.scrollLeft) < 0.5
      ) {
        return;
      }
      container.scrollTo({ top: position.top, left: position.left, behavior: 'auto' });
    });
    return () => {
      if (followScrollFrameRef.current === null) return;
      cancelAnimationFrame(followScrollFrameRef.current);
      followScrollFrameRef.current = null;
    };
  }, [activeNoteKey, autoScrollEnabled, displayNotes, renderModel, text]);

  return (
    <section className="tab-section" data-module-id="tab-display">
      <div className={alignViewControlToEnd ? 'section-heading tab-heading view-control-end' : 'section-heading tab-heading'}>
        <div className="tab-heading-main">
          <h2>Tab Display</h2>
          {onViewModeChange ? (
            <SegmentedControl
              compact
              label="Tab view"
              value={viewMode}
              options={[{ value: 'normal', label: 'Normal' }, { value: 'tabrebel', label: 'TabRebel' }]}
              onChange={(value) => onViewModeChange(value as ViewMode)}
            />
          ) : null}
        </div>
        {showHeadingActions ? (
          <div className="tab-heading-actions">
            <TechniqueHints activeNotes={activeNotes} />
            {onExportTab ? (
              <button
                className="notes-button"
                title="Export current tab view as .txt"
                type="button"
                onClick={onExportTab}
              >
                <Download size={16} /> Export .txt
              </button>
            ) : null}
            {onPrintTab ? (
              <button
                className="notes-button"
                title="Print or save current tab as PDF"
                type="button"
                onClick={onPrintTab}
              >
                <Printer size={16} /> Print
              </button>
            ) : null}
            {showFileNotes ? (
              <button className="notes-button" type="button" onClick={onOpenSupplemental} disabled={supplementalText.trim().length === 0}>
                <NotebookText size={16} /> File notes
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <ChordDiagramStrip chordDiagrams={chordDiagrams} />
      <div className={showTimelineNavigator ? 'tab-display-frame navigator-enabled' : 'tab-display-frame'}>
        <div className="tab-display-marquee-surface">
          <pre
            className={onMarqueeSelection ? 'tab-display marquee-enabled' : 'tab-display'}
            onClick={handleDelegatedNoteClick}
            onClickCapture={suppressClickAfterMarquee}
            onPointerCancel={cancelMarquee}
            onPointerDown={beginMarquee}
            onPointerMove={continueMarquee}
            onPointerUp={finishMarquee}
            onScroll={handleTimelineScroll}
            ref={tabDisplayRef}
            style={{ '--tab-timeline-zoom': timelineZoom } as CSSProperties}
          >
            <StaticTabDocument model={renderModel} noteClickEnabled={onNoteClick !== undefined} />
          </pre>
          {marqueeRectangle ? (
            <span
              aria-hidden="true"
              className="tab-marquee-selection"
              style={{
                height: `${marqueeRectangle.height}px`,
                left: `${marqueeRectangle.left}px`,
                top: `${marqueeRectangle.top}px`,
                width: `${marqueeRectangle.width}px`,
              }}
            />
          ) : null}
        </div>
        {showTimelineNavigator ? (
          <TimelineViewportNavigator
            minimumWidth={minimumTimelineWidth}
            range={timelineRange}
            step={minimumTimelineWidth}
            onChange={setTimelineRange}
            onResize={onTimelineViewportResize}
          />
        ) : null}
      </div>
    </section>
  );
}

const StaticTabDocument = memo(function StaticTabDocument({
  model,
  noteClickEnabled,
}: {
  model: TabRenderModel;
  noteClickEnabled: boolean;
}) {
  return model.lines.map((line) => {
    const timelineRowStyle = {
      '--tab-timeline-columns': line.timelineColumnCount,
    } as CSSProperties;
    const stickyLabelStyle = {
      '--sticky-string-label-width': `${Math.max(line.prefixLength * 0.66, 1.32)}em`,
    } as CSSProperties;

    return (
      <span className="tab-line-group" key={line.key}>
        {line.blockNumber ? (
          <span className="tab-bar-number-line" aria-hidden="true">
            <span className="tab-line-gutter" />
            {line.shouldShowStickyLabel ? (
              <span className="tab-bar-number-label-spacer" style={stickyLabelStyle} />
            ) : null}
            <span className="tab-timeline-sizer" style={timelineRowStyle}>
              <span className="tab-timeline-content tab-bar-number-track">
                {'\u00a0'}
                {[...line.barNumberCells].map(([column, barNumber]) => (
                  <span
                    className="tab-bar-number-character"
                    key={column}
                    style={{ '--tab-column': column } as CSSProperties}
                  >
                    <span className="tab-bar-number-value">{barNumber}</span>
                  </span>
                ))}
              </span>
            </span>
          </span>
        ) : null}
        {line.marks.map((marks) => (
          <span className="tab-bar-number-line" aria-hidden="true" key={marks}>
            <span className="tab-line-gutter" />
            {line.shouldShowStickyLabel ? (
              <span className="tab-bar-number-label-spacer" style={stickyLabelStyle} />
            ) : null}
            <span className="tab-timeline-sizer" style={timelineRowStyle}>
              <span className="tab-timeline-content tab-bar-number-track">
                <span
                  className="tab-character tab-character-run"
                  style={{ '--tab-run-length': marks.length } as CSSProperties}
                >
                  {marks}
                </span>
              </span>
            </span>
          </span>
        ))}
        <span
          className={line.shouldShowStickyLabel ? 'tab-line has-sticky-string-label' : 'tab-line'}
          data-tab-line-index={line.lineIndex}
        >
          <span className="tab-line-gutter" />
          {line.shouldShowStickyLabel ? (
            <span className="sticky-string-label" aria-hidden="true" style={stickyLabelStyle}>
              {line.label}
            </span>
          ) : null}
          <span className="tab-timeline-sizer" style={timelineRowStyle}>
            <span className="tab-timeline-content">
              {line.cells.length === 0 ? '\u00a0' : null}
              {line.cells.map((cell) => {
                const playableNote = cell.playableNoteId
                  ? model.noteById.get(cell.playableNoteId)
                  : undefined;
                const isPlayable = noteClickEnabled && playableNote !== undefined;
                return (
                  <span
                    className={`${cell.className}${isPlayable ? ' playable-tab-note' : ''}`}
                    data-playable-note-id={isPlayable ? cell.playableNoteId : undefined}
                    data-playable-tab-note={isPlayable ? 'true' : undefined}
                    data-tab-cell-key={cell.cellKey}
                    data-tab-note-id={cell.tabNoteId}
                    key={`${cell.sourceColumnIndex}-${cell.text}`}
                    style={cell.text.length > 1
                      ? { '--tab-run-length': cell.text.length } as CSSProperties
                      : undefined}
                    title={isPlayable
                      ? `Play string ${playableNote.string}, fret ${playableNote.fret}`
                      : undefined}
                  >
                    {cell.text}
                  </span>
                );
              })}
            </span>
          </span>
        </span>
      </span>
    );
  });
});

function TechniqueHints({ activeNotes }: { activeNotes: TabNoteEvent[] }) {
  const hints = getTechniqueHints(activeNotes);
  const visibleHints = hints.length > 0 ? hints : ['No technique'];
  return (
    <section className="technique-hints" aria-label="Current playing techniques">
      {visibleHints.map((hint) => <span className={hints.length === 0 ? 'placeholder' : ''} key={hint}>{hint}</span>)}
    </section>
  );
}

export function getActiveScrollTargetMetrics(
  activeNotes: TabNoteEvent[],
  geometry: TabScrollGeometry,
): {
  contentLeft: number;
  contentTop: number;
  height: number;
  width: number;
} | null {
  const positionedNotes = activeNotes
    .map((note) => {
      const line = geometry.lines.get(note.sourceLine);
      if (!line) return null;
      const visibleColumn = Math.max(0, note.sourceColumn - line.prefixLength);
      const characterCount = note.fret < 0 ? 1 : Math.max(1, String(note.fret).length);
      const contentLeft = line.contentLeft + visibleColumn * line.columnWidth;
      return {
        contentLeft,
        contentRight: contentLeft + characterCount * line.columnWidth,
        contentTop: line.contentTop,
        height: line.height,
      };
    })
    .filter((note): note is NonNullable<typeof note> => note !== null);
  const firstNote = positionedNotes[0];
  if (!firstNote) return null;

  const contentLeft = Math.min(...positionedNotes.map((note) => note.contentLeft));
  const contentRight = Math.max(...positionedNotes.map((note) => note.contentRight));
  return {
    contentLeft,
    contentTop: firstNote.contentTop,
    height: firstNote.height,
    width: contentRight - contentLeft,
  };
}

function setCellFlag(
  element: HTMLElement,
  className: string,
  dataName: string,
  isSet: boolean,
): void {
  element.classList.toggle(className, isSet);
  if (isSet) element.dataset[dataName] = 'true';
  else delete element.dataset[dataName];
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function getRectangleBetween(start: MarqueePoint, end: MarqueePoint): MarqueeRectangle {
  const left = Math.min(start.x, end.x);
  const top = Math.min(start.y, end.y);
  return {
    height: Math.abs(end.y - start.y),
    left,
    top,
    width: Math.abs(end.x - start.x),
  };
}

function rectanglesIntersect(first: MarqueeRectangle, second: MarqueeRectangle): boolean {
  return (
    first.left <= second.left + second.width &&
    first.left + first.width >= second.left &&
    first.top <= second.top + second.height &&
    first.top + first.height >= second.top
  );
}
