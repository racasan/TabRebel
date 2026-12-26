import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TabDisplay } from './App';
import {
  getActiveScrollTargetMetrics,
  type TabScrollGeometry,
} from './modules/TabDisplayModule';
import type { TabNoteEvent } from './types/tab';

function activeNoteWithTechnique(): TabNoteEvent {
  return {
    id: 'muted-note',
    trackId: 'track-ascii-guitar',
    string: 1,
    fret: -1,
    startMs: 0,
    durationMs: 500,
    sourceLine: 0,
    sourceColumn: 3,
    techniques: [{ type: 'mute', symbol: 'x' }],
  };
}

beforeEach(() => {
  HTMLElement.prototype.scrollTo = () => undefined;
});

describe('TabDisplay', () => {
  it('renders current technique hints with the tab display header actions', () => {
    const markup = renderToStaticMarkup(
      <TabDisplay
        text="e|--x--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
        chordDiagrams={[]}
        activeNotes={[activeNoteWithTechnique()]}
        viewMode="normal"
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />,
    );

    const tabSectionStart = markup.indexOf('class="tab-section"');
    const hintStart = markup.indexOf('Muted note');
    const actionsStart = markup.indexOf('class="tab-heading-actions"');
    const fileNotesStart = markup.indexOf('File notes');

    expect(tabSectionStart).toBeGreaterThanOrEqual(0);
    expect(actionsStart).toBeGreaterThan(tabSectionStart);
    expect(hintStart).toBeGreaterThan(actionsStart);
    expect(hintStart).toBeLessThan(fileNotesStart);
    expect(markup).not.toContain('String labels');
  });

  it('keeps a technique hint placeholder visible when the current note has no technique', () => {
    const plainNote = activeNoteWithTechnique();
    plainNote.fret = 5;
    plainNote.techniques = undefined;

    const markup = renderToStaticMarkup(
      <TabDisplay
        text="e|--5--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
        chordDiagrams={[]}
        activeNotes={[plainNote]}
        viewMode="normal"
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />,
    );

    expect(markup).toContain('No technique');
  });

  it('marks traditional dash cells so the solid-line setting can replace them visually', () => {
    const markup = renderToStaticMarkup(
      <TabDisplay
        text="e|--5--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
        chordDiagrams={[]}
        activeNotes={[]}
        viewMode="normal"
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />,
    );

    expect(markup).toContain('tab-character tab-string-dash');
  });

  it('renders upcoming notes as onion-skin preview cells', () => {
    const currentNote = activeNoteWithTechnique();
    currentNote.fret = 5;
    currentNote.sourceColumn = 4;
    currentNote.techniques = undefined;
    const nextNote = { ...currentNote, id: 'next-note', fret: 7, sourceColumn: 7 };
    const laterNote = { ...currentNote, id: 'later-note', fret: 9, sourceColumn: 10 };

    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => root.render(
      <TabDisplay
        text="e|--5--7--9--|\nB|-----------|\nG|-----------|\nD|-----------|\nA|-----------|\nE|-----------|"
        chordDiagrams={[]}
        activeNotes={[currentNote]}
        onionSkinNotes={[
          { depth: 1, notes: [nextNote] },
          { depth: 2, notes: [laterNote] },
        ]}
        viewMode="normal"
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />,
    ));

    expect(container.querySelector('[data-tab-cell-key="0:4"]')?.classList.contains('active-tab-note')).toBe(true);
    expect(container.querySelector('[data-tab-cell-key="0:7"]')?.className).toContain('onion-skin-note');
    expect(container.querySelector('[data-tab-cell-key="0:7"]')?.className).toContain('onion-skin-depth-1');
    expect(container.querySelector('[data-tab-cell-key="0:10"]')?.className).toContain('onion-skin-note');
    expect(container.querySelector('[data-tab-cell-key="0:10"]')?.className).toContain('onion-skin-depth-2');

    act(() => root.unmount());
    container.remove();
  });

  it('preserves the static tab document when playback advances', () => {
    const firstNote = {
      ...activeNoteWithTechnique(),
      id: 'first',
      fret: 5,
      sourceColumn: 4,
      techniques: undefined,
    };
    const secondNote = { ...firstNote, id: 'second', fret: 7, sourceColumn: 7 };
    const notes = [firstNote, secondNote];
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const renderDisplay = (activeNotes: TabNoteEvent[]) => (
      <TabDisplay
        text="e|--5--7--|\nB|--------|\nG|--------|\nD|--------|\nA|--------|\nE|--------|"
        chordDiagrams={[]}
        activeNotes={activeNotes}
        notes={notes}
        viewMode="normal"
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />
    );

    act(() => root.render(renderDisplay([firstNote])));
    const staticCell = container.querySelector('[data-tab-cell-key="0:2"]');
    expect(staticCell).not.toBeNull();

    act(() => root.render(renderDisplay([secondNote])));

    expect(container.querySelector('[data-tab-cell-key="0:2"]')).toBe(staticCell);
    expect(container.querySelector('[data-tab-cell-key="0:4"]')?.classList.contains('active-tab-note')).toBe(false);
    expect(container.querySelector('[data-tab-cell-key="0:7"]')?.classList.contains('active-tab-note')).toBe(true);

    act(() => root.unmount());
    container.remove();
  });

  it('highlights an imported loop selection and its left and right boundaries', () => {
    const startNote = { ...activeNoteWithTechnique(), id: 'start', fret: 5, sourceColumn: 4, techniques: undefined };
    const endNote = { ...startNote, id: 'end', fret: 7, sourceColumn: 7 };

    const container = document.createElement('div');
    const root = createRoot(container);
    const text = ['e|--5--7--|', 'B|--------|', 'G|--------|', 'D|--------|', 'A|--------|', 'E|--------|'].join('\n');
    const renderDisplay = (loopNotes: TabNoteEvent[], viewMode: 'normal' | 'tabrebel' = 'normal') => act(() => root.render(
      <TabDisplay
        text={viewMode === 'normal' ? text : text.split('\n').reverse().join('\n')}
        chordDiagrams={[]}
        activeNotes={[]}
        loopSelection={{
          selectedNotes: loopNotes,
          startNotes: loopNotes.slice(0, 1),
          endNotes: loopNotes.slice(-1),
        }}
        viewMode={viewMode}
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />,
    ));
    const cell = (key: string) => container.querySelector<HTMLElement>(`[data-tab-cell-key="${key}"]`);
    const markedKeys = () => [...container.querySelectorAll<HTMLElement>('.loop-selected-note')]
      .map((element) => element.dataset.tabCellKey);

    renderDisplay([startNote, endNote]);
    const startCell = cell('0:4');
    expect(startCell?.className).toContain('loop-selected-note loop-start-note');
    expect(cell('0:7')?.className).toContain('loop-selected-note loop-end-note');
    expect(startCell?.dataset.loopStartNote).toBe('true');
    expect(cell('0:7')?.dataset.loopEndNote).toBe('true');

    renderDisplay([endNote]);
    expect(cell('0:4')).toBe(startCell);
    expect(startCell?.className).toBe('tab-character');
    expect(markedKeys()).toEqual(['0:7']);

    renderDisplay([endNote], 'tabrebel');
    expect(markedKeys()).toEqual(['5:7']);
    act(() => root.unmount());
  });

  it('includes muted note cells as marquee boundaries without making them playable clicks', () => {
    const mutedNote = activeNoteWithTechnique();
    mutedNote.sourceColumn = 4;
    const markup = renderToStaticMarkup(
      <TabDisplay
        text="e|--x--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
        chordDiagrams={[]}
        activeNotes={[]}
        notes={[mutedNote]}
        viewMode="normal"
        supplementalText=""
        onMarqueeSelection={() => undefined}
        onNoteClick={() => undefined}
        onOpenSupplemental={() => undefined}
      />,
    );

    expect(markup).toContain(`data-tab-note-id="${mutedNote.id}"`);
    expect(markup).not.toContain('data-playable-tab-note="true"');
  });

  it('renders the optional timeline navigator without affecting the default display', () => {
    const props = {
      text: "e|--5--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|",
      chordDiagrams: [],
      activeNotes: [],
      viewMode: 'normal' as const,
      supplementalText: '',
      onOpenSupplemental: () => undefined,
    };

    const defaultMarkup = renderToStaticMarkup(<TabDisplay {...props} />);
    const navigatorMarkup = renderToStaticMarkup(<TabDisplay {...props} showTimelineNavigator />);

    expect(defaultMarkup).not.toContain('Tab timeline pan and zoom');
    expect(navigatorMarkup).toContain('Tab timeline pan and zoom');
    expect(navigatorMarkup).toContain('navigator-enabled');
  });

  it('keeps a left-edge timeline zoom until playback advances to another note', () => {
    const firstNote = {
      ...activeNoteWithTechnique(),
      id: 'timeline-first',
      fret: 5,
      sourceColumn: 4,
      techniques: undefined,
    };
    const laterNote = {
      ...firstNote,
      id: 'timeline-later',
      fret: 9,
      sourceColumn: 20,
      startMs: 500,
    };
    const notes = [firstNote, laterNote];
    const frames: FrameRequestCallback[] = [];
    let tabDisplay: HTMLPreElement | null = null;
    const rectangleSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function mockTimelineGeometry(this: HTMLElement) {
        const element = this;
        if (element.classList.contains('timeline-viewport-track')) return testRect(0, 0, 1000, 24);
        if (element.classList.contains('tab-display')) return testRect(0, 0, 200, 200);
        if (element.classList.contains('tab-line')) return testRect(0, 40, 500, 20);
        if (element.classList.contains('tab-timeline-content')) {
          const zoom = Number(tabDisplay?.style.getPropertyValue('--tab-timeline-zoom') || 1);
          return testRect(30 - (tabDisplay?.scrollLeft ?? 0), 40, 400 * zoom, 20);
        }
        if (element.classList.contains('tab-character')) {
          const zoom = Number(tabDisplay?.style.getPropertyValue('--tab-timeline-zoom') || 1);
          return testRect(0, 40, 10 * zoom, 20);
        }
        if (element.classList.contains('sticky-string-label')) return testRect(0, 40, 20, 20);
        return testRect(0, 0, 0, 0);
      });
    const clientWidthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function mockClientWidth(this: HTMLElement) {
        return this.classList.contains('tab-display') ? 200 : 0;
      });
    const clientHeightSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockImplementation(function mockClientHeight(this: HTMLElement) {
        return this.classList.contains('tab-display') ? 200 : 0;
      });
    const scrollWidthSpy = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
      .mockImplementation(function mockScrollWidth(this: HTMLElement) {
        if (!this.classList.contains('tab-display')) return 0;
        const zoom = Number(this.style.getPropertyValue('--tab-timeline-zoom') || 1);
        return 400 * zoom;
      });
    const animationFrameSpy = vi.spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    const cancelFrameSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const renderDisplay = (activeNotes: TabNoteEvent[]) => (
      <TabDisplay
        text="e|--5---------------9--|\nB|---------------------|\nG|---------------------|\nD|---------------------|\nA|---------------------|\nE|---------------------|"
        chordDiagrams={[]}
        activeNotes={activeNotes}
        autoScrollEnabled
        notes={notes}
        showTimelineNavigator
        viewMode="normal"
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />
    );
    const flushFrames = () => {
      act(() => {
        while (frames.length > 0) frames.shift()?.(0);
      });
    };

    try {
      act(() => root.render(renderDisplay([firstNote])));
      tabDisplay = container.querySelector<HTMLPreElement>('.tab-display');
      const track = container.querySelector<HTMLElement>('.timeline-viewport-track');
      const panControl = container.querySelector<HTMLElement>('[aria-label="Pan visible tab timeline"]');
      const leftHandle = container.querySelector<HTMLElement>(
        '[aria-label="Resize visible timeline from the left"]',
      );
      if (!tabDisplay || !track || !panControl || !leftHandle) {
        throw new Error('Timeline viewport controls did not render.');
      }
      Object.defineProperties(leftHandle, {
        setPointerCapture: { value: () => undefined },
        hasPointerCapture: { value: () => false },
      });
      const scrollTo = vi.fn((optionsOrX?: ScrollToOptions | number, y?: number) => {
        const { left, top } = typeof optionsOrX === 'number'
          ? { left: optionsOrX, top: y }
          : (optionsOrX ?? {});
        tabDisplay!.scrollLeft = left ?? tabDisplay!.scrollLeft;
        tabDisplay!.scrollTop = top ?? tabDisplay!.scrollTop;
      });
      tabDisplay.scrollTo = scrollTo;
      flushFrames();
      scrollTo.mockClear();

      act(() => {
        leftHandle.dispatchEvent(pointerEvent('pointerdown', 0, 0));
        leftHandle.dispatchEvent(pointerEvent('pointermove', 100, 0));
        leftHandle.dispatchEvent(pointerEvent('pointerup', 100, 0));
      });
      flushFrames();

      expect(panControl.getAttribute('aria-valuetext')).toBe('Visible window from 10% to 50%');
      expect(tabDisplay.scrollLeft).toBeGreaterThan(0);
      expect(scrollTo).not.toHaveBeenCalled();

      act(() => root.render(renderDisplay([laterNote])));
      flushFrames();
      expect(scrollTo).toHaveBeenCalled();
    } finally {
      act(() => root.unmount());
      container.remove();
      rectangleSpy.mockRestore();
      clientWidthSpy.mockRestore();
      clientHeightSpy.mockRestore();
      scrollWidthSpy.mockRestore();
      animationFrameSpy.mockRestore();
      cancelFrameSpy.mockRestore();
    }
  });

  it('does not follow active playback notes when auto-scroll is disabled', () => {
    const note = { ...activeNoteWithTechnique(), fret: 5, techniques: undefined };
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <TabDisplay
          text="e|--5--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
          chordDiagrams={[]}
          activeNotes={[]}
          autoScrollEnabled={false}
          notes={[note]}
          viewMode="normal"
          supplementalText=""
          onOpenSupplemental={() => undefined}
        />,
      );
    });

    const tabDisplay = container.querySelector<HTMLPreElement>('.tab-display');
    if (!tabDisplay) throw new Error('Tab Display did not render.');
    const scrollTo = vi.fn();
    tabDisplay.scrollTo = scrollTo;

    act(() => {
      root.render(
        <TabDisplay
          text="e|--5--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
          chordDiagrams={[]}
          activeNotes={[note]}
          autoScrollEnabled={false}
          notes={[note]}
          viewMode="normal"
          supplementalText=""
          onOpenSupplemental={() => undefined}
        />,
      );
    });

    expect(scrollTo).not.toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
  });

  it('keeps a visible page still and jumps only when playback crosses an edge', () => {
    const firstNote = {
      ...activeNoteWithTechnique(),
      id: 'first-visible',
      fret: 5,
      sourceColumn: 4,
      techniques: undefined,
    };
    const nextVisibleNote = { ...firstNote, id: 'next-visible', fret: 7, sourceColumn: 5 };
    const firstOffscreenNote = { ...firstNote, id: 'first-offscreen', fret: 9, sourceColumn: 10 };
    const notes = [firstNote, nextVisibleNote, firstOffscreenNote];
    const frames: FrameRequestCallback[] = [];
    const rectangleSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function mockTabGeometry(this: HTMLElement) {
        const element = this;
        if (element.classList.contains('tab-display')) return testRect(0, 0, 100, 200);
        if (element.classList.contains('tab-line')) return testRect(0, 40, 500, 20);
        if (element.classList.contains('tab-timeline-content')) return testRect(30, 40, 500, 20);
        if (element.classList.contains('tab-character')) return testRect(0, 40, 10, 20);
        if (element.classList.contains('sticky-string-label')) return testRect(0, 40, 20, 20);
        return testRect(0, 0, 0, 0);
      });
    const clientWidthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function mockClientWidth(this: HTMLElement) {
        return this.classList.contains('tab-display') ? 100 : 0;
      });
    const clientHeightSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockImplementation(function mockClientHeight(this: HTMLElement) {
        return this.classList.contains('tab-display') ? 200 : 0;
      });
    const scrollWidthSpy = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
      .mockImplementation(function mockScrollWidth(this: HTMLElement) {
        return this.classList.contains('tab-display') ? 500 : 0;
      });
    const animationFrameSpy = vi.spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    const cancelFrameSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const renderDisplay = (activeNotes: TabNoteEvent[]) => (
      <TabDisplay
        text="e|--57----9--|\nB|-----------|\nG|-----------|\nD|-----------|\nA|-----------|\nE|-----------|"
        chordDiagrams={[]}
        activeNotes={activeNotes}
        notes={notes}
        viewMode="normal"
        supplementalText=""
        onOpenSupplemental={() => undefined}
      />
    );
    const flushFrames = () => {
      act(() => {
        while (frames.length > 0) frames.shift()?.(0);
      });
    };

    try {
      act(() => root.render(renderDisplay([])));
      const tabDisplay = container.querySelector<HTMLPreElement>('.tab-display');
      if (!tabDisplay) throw new Error('Tab Display did not render.');
      const scrollTo = vi.fn((optionsOrX?: ScrollToOptions | number, y?: number) => {
        const { left, top } = typeof optionsOrX === 'number'
          ? { left: optionsOrX, top: y }
          : (optionsOrX ?? {});
        tabDisplay.scrollLeft = left ?? tabDisplay.scrollLeft;
        tabDisplay.scrollTop = top ?? tabDisplay.scrollTop;
      });
      tabDisplay.scrollTo = scrollTo;
      flushFrames();

      act(() => root.render(renderDisplay([firstNote])));
      flushFrames();
      act(() => root.render(renderDisplay([nextVisibleNote])));
      flushFrames();
      expect(scrollTo).not.toHaveBeenCalled();

      act(() => root.render(renderDisplay([firstOffscreenNote])));
      flushFrames();
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 90, behavior: 'auto' });

      act(() => root.render(renderDisplay([firstNote])));
      flushFrames();
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 30, behavior: 'auto' });
    } finally {
      act(() => root.unmount());
      container.remove();
      rectangleSpy.mockRestore();
      clientWidthSpy.mockRestore();
      clientHeightSpy.mockRestore();
      scrollWidthSpy.mockRestore();
      animationFrameSpy.mockRestore();
      cancelFrameSpy.mockRestore();
    }
  });

  it('derives a complete chord page target from cached columns, zoom, and multi-digit frets', () => {
    const firstNote = {
      ...activeNoteWithTechnique(),
      id: 'first-chord-note',
      fret: 12,
      sourceColumn: 4,
      techniques: undefined,
    };
    const secondNote = {
      ...firstNote,
      id: 'second-chord-note',
      fret: 7,
      sourceLine: 1,
      sourceColumn: 5,
    };
    const geometry: TabScrollGeometry = {
      clientHeight: 200,
      clientWidth: 300,
      maximumScrollLeft: 900,
      protectedLeftWidth: 36,
      lines: new Map([
        [0, {
          columnWidth: 20,
          contentLeft: 30,
          contentTop: 40,
          height: 24,
          prefixLength: 2,
        }],
        [1, {
          columnWidth: 20,
          contentLeft: 30,
          contentTop: 64,
          height: 24,
          prefixLength: 2,
        }],
      ]),
    };

    expect(getActiveScrollTargetMetrics([firstNote, secondNote], geometry)).toEqual({
      contentLeft: 70,
      contentTop: 40,
      height: 24,
      width: 40,
    });
  });

  it('previews an individual playable note when its tab character is clicked', () => {
    const note = activeNoteWithTechnique();
    note.fret = 5;
    note.sourceColumn = 4;
    note.techniques = undefined;
    const onNoteClick = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <TabDisplay
          text="e|--5--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
          chordDiagrams={[]}
          activeNotes={[]}
          notes={[note]}
          viewMode="normal"
          supplementalText=""
          onNoteClick={onNoteClick}
          onOpenSupplemental={() => undefined}
        />,
      );
    });

    const playableNote = container.querySelector<HTMLElement>('[data-playable-tab-note="true"]');
    expect(playableNote?.textContent).toBe('5');
    act(() => playableNote?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onNoteClick).toHaveBeenCalledWith(expect.objectContaining({ string: 1, fret: 5 }));

    act(() => root.unmount());
  });

  it('creates the same marquee note selection when dragged in either direction', () => {
    const firstNote = {
      ...activeNoteWithTechnique(),
      id: 'first',
      fret: 5,
      sourceColumn: 4,
      techniques: undefined,
    };
    const secondNote = {
      ...firstNote,
      id: 'second',
      fret: 7,
      sourceColumn: 7,
    };
    const onMarqueeSelection = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <TabDisplay
          text="e|--5--7--|\nB|---------|\nG|---------|\nD|---------|\nA|---------|\nE|---------|"
          chordDiagrams={[]}
          activeNotes={[]}
          notes={[firstNote, secondNote]}
          viewMode="normal"
          supplementalText=""
          onMarqueeSelection={onMarqueeSelection}
          onOpenSupplemental={() => undefined}
        />,
      );
    });

    const tabDisplay = configureMarqueeGeometry(container, {
      first: testRect(50, 60, 10, 20),
      second: testRect(150, 60, 10, 20),
    });

    act(() => {
      tabDisplay.dispatchEvent(pointerEvent('pointerdown', 40, 50));
      tabDisplay.dispatchEvent(pointerEvent('pointermove', 170, 90));
    });
    expect(container.querySelector('.tab-marquee-selection')).not.toBeNull();
    act(() => tabDisplay.dispatchEvent(pointerEvent('pointerup', 170, 90)));
    expect(onMarqueeSelection).toHaveBeenLastCalledWith(['first', 'second']);

    act(() => {
      tabDisplay.dispatchEvent(pointerEvent('pointerdown', 170, 90));
      tabDisplay.dispatchEvent(pointerEvent('pointermove', 40, 50));
      tabDisplay.dispatchEvent(pointerEvent('pointerup', 40, 50));
    });
    expect(onMarqueeSelection).toHaveBeenLastCalledWith(['first', 'second']);

    act(() => root.unmount());
  });

  it('keeps an ordinary note click separate from marquee dragging', () => {
    const note = {
      ...activeNoteWithTechnique(),
      fret: 5,
      sourceColumn: 4,
      techniques: undefined,
    };
    const onMarqueeSelection = vi.fn();
    const onNoteClick = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <TabDisplay
          text="e|--5--|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|"
          chordDiagrams={[]}
          activeNotes={[]}
          notes={[note]}
          viewMode="normal"
          supplementalText=""
          onMarqueeSelection={onMarqueeSelection}
          onNoteClick={onNoteClick}
          onOpenSupplemental={() => undefined}
        />,
      );
    });

    configureMarqueeGeometry(container, {
      [note.id]: testRect(50, 60, 10, 20),
    });
    const noteCell = container.querySelector<HTMLElement>('[data-tab-note-id]');
    act(() => {
      noteCell?.dispatchEvent(pointerEvent('pointerdown', 55, 65));
      noteCell?.dispatchEvent(pointerEvent('pointerup', 55, 65));
      noteCell?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onMarqueeSelection).not.toHaveBeenCalled();
    expect(onNoteClick).toHaveBeenCalledWith(expect.objectContaining({ fret: 5, string: 1 }));
    act(() => root.unmount());
  });

  it('auto-scrolls horizontally to include off-screen notes in a marquee', () => {
    vi.useFakeTimers();
    try {
      const firstNote = {
        ...activeNoteWithTechnique(),
        id: 'first-visible',
        fret: 5,
        sourceColumn: 4,
        techniques: undefined,
      };
      const secondNote = {
        ...firstNote,
        id: 'second-offscreen',
        fret: 7,
        sourceColumn: 7,
      };
      const onMarqueeSelection = vi.fn();
      const container = document.createElement('div');
      const root = createRoot(container);

      act(() => {
        root.render(
          <TabDisplay
            text="e|--5--7--|\nB|---------|\nG|---------|\nD|---------|\nA|---------|\nE|---------|"
            chordDiagrams={[]}
            activeNotes={[]}
            notes={[firstNote, secondNote]}
            viewMode="normal"
            supplementalText=""
            onMarqueeSelection={onMarqueeSelection}
            onOpenSupplemental={() => undefined}
          />,
        );
      });

      const tabDisplay = container.querySelector<HTMLPreElement>('.tab-display');
      if (!tabDisplay) throw new Error('Tab Display did not render.');
      Object.defineProperties(tabDisplay, {
        clientWidth: { value: 200 },
        scrollWidth: { value: 400 },
        scrollLeft: { configurable: true, value: 0, writable: true },
        getBoundingClientRect: { value: () => testRect(0, 0, 200, 200) },
        setPointerCapture: { value: () => undefined },
        hasPointerCapture: { value: () => true },
        releasePointerCapture: { value: () => undefined },
      });
      container.querySelectorAll<HTMLElement>('[data-tab-note-id]').forEach((element) => {
        const contentLeft = element.dataset.tabNoteId === firstNote.id ? 50 : 350;
        Object.defineProperty(element, 'getBoundingClientRect', {
          value: () => testRect(contentLeft - tabDisplay.scrollLeft, 60, 10, 20),
        });
      });

      act(() => {
        tabDisplay.dispatchEvent(pointerEvent('pointerdown', 40, 50));
        tabDisplay.dispatchEvent(pointerEvent('pointermove', 195, 90));
        vi.advanceTimersByTime(1000);
        tabDisplay.dispatchEvent(pointerEvent('pointerup', 195, 90));
      });

      expect(tabDisplay.scrollLeft).toBeGreaterThan(0);
      expect(onMarqueeSelection).toHaveBeenCalledWith(['first-visible', 'second-offscreen']);
      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });
});

function configureMarqueeGeometry(
  container: HTMLElement,
  noteRectangles: Record<string, DOMRect>,
): HTMLPreElement {
  const tabDisplay = container.querySelector<HTMLPreElement>('.tab-display');
  if (!tabDisplay) throw new Error('Tab Display did not render.');

  Object.defineProperties(tabDisplay, {
    getBoundingClientRect: { value: () => testRect(0, 0, 300, 200) },
    setPointerCapture: { value: () => undefined },
    hasPointerCapture: { value: () => true },
    releasePointerCapture: { value: () => undefined },
  });
  container.querySelectorAll<HTMLElement>('[data-tab-note-id]').forEach((element) => {
    const noteId = element.dataset.tabNoteId ?? '';
    Object.defineProperty(element, 'getBoundingClientRect', {
      value: () => noteRectangles[noteId] ?? testRect(0, 0, 0, 0),
    });
  });
  return tabDisplay;
}

function pointerEvent(type: string, clientX: number, clientY: number): Event {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY });
  Object.defineProperties(event, {
    isPrimary: { value: true },
    pointerId: { value: 1 },
  });
  return event;
}

function testRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    bottom: top + height,
    height,
    left,
    right: left + width,
    top,
    width,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}
