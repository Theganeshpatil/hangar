import { CircleHelp, Layers, Search } from 'lucide-react';
import type { SseConnectionState } from '../hooks/useHubEvents';
import { ThemeToggle } from './ThemeToggle';

interface AppHeaderProps {
  projectName?: string;
  sseState: SseConnectionState;
  onNavigateHome: () => void;
  onOpenSearch: () => void;
  onOpenShortcuts: () => void;
}

export function AppHeader({
  projectName,
  sseState,
  onNavigateHome,
  onOpenSearch,
  onOpenShortcuts,
}: AppHeaderProps) {
  const sseLabel =
    sseState === 'live'
      ? 'Live'
      : sseState === 'connecting'
        ? 'Connecting'
        : 'Reconnecting';

  const sseDotColor =
    sseState === 'live'
      ? 'bg-[var(--success-fg)]'
      : sseState === 'connecting'
        ? 'bg-[var(--warning-fg)]'
        : 'bg-[var(--danger-fg)]';

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-sm font-semibold tracking-tight text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-text)]">
              <Layers className="h-3.5 w-3.5" />
            </span>
            <span>Hangar</span>
          </button>
          {projectName ? (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">
                /
              </span>
              <span className="truncate text-sm font-medium text-[var(--text-secondary)]">
                {projectName}
              </span>
            </>
          ) : null}
        </nav>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search across all projects"
            title="Global search (Cmd/Ctrl+K)"
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            <span className="hidden sm:inline">Search…</span>
            <kbd className="hangar-kbd">⌘K</kbd>
          </button>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]"
            title={`SSE event stream: ${sseLabel}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${sseDotColor}`}
              aria-hidden="true"
            />
            <span>{sseLabel}</span>
          </span>
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
