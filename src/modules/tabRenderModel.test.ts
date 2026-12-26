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

    expect(notes).toHaveLength(3_500);
    expect(model.noteById.size).toBe(3_500);
    const renderedCharacterCount = model.lines.reduce(
      (total, line) => total + line.cells.length * (line.blockNumber ? 2 : 1),
      0,
    );
    expect(renderedCharacterCount).toBeGreaterThan(25_000);
  }, 10_000);
});
