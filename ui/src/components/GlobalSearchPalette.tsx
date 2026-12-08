import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  Archive,
  CheckSquare,
  FileText,
  FolderKanban,
  History,
  Scale,
  Search,
  X,
} from 'lucide-react';
import { hubApi } from '../api/client';
import type { SearchHit, SearchResultType } from '../types/hub';

type FilterChipKey =
  | 'all'
  | 'task'
  | 'archived_task'
  | 'decision'
  | 'progress'
  | 'docs';

interface GlobalSearchPaletteProps {
  open: boolean;
  currentProjectId: string | null;
  currentProjectName?: string;
  onClose: () => void;
  onSelectHit: (hit: SearchHit) => void;
}

const FILTER_CHIPS: Array<{
  key: FilterChipKey;
  label: string;
  types?: SearchResultType[];
}> = [
  { key: 'all', label: 'All' },
  { key: 'task', label: 'Active', types: ['task'] },
  { key: 'archived_task', label: 'Archived', types: ['archived_task'] },
  { key: 'decision', label: 'Decisions', types: ['decision'] },
  { key: 'progress', label: 'Progress', types: ['progress'] },
  { key: 'docs', label: 'Docs', types: ['doc', 'project'] },
];

const TYPE_META: Record<
  SearchResultType,
  { label: string; badgeClass: string; icon: typeof FileText }
> = {
  task: {
    label: 'Active Task',
    badgeClass: 'bg-[var(--info-bg)] text-[var(--info-fg)]',
    icon: CheckSquare,
  },
  archived_task: {
    label: 'Archived',
    badgeClass: 'bg-[var(--success-bg)] text-[var(--success-fg)]',
    icon: Archive,
  },
  decision: {
    label: 'ADR',
    badgeClass: 'bg-[var(--accent-soft)] text-[var(--accent)]',
    icon: Scale,
  },
  progress: {
    label: 'Progress',
    badgeClass: 'bg-[var(--warning-bg)] text-[var(--warning-fg)]',
    icon: History,
  },
  doc: {
    label: 'Doc',
    badgeClass: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
    icon: FileText,
  },
  project: {
    label: 'Project',
    badgeClass: 'bg-[var(--bg-subtle)] text-[var(--text-primary)]',
    icon: FolderKanban,
  },
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(text: string, query: string): ReactNode {
  const tokens = Array.from(
    new Set(
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    ),
  );
  if (!text || tokens.length === 0) {
    return text;
  }

  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);
  if (parts.length === 1) {
    return text;
  }

  const tokenSet = new Set(tokens);
  return parts.map((part, idx) =>
    tokenSet.has(part.toLowerCase()) ? (
      <mark key={idx} className="hangar-search-mark">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export function GlobalSearchPalette({
  open,
  currentProjectId,
  currentProjectName,
  onClose,
  onSelectHit,
}: GlobalSearchPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const titleId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterChipKey>('all');
  const [scopeToCurrentProject, setScopeToCurrentProject] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [total, setTotal] = useState(0);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      queueMicrotask(() => {
        inputRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!currentProjectId) {
      setScopeToCurrentProject(false);
    }
  }, [currentProjectId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    let removeFallback: (() => void) | undefined;
    if (
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      const outside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      removeFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      removeFallback?.();
    };
  }, [onClose]);

  const selectedTypes = useMemo(
    () => FILTER_CHIPS.find((c) => c.key === activeFilter)?.types,
    [activeFilter],
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setTotal(0);
      setElapsedMs(null);
      setLoading(false);
      setError(null);
      setActiveIndex(0);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await hubApi.search(
          {
            q: trimmed,
            types: selectedTypes,
            projectId:
              scopeToCurrentProject && currentProjectId
                ? currentProjectId
                : undefined,
            limit: 40,
          },
          controller.signal,
        );
        setHits(res.hits);
        setTotal(res.total);
        setElapsedMs(res.elapsedMs);
        setActiveIndex(0);
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          return;
        }
        setError(err instanceof Error ? err.message : 'Search failed.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 60);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, selectedTypes, scopeToCurrentProject, currentProjectId]);

  const handleSelect = (hit: SearchHit) => {
    onSelectHit(hit);
    onClose();
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (hits.length === 0) {
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (activeIndex + 1) % hits.length;
      setActiveIndex(next);
      optionRefs.current[next]?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (activeIndex - 1 + hits.length) % hits.length;
      setActiveIndex(next);
      optionRefs.current[next]?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const target = hits[activeIndex];
      if (target) {
        e.preventDefault();
        handleSelect(target);
      }
    }
  };

  const trimmedQuery = query.trim();
  const activeOptionId =
    hits[activeIndex] !== undefined
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-size="palette"
      className="hangar-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <h1 id={titleId} className="sr-only">
        Global Cross-Repo Search
      </h1>

      {/* Search Input Row */}
      <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
        <Search
          className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          role="combobox"
          aria-label="Search across all projects"
          aria-expanded={hits.length > 0}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder="Search tasks, archive, ADRs, progress log, or docs…"
          className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search query"
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            Clear
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close search palette"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Filter Chips & Project Scope */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-4 py-2">
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Filter results by type"
        >
          {FILTER_CHIPS.map((chip) => {
            const selected = activeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setActiveFilter(chip.key)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  selected
                    ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {currentProjectId ? (
          <div
            className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[11px]"
            role="group"
            aria-label="Search scope"
          >
            <button
              type="button"
              aria-pressed={!scopeToCurrentProject}
              onClick={() => setScopeToCurrentProject(false)}
              className={`rounded px-2 py-0.5 font-medium transition-colors ${
                !scopeToCurrentProject
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              All Projects
            </button>
            <button
              type="button"
              aria-pressed={scopeToCurrentProject}
              onClick={() => setScopeToCurrentProject(true)}
              className={`max-w-[160px] truncate rounded px-2 py-0.5 font-medium transition-colors ${
                scopeToCurrentProject
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title={currentProjectName ?? currentProjectId}
            >
              {currentProjectName ?? currentProjectId}
            </button>
          </div>
        ) : null}
      </div>

      {/* Results List */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {error ? (
          <div
            role="alert"
            className="m-2 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs font-medium text-[var(--danger-fg)]"
          >
            {error}
          </div>
        ) : !trimmedQuery ? (
          <div className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
            <p className="font-medium text-[var(--text-secondary)]">
              Type to search across all registered repositories
            </p>
            <p className="mt-1">
              Matches task IDs (<code>T-001</code>), titles, tags, commit SHAs,
              ADRs, <code>progress.md</code>, and docs.
            </p>
          </div>
        ) : loading && hits.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
            Searching…
          </p>
        ) : hits.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
            No matches for &ldquo;{trimmedQuery}&rdquo;.
          </div>
        ) : (
          <div
            id={listboxId}
            role="listbox"
            aria-label="Search results"
            className="space-y-1"
          >
            {hits.map((hit, idx) => {
              const isActive = idx === activeIndex;
              const meta = TYPE_META[hit.type];
              const Icon = meta.icon;
              return (
                <button
                  key={`${hit.projectId}:${hit.type}:${hit.relativePath}:${hit.progressIndex ?? hit.id ?? idx}`}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(hit)}
                  className={`flex w-full flex-col gap-1 rounded-lg border px-3 py-2 text-left transition-colors ${
                    isActive
                      ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)]/60'
                      : 'border-transparent hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                      >
                        <Icon className="h-3 w-3" />
                        {meta.label}
                      </span>
                      {hit.id ? (
                        <span className="shrink-0 font-mono text-xs font-semibold text-[var(--text-primary)]">
                          {renderHighlightedText(hit.id, query)}
                        </span>
                      ) : null}
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {renderHighlightedText(hit.title, query)}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
                        {hit.projectName}
                      </span>
                      {hit.commit ? (
                        <span className="font-mono text-[10px]">
                          {renderHighlightedText(hit.commit, query)}
                        </span>
                      ) : null}
                      {hit.date ? (
                        <span className="tabular-nums">{hit.date}</span>
                      ) : null}
                    </div>
                  </div>

                  {hit.snippet ? (
                    <p className="line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                      {renderHighlightedText(hit.snippet, query)}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Live Status & Shortcuts */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-4 py-2 text-[11px] text-[var(--text-muted)]">
        <span role="status" aria-live="polite" className="tabular-nums">
          {trimmedQuery
            ? `${total} result${total === 1 ? '' : 's'}${elapsedMs !== null ? ` · ${elapsedMs} ms` : ''}`
            : 'Ready'}
        </span>
        <div className="flex items-center gap-3">
          <span>
            <kbd className="hangar-kbd">↑↓</kbd> navigate
          </span>
          <span>
            <kbd className="hangar-kbd">↵</kbd> open
          </span>
          <span>
            <kbd className="hangar-kbd">Esc</kbd> close
          </span>
        </div>
      </div>
    </dialog>
  );
}
