import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

function cssRule(selector: string): string {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

describe('tab display layout styles', () => {
  it('keeps sticky string labels in a flex row so horizontal follow-scroll cannot hide them', () => {
    expect(cssRule('.tab-line')).toContain('display: flex');
    expect(cssRule('.sticky-string-label')).toContain('display: inline-flex');
  });

  it('keeps the file-notes dialog above sticky tab labels', () => {
    expect(cssRule('.sticky-string-label')).toContain('z-index: 20');
    // A wider cover would hide a note or repeat sign in the first column.
    expect(cssRule('.sticky-string-label::before')).toContain('inset: 0 0 0 -96px');
    expect(cssRule('.dialog-backdrop')).toContain('z-index: 100');
  });

  it('prints the tab in black and at one size, without the dark cover behind the string labels', () => {
    const printStyles = styles.slice(styles.indexOf('@media print'));
    expect(printStyles).toMatch(/\.sticky-string-label::before \{\s*display: none;/);
    expect(printStyles).toMatch(/\.tab-bar-number-line,\s*\.loop-selected-note \{\s*color: #000 !important;/);
    expect(printStyles).toMatch(/\.tab-bar-number-line \{\s*font-size: inherit;/);
    expect(printStyles).toMatch(/\.tab-timeline-content::before \{\s*border-top-color: #000;/);
  });

  it('uses a responsive chord grid with dark-theme coverage', () => {
    expect(cssRule('.chords-page')).toContain('max-width: none');
    expect(cssRule('.chord-browser-grid')).toContain('display: grid');
    expect(cssRule('.chord-browser-grid')).toContain('auto-fit');
    expect(styles).toContain('.theme-dark .chord-browser-grid .chord-diagram-card');
    expect(styles).toContain('@media (max-width: 460px)');
  });

  it('retains selected-tab styling after removing the old loop range editor', () => {
    expect(cssRule('.loop-selected-note')).toContain('background: rgba(46, 116, 117, 0.08)');
    expect(cssRule('.loop-selected-note')).toContain('color: #f4f0e8');
    expect(styles).not.toContain('.tiny-loop-dual-range');
    expect(styles).not.toContain('.tiny-loop-range-input');
  });

  it('contains wide Guitar Pro tabs so the Tiny Loops neck stays in the visible page width', () => {
    expect(cssRule('.page-frame')).toContain('min-width: 0');
    expect(cssRule('.page-panel')).toContain('width: 100%');
    expect(cssRule('.page-panel')).toContain('min-width: 0');
    expect(cssRule('.page-panel > *')).toContain('min-width: 0');
    expect(cssRule('.page-panel .tab-section')).toContain('min-width: 0');
    expect(cssRule('.tab-display')).toContain('max-width: 100%');
    expect(cssRule('.tab-display')).toContain('overflow: auto');
  });

  it('styles the Tiny Loops navigator as one draggable pan and zoom track', () => {
    expect(cssRule('.timeline-viewport-track')).toContain('position: relative');
    expect(cssRule('.timeline-viewport-window')).toContain('cursor: grab');
    expect(cssRule('.timeline-viewport-handle')).toContain('cursor: ew-resize');
    expect(cssRule('.navigator-enabled .tab-timeline-content')).toContain('scaleX');
  });

  it('draws continuous tab strings while preserving dash-cell layout', () => {
    expect(cssRule('.tab-string-style-solid .tab-line.has-sticky-string-label .tab-timeline-content::before'))
      .toContain('border-top: 1px solid');
    expect(cssRule('.tab-string-style-solid .tab-line.has-sticky-string-label .tab-string-dash'))
      .toContain('color: transparent');
  });

  it('uses a sidebar and main workspace for generated Scales practice', () => {
    expect(cssRule('.scales-page')).toContain('max-width: none');
    expect(cssRule('.scales-generated-workbench')).toContain('display: grid');
    expect(cssRule('.scales-generated-workbench')).toContain('minmax(260px, 320px) minmax(0, 1fr)');
    expect(cssRule('.scales-playback-options')).toContain('display: grid');
    expect(cssRule('.scales-playback-options')).toContain('grid-template-columns: 1fr');
    expect(cssRule('.scales-selector-panel')).toContain('justify-content: flex-end');
  });

  it('matches the compact Tiny Loops transport and metronome layout on Scales', () => {
    expect(cssRule('.scales-generated-main .player-toolbar.has-display-control'))
      .toContain('grid-template-columns: auto minmax(0, 1fr) auto');
    expect(cssRule('.scales-generated-main .player-toolbar.has-display-control > .toolbar-display-control'))
      .toContain('grid-column: 1');
    expect(cssRule('.scales-generated-main .step-controls')).toContain('grid-template-columns: repeat(5, 38px)');
    expect(cssRule('.scales-generated-main .player-toolbar.has-display-control > .step-controls'))
      .toContain('grid-column: 2');
    expect(cssRule('.scales-generated-main .player-toolbar.has-display-control > .metronome-panel'))
      .toContain('grid-column: 3');
  });

  it('keeps a long Saved Tabs list compact in the Practice sidebar', () => {
    expect(cssRule('.saved-tabs-list')).toContain('max-height: 360px');
    expect(cssRule('.saved-tabs-list')).toContain('overflow-y: auto');
    expect(cssRule('.saved-tab-quick-item')).toContain('grid-template-columns: minmax(0, 1fr) 34px');
  });

  it('keeps the Tempo panel compact beside the main practice workspace', () => {
    expect(cssRule('.tempo-panel')).toContain('padding: 10px');
    expect(cssRule('.tempo-readout')).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(cssRule('.tempo-panel button')).toContain('min-height: 32px');
  });

  it('keeps the Tiny Loops display selector to the left of transport and metronome controls', () => {
    expect(cssRule('.tiny-loop-main-panel .player-toolbar.has-display-control'))
      .toContain('grid-template-columns: auto minmax(0, 1fr) auto');
    expect(cssRule('.tiny-loop-main-panel .player-toolbar.has-display-control > .toolbar-display-control'))
      .toContain('grid-column: 1');
    expect(cssRule('.tiny-loop-main-panel .player-toolbar.has-display-control > .step-controls'))
      .toContain('grid-column: 2');
    expect(cssRule('.tiny-loop-main-panel .player-toolbar.has-display-control > .metronome-panel'))
      .toContain('grid-column: 3');
  });
});
