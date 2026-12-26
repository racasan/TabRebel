import { describe, expect, it } from 'vitest';
import { parseGuitarProTab } from '../importers/guitarPro/guitarProImporter';
import { buildSyntheticGuitarProBinary } from '../importers/guitarPro/syntheticGuitarProFixtures';
import { buildTabRenderModel } from '../modules/tabRenderModel';
import { packImportedTab, unpackImportedTab } from '../storage/libraryCodec';
import type { ViewMode } from '../types/tab';
import { buildExportTabText } from './tabExport';

// P plays a palm-muted note, o an open one, and x a muted one.
function importRhythm(rhythm: string) {
  return parseGuitarProTab(buildSyntheticGuitarProBinary({
    version: 'gp4',
    title: 'Palm muting',
    tracks: [{
      name: 'Guitar',
      program: 27,
      measures: [Array.from(rhythm, (kind) => ({
        notes: [{ string: 6, fret: kind === 'x' ? 0 : 3, dead: kind === 'x', palmMute: kind === 'P' }],
      }))],
    }],
  }), 'palm.gp4');
}

describe('marks above the tab', () => {
  it.each([
    ['PPPo', '     P.M.----|'],
    ['oPoP', '         P.M.    P.M.'],
    ['PxPo', '     P.M.----|'],
    ['PPoP', '     P.M.|       P.M.'],
  ])('covers the palm-muted notes of %s', async (rhythm, marks) => {
    const tab = await importRhythm(rhythm);
    for (const viewMode of ['normal', 'tabrebel'] satisfies ViewMode[]) {
      const text = viewMode === 'normal' ? tab.tabText : tab.flippedTabText;
      expect(buildExportTabText(tab, viewMode)).toContain(`\n${marks}\n${text}`);
      const { lines } = buildTabRenderModel({ notes: tab.tracks[0].notes, text, viewMode });
      expect(lines.map((line) => line.marks)).toEqual([[marks.slice(2)], ...Array(5).fill([])]);
    }
  });

  it('prints tremolo bar moves in a row of their own above palm muting', async () => {
    const tab = await parseGuitarProTab(buildSyntheticGuitarProBinary({
      version: 'gp4',
      title: 'Bar',
      tracks: [{
        name: 'Guitar',
        program: 27,
        measures: [[
          { bar: [[0, 0], [30, -100], [60, 0]], notes: [{ string: 6, fret: 3, palmMute: true }] },
          { bar: [[0, 0], [60, -600]], notes: [{ string: 6, fret: 5 }, { string: 5, fret: 5 }] },
        ]],
      }],
    }), 'bar.gp4');
    expect(buildExportTabText(tab, 'normal')).toContain(`\n     bar -2 0 bar -12\n     P.M.\n${tab.tabText}`);
    expect(buildTabRenderModel({ notes: tab.tracks[0].notes, text: tab.tabText, viewMode: 'normal' }).lines[0].marks)
      .toEqual(['   bar -2 0 bar -12', '   P.M.']);
  });

  it('adds no row to a tab without palm muting', async () => {
    const tab = await importRhythm('oxo');
    expect(buildExportTabText(tab, 'normal')).not.toContain('P.M.');
  });

  it('survives saving to the library', async () => {
    const tab = await importRhythm('PPPo');
    const saved = unpackImportedTab(JSON.parse(JSON.stringify(packImportedTab(tab))));
    expect(saved && buildExportTabText(saved, 'normal')).toBe(buildExportTabText(tab, 'normal'));
  });
});
