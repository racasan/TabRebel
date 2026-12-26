export const MODULE_CATALOG = {
  'capo-transpose': { label: 'Capo & Transpose' },
  'guitar-neck': { label: 'Guitar Neck' },
  import: { label: 'Import' },
  'saved-tabs': { label: 'Saved Tabs' },
  'imported-tab-info': { label: 'Imported Tab Info' },
  'practice-controls': { label: 'Practice Controls' },
  'scale-details': { label: 'Scale Details' },
  'scale-selector': { label: 'Scale Selector' },
  'tab-display': { label: 'Tab Display' },
  'tempo-control': { label: 'Tempo Control' },
  'view-play-control': { label: 'View / Play Control' },
} as const;

export type AppModuleId = keyof typeof MODULE_CATALOG;

export type ModuleRegion = 'sidebar' | 'main';

export interface ModulePlacement {
  id: AppModuleId;
  region: ModuleRegion;
}

/**
 * The visible module order for each web tab.
 *
 * Removing a placement removes that module from the page. Adding a placement
 * makes it available to that page once the page supplies the module's data.
 */
export const PAGE_MODULE_LAYOUTS = {
  practice: [
    { id: 'import', region: 'sidebar' },
    { id: 'saved-tabs', region: 'sidebar' },
    { id: 'practice-controls', region: 'sidebar' },
    { id: 'tempo-control', region: 'sidebar' },
    { id: 'capo-transpose', region: 'sidebar' },
    { id: 'imported-tab-info', region: 'main' },
    { id: 'view-play-control', region: 'main' },
    { id: 'guitar-neck', region: 'main' },
    { id: 'tab-display', region: 'main' },
  ],
} as const satisfies Record<string, readonly ModulePlacement[]>;

export type ConfigurablePage = keyof typeof PAGE_MODULE_LAYOUTS;

export function getPageModules(page: ConfigurablePage, region?: ModuleRegion): AppModuleId[] {
  return PAGE_MODULE_LAYOUTS[page]
    .filter((placement) => region === undefined || placement.region === region)
    .map((placement) => placement.id);
}
