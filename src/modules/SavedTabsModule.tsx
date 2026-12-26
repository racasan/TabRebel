import { useMemo } from 'react';
import { Library, Star } from 'lucide-react';
import { getPracticeLibrarySections } from '../storage/libraryOrganization';
import type { LibraryItem } from '../types/tab';
import { formatFileName } from '../utils/formatFileName';

export interface SavedTabsModuleProps {
  items: LibraryItem[];
  onFavoriteChange: (id: string, isFavorite: boolean) => void;
  onManageLibrary: () => void;
  onOpen: (item: LibraryItem) => void;
}

interface QuickSavedTabProps {
  item: LibraryItem;
  onFavoriteChange: SavedTabsModuleProps['onFavoriteChange'];
  onOpen: SavedTabsModuleProps['onOpen'];
}

function QuickSavedTab({ item, onFavoriteChange, onOpen }: QuickSavedTabProps) {
  return (
    <article className="saved-tab-item saved-tab-quick-item">
      <button className="saved-tab-open" type="button" onClick={() => onOpen(item)}>
        <strong>{item.title}</strong>
        <span title={item.sourceFileName}>{formatFileName(item.sourceFileName, 28)}</span>
      </button>
      <button
        aria-label={`${item.isFavorite ? 'Remove' : 'Add'} ${item.title} ${item.isFavorite ? 'from' : 'to'} favorites`}
        aria-pressed={item.isFavorite}
        className={`icon-button saved-tab-favorite${item.isFavorite ? ' active' : ''}`}
        title={item.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        type="button"
        onClick={() => onFavoriteChange(item.id, !item.isFavorite)}
      >
        <Star fill={item.isFavorite ? 'currentColor' : 'none'} size={16} />
      </button>
    </article>
  );
}

export function SavedTabsModule({
  items,
  onFavoriteChange,
  onManageLibrary,
  onOpen,
}: SavedTabsModuleProps) {
  const sections = useMemo(() => getPracticeLibrarySections(items), [items]);

  return (
    <section className="panel saved-tabs-panel" data-module-id="saved-tabs">
      <div className="panel-title">
        <Library size={18} />
        <h2>Saved Tabs</h2>
      </div>
      {items.length === 0 ? (
        <p className="helper-text">Saved tabs will appear here.</p>
      ) : (
        <div className="saved-tabs-quick-list">
          {sections.favorites.length > 0 ? (
            <section aria-label="Favorite saved tabs">
              <h3>Favorites</h3>
              <div className="saved-tabs-list">
                {sections.favorites.map((item) => (
                  <QuickSavedTab
                    item={item}
                    key={item.id}
                    onFavoriteChange={onFavoriteChange}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            </section>
          ) : null}
          {sections.recent.length > 0 ? (
            <section aria-label="Recent saved tabs">
              <h3>Recent</h3>
              <div className="saved-tabs-list">
                {sections.recent.map((item) => (
                  <QuickSavedTab
                    item={item}
                    key={item.id}
                    onFavoriteChange={onFavoriteChange}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
      <button className="secondary-action saved-tabs-manage" type="button" onClick={onManageLibrary}>
        Manage Library
      </button>
    </section>
  );
}
