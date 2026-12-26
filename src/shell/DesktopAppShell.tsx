import { Profiler, type ProfilerOnRenderCallback, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import type { AppPage } from '../platform/platformServices';

interface DesktopAppShellProps {
  activePage: AppPage;
  children: ReactNode;
  onOpenShortcutHelp: () => void;
  onPageChange: (page: AppPage) => void;
  onShellRender?: ProfilerOnRenderCallback;
  pages: Array<{ id: AppPage; label: string }>;
}

export function DesktopAppShell({
  activePage,
  children,
  onOpenShortcutHelp,
  onPageChange,
  onShellRender,
  pages,
}: DesktopAppShellProps) {
  const chrome = (
    <DesktopAppChrome
      activePage={activePage}
      onOpenShortcutHelp={onOpenShortcutHelp}
      onPageChange={onPageChange}
      pages={pages}
    />
  );

  return (
    <>
      {onShellRender ? (
        <Profiler id="app-shell" onRender={onShellRender}>{chrome}</Profiler>
      ) : chrome}
      {children}
    </>
  );
}

interface DesktopAppChromeProps {
  activePage: AppPage;
  onOpenShortcutHelp: () => void;
  onPageChange: (page: AppPage) => void;
  pages: Array<{ id: AppPage; label: string }>;
}

function DesktopAppChrome({
  activePage,
  onOpenShortcutHelp,
  onPageChange,
  pages,
}: DesktopAppChromeProps) {
  return (
    <>
      <header className="app-header">
        <div className="app-brand">
          <h1>TabRebel</h1>
          <p className="eyebrow">Six-string ASCII tab practice</p>
        </div>
        <button
          aria-label="Show keyboard shortcuts"
          className="icon-button shortcut-help-trigger"
          title="Keyboard shortcuts"
          type="button"
          onClick={onOpenShortcutHelp}
        >
          <CircleHelp aria-hidden="true" size={21} />
        </button>
      </header>
      <nav className="page-tabs" aria-label="App pages">
        <div role="tablist" aria-label="App pages">
          {pages.map((page) => (
            <button
              aria-selected={activePage === page.id}
              className={activePage === page.id ? 'active' : ''}
              key={page.id}
              onClick={() => onPageChange(page.id)}
              role="tab"
              type="button"
            >
              {page.label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
