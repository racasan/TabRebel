# TabRebel UI modules

The visible practice tools are independent React components in this folder. Their stable names match the reference-image filenames:

| Module ID | Name | Component |
| --- | --- | --- |
| `guitar-neck` | Guitar Neck | `GuitarNeckModule` |
| `import` | Import | `ImportModule` |
| `saved-tabs` | Saved Tabs | `SavedTabsModule` |
| `imported-tab-info` | Imported Tab Info | `ImportedTabInfoModule` |
| `practice-controls` | Practice Controls | `PracticeControlsModule` |
| `scale-details` | Scale Details | `ScaleBarsModule` and `ScaleMethodModule` |
| `scale-selector` | Scale Selector | `ScaleSelectorModule` |
| `tab-display` | Tab Display | `TabDisplayModule` |
| `tempo-control` | Tempo Control | `TempoControlModule` |
| `view-play-control` | View / Play Control | `ViewPlayControlModule` |

## Add, remove, or reorder a module

1. Edit the relevant page array in `moduleCatalog.ts`.
2. Add the module's React element to that page's module map if the page does not already supply one.
3. Run `npm test` and `npm run build`.

The Practice tab is rendered directly from `PAGE_MODULE_LAYOUTS.practice` through `ModuleStack`. Scales and Tiny Loops already consume the same extracted components, but still own specialized exercise and loop state inside their page components. This keeps playback behavior isolated while allowing the visible modules to be reused.

`data-module-id` attributes are included on module roots for browser inspection and future layout tests.
