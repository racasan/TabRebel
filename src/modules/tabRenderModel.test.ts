import { describe, expect, it } from 'vitest';
import { parseGuitarProTab } from '../importers/guitarPro/guitarProImporter';
import { createSyntheticGp4SingleTrackBuffer } from '../importers/guitarPro/syntheticGuitarProFixtures';
import { buildTabRenderModel } from './tabRenderModel';

describe('buildTabRenderModel', () => {
  it('indexes a large multi-thousand-note stress fixture once as static tab content', async () => {
    const tab = await parseGuitarProTab(
      createSyntheticGp4SingleTrackBuffer(700),
      'synthetic-stress.gp4',
    );
    const notes = tab.tracks[0]?.notes ?? [];

    const model = buildTabRenderModel({
      notes,
      text: tab.tabText,
      viewMode: 'normal',
    });

    expect(notes).toHaveLength(4_200);
    expect(model.noteById.size).toBe(4_200);
    const renderedLines = model.lines.map((line) => line.cells.map((cell) => cell.text).join(''));
    const cellCount = model.lines.reduce((total, line) => total + line.cells.length, 0);
    expect(renderedLines.join('').length).toBeGreaterThan(100_000);
    expect(tab.tabText.split('\n').map((line) => line.slice(2))).toEqual(renderedLines);
    expect(cellCount).toBeLessThan(renderedLines.join('').length / 4);
  }, 10_000);
});
