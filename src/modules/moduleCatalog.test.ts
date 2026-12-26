import { describe, expect, it } from 'vitest';
import { getPageModules, MODULE_CATALOG } from './moduleCatalog';

describe('module catalog', () => {
  it('uses the names supplied for the visible modules', () => {
    expect(Object.values(MODULE_CATALOG).map((module) => module.label)).toEqual([
      'Capo & Transpose', 'Guitar Neck', 'Import', 'Saved Tabs', 'Imported Tab Info', 'Practice Controls', 'Scale Details',
      'Scale Selector', 'Tab Display', 'Tempo Control', 'View / Play Control',
    ]);
  });

  it('provides ordered module layouts for configurable tabs', () => {
    expect(getPageModules('practice', 'sidebar')).toEqual([
      'import', 'saved-tabs', 'practice-controls', 'tempo-control', 'capo-transpose',
    ]);
    expect(getPageModules('practice', 'main')).toEqual(['imported-tab-info', 'view-play-control', 'guitar-neck', 'tab-display']);
  });
});
