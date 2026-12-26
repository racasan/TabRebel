import {
  Clock,
  Download,
  Library,
  MapPin,
  Pencil,
  Save,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { getTuningDisplayLabels } from '../audio/guitarTuning';
import { formatPracticeDuration } from '../storage/libraryModel';
import {
  getLibraryViewItems,
  type LibraryView,
} from '../storage/libraryOrganization';
import type { LibraryItem } from '../types/tab';
import { formatFileName } from '../utils/formatFileName';

export interface LibraryPageProps {
  items: LibraryItem[];
  statusMessage?: string | null;
  onClearLibrary?: () => void;
  onDelete: (id: string) => void;
  onExportLibrary?: () => void;
  onFavoriteChange: (id: string, isFavorite: boolean) => void;
  onImportLibrary?: (rawJson: string) => void;
  onImportLibraryError?: () => void;
  onLocationChange: (id: string, sourceLocation: string) => void;
  onOpen: (item: LibraryItem) => void;
}

const LIBRARY_VIEWS: Array<{ id: LibraryView; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'recent', label: 'Recent' },
  { id: 'favorites', label: 'Favorites' },
];

function formatLastOpened(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

export function LibraryPage({
  items,
  statusMessage = null,
  onClearLibrary,
  onDelete,
  onExportLibrary,
  onFavoriteChange,
  onImportLibrary,
  onImportLibraryError,
  onLocationChange,
  onOpen,
}: LibraryPageProps) {
  const [view, setView] = useState<LibraryView>('all');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [locationDraft, setLocationDraft] = useState('');
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const visibleItems = useMemo(
    () => getLibraryViewItems(items, view, query),
    [items, query, view],
  );

  function startEditing(item: LibraryItem) {
    setEditingId(item.id);
    setLocationDraft(item.sourceLocation ?? '');
  }

  function cancelEditing() {
    setEditingId(null);
    setLocationDraft('');
  }

  function saveLocation(id: string) {
    onLocationChange(id, locationDraft);
    cancelEditing();
  }

  async function handleBackupFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !onImportLibrary) return;
    let content: string;
    try {
      content = await file.text();
    } catch {
      onImportLibraryError?.();
      return;
    }
    onImportLibrary(content);
  }

  function getEmptyMessage() {
    if (query.trim()) return 'No saved tabs match this search.';
    if (view === 'favorites') return 'No favorite tabs yet.';
    if (view === 'recent') return 'No recent tabs yet.';
    return 'No saved tabs yet. Save a tab from Practice to add it here.';
  }

  return (
    <section className="library-page" aria-labelledby="library-page-title">
      <header className="library-page-heading">
        <div>
          <p className="eyebrow">Saved practice material</p>
          <h1 id="library-page-title"><Library size={24} /> Library</h1>
          <p>Search, favorite, back up, and reopen tabs stored on this device.</p>
        </div>
        <div className="library-heading-right">
          <span aria-label={`${items.length} saved tabs`} className="library-count">
            {items.length} {items.length === 1 ? 'tab' : 'tabs'}
          </span>
          {(onExportLibrary || onImportLibrary || onClearLibrary) ? (
            <div className="library-backup-actions">
              {onExportLibrary ? (
                <button
                  className="secondary-action"
                  disabled={items.length === 0}
                  type="button"
                  onClick={onExportLibrary}
                >
                  <Download size={15} />
                  Export backup
                </button>
              ) : null}
              {onImportLibrary ? (
                <>
                  <input
                    accept=".json,application/json"
                    hidden
                    ref={backupFileInputRef}
                    type="file"
                    onChange={(event) => void handleBackupFileSelected(event)}
                  />
                  <button
                    className="secondary-action"
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                  >
                    <Upload size={15} />
                    Import backup
                  </button>
                </>
              ) : null}
              {onClearLibrary && items.length > 0 ? (
                isConfirmingClear ? (
                  <div className="library-clear-confirm">
                    <button
                      className="danger-action"
                      type="button"
                      onClick={() => {
                        setIsConfirmingClear(false);
                        onClearLibrary();
                      }}
                    >
                      Confirm clear all
                    </button>
                    <button
                      className="secondary-action"
                      type="button"
                      onClick={() => setIsConfirmingClear(false)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    className="secondary-action"
                    type="button"
                    onClick={() => setIsConfirmingClear(true)}
                  >
                    <Trash2 size={15} />
                    Clear library
                  </button>
                )
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {statusMessage ? (
        <p className="library-status-banner" role="status">{statusMessage}</p>
      ) : null}

      <div className="library-toolbar">
        <label className="library-search">
          <span className="visually-hidden">Search saved tabs</span>
          <Search aria-hidden="true" size={18} />
          <input
            aria-label="Search saved tabs"
            placeholder="Search title, artist, or filename"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          {query ? (
            <button
              aria-label="Clear saved tab search"
              className="icon-button"
              title="Clear search"
              type="button"
              onClick={() => setQuery('')}
            >
              <X size={16} />
            </button>
          ) : null}
        </label>
        <div aria-label="Library view" className="library-view-control" role="tablist">
          {LIBRARY_VIEWS.map((option) => (
            <button
              aria-selected={view === option.id}
              className={view === option.id ? 'active' : ''}
              key={option.id}
              role="tab"
              type="button"
              onClick={() => setView(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <p aria-live="polite" className="library-results-count">
        Showing {visibleItems.length} of {items.length} saved {items.length === 1 ? 'tab' : 'tabs'}
      </p>

      {visibleItems.length === 0 ? (
        <div className="library-empty-state">
          <Library aria-hidden="true" size={30} />
          <p>{getEmptyMessage()}</p>
        </div>
      ) : (
        <div className="library-grid">
          {visibleItems.map((item) => {
            const isEditing = editingId === item.id;
            const tuningLabel = getTuningDisplayLabels(item.tab.tracks[0]?.tuning).slice().reverse().join(' ');
            const stats = item.practiceStats;

            return (
              <article className="library-item" key={item.id}>
                <div className="library-item-heading">
                  <button className="library-item-open" type="button" onClick={() => onOpen(item)}>
                    <strong>{item.title}</strong>
                    {item.artist ? <span>{item.artist}</span> : null}
                  </button>
                  <button
                    aria-label={`${item.isFavorite ? 'Remove' : 'Add'} ${item.title} ${item.isFavorite ? 'from' : 'to'} favorites`}
                    aria-pressed={item.isFavorite}
                    className={`icon-button saved-tab-favorite${item.isFavorite ? ' active' : ''}`}
                    title={item.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    type="button"
                    onClick={() => onFavoriteChange(item.id, !item.isFavorite)}
                  >
                    <Star fill={item.isFavorite ? 'currentColor' : 'none'} size={18} />
                  </button>
                </div>

                <dl className="library-item-details">
                  <div>
                    <dt>File</dt>
                    <dd title={item.sourceFileName}>{formatFileName(item.sourceFileName, 42)}</dd>
                  </div>
                  <div>
                    <dt>Format</dt>
                    <dd>{item.sourceFormat === 'guitar-pro' ? 'Guitar Pro' : 'ASCII'}</dd>
                  </div>
                  <div>
                    <dt>Tuning</dt>
                    <dd>{tuningLabel}</dd>
                  </div>
                  <div>
                    <dt>Last opened</dt>
                    <dd>{formatLastOpened(item.dateLastOpened)}</dd>
                  </div>
                </dl>

                {stats && stats.sessionsCount > 0 ? (
                  <p className="library-item-practice-stats">
                    <Clock aria-hidden="true" size={14} />
                    Best {stats.bestBpm} BPM · {formatPracticeDuration(stats.totalPracticeMs)} · {stats.sessionsCount} {stats.sessionsCount === 1 ? 'session' : 'sessions'}
                  </p>
                ) : null}

                {item.sourceLocation ? (
                  <p className="library-item-location" title={item.sourceLocation}>
                    <MapPin aria-hidden="true" size={14} />
                    {item.sourceLocation}
                  </p>
                ) : null}

                <div className="library-item-actions">
                  <button className="primary-action" type="button" onClick={() => onOpen(item)}>
                    Open
                  </button>
                  <button
                    aria-label={`Edit file location for ${item.title}`}
                    className="secondary-action"
                    type="button"
                    onClick={() => startEditing(item)}
                  >
                    <Pencil size={15} />
                    File location
                  </button>
                  <button
                    aria-label={`Delete ${item.title}`}
                    className="icon-button"
                    title="Delete saved tab"
                    type="button"
                    onClick={() => onDelete(item.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                {isEditing ? (
                  <form
                    className="saved-tab-location-editor library-location-editor"
                    onSubmit={(event) => {
                      event.preventDefault();
                      saveLocation(item.id);
                    }}
                  >
                    <label htmlFor={`library-tab-location-${item.id}`}>File location</label>
                    <input
                      autoFocus
                      id={`library-tab-location-${item.id}`}
                      maxLength={500}
                      placeholder="C:\\Users\\Name\\Tabs\\song.gp4"
                      type="text"
                      value={locationDraft}
                      onChange={(event) => setLocationDraft(event.currentTarget.value)}
                    />
                    <div className="saved-tab-editor-actions">
                      <button className="secondary-action" type="submit">
                        <Save size={14} />
                        Save
                      </button>
                      <button className="secondary-action" type="button" onClick={cancelEditing}>
                        <X size={14} />
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
