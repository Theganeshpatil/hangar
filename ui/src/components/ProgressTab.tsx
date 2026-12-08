import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  Calendar,
  Check,
  Copy,
  FileText,
  GitCommitHorizontal,
  History,
  Lock,
  Plus,
  Search,
} from 'lucide-react';
import { ApiError, hubApi } from '../api/client';
import type {
  IndexedProgressEntry,
  IndexedTask,
  ProjectIndex,
} from '../types/hub';
import { DocumentViewerSkeleton, LoadingAnnouncer } from './Skeletons';
import { useToast } from './ToastStack';

interface ProgressTabProps {
  projectId: string;
  progress: ProjectIndex['progress'];
  activeTasks: IndexedTask[];
  archivedTasks: IndexedTask[];
  focusedProgressIndex?: number | null;
  focusKey?: string | null;
  onProgressAdded: () => Promise<void>;
  onOpenTaskById: (taskId: string) => void;
}

interface IndexedTimelineItem {
  index: number;
  entry: IndexedProgressEntry;
}

function renderSummaryWithInlineCode(text: string): ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  if (parts.length === 1) {
    return text;
  }
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1 py-0.5 font-mono text-[11px] text-[var(--text-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function ProgressTab({
  projectId,
  progress,
  activeTasks,
  archivedTasks,
  focusedProgressIndex,
  focusKey,
  onProgressAdded,
  onOpenTaskById,
}: ProgressTabProps) {
  const toast = useToast();
  const [viewMode, setViewMode] = useState<'timeline' | 'raw'>('timeline');
  const [filterQuery, setFilterQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(() =>
    focusedProgressIndex !== null &&
    focusedProgressIndex !== undefined &&
    focusedProgressIndex >= 0
      ? focusedProgressIndex
      : null,
  );
  const lastHandledFocusKeyRef = useRef<string | null>(null);

  // Quick Log Form State
  const [summary, setSummary] = useState('');
  const [taskId, setTaskId] = useState('');
  const [commit, setCommit] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Raw View State
  const [rawContent, setRawContent] = useState<string | null>(null);
  const [rawLoading, setRawLoading] = useState(false);
  const [rawMissing, setRawMissing] = useState(false);
  const [rawError, setRawError] = useState<string | null>(null);
  const [copiedRaw, setCopiedRaw] = useState(false);

  const summaryInputId = useId();
  const taskInputId = useId();
  const commitInputId = useId();
  const datalistId = useId();
  const itemRefs = useRef<Map<number, HTMLLIElement>>(new Map());

  const knownTaskIds = useMemo(() => {
    const ids = new Set<string>();
    for (const t of activeTasks) {
      ids.add(t.id);
    }
    for (const t of archivedTasks) {
      ids.add(t.id);
    }
    return ids;
  }, [activeTasks, archivedTasks]);

  const allTasksForSuggestions = useMemo(
    () => [...activeTasks, ...archivedTasks],
    [activeTasks, archivedTasks],
  );

  const indexedEntries = useMemo<IndexedTimelineItem[]>(
    () => progress.entries.map((entry, index) => ({ index, entry })),
    [progress.entries],
  );

  const filteredEntries = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) {
      return indexedEntries;
    }
    return indexedEntries.filter(({ entry }) => {
      const haystack = [
        entry.date,
        entry.taskId ?? '',
        entry.summary,
        entry.commit ?? '',
      ]
        .join('\n')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [indexedEntries, filterQuery]);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ date: string; items: IndexedTimelineItem[] }> = [];
    const byDate = new Map<string, IndexedTimelineItem[]>();

    for (const item of filteredEntries) {
      let bucket = byDate.get(item.entry.date);
      if (!bucket) {
        bucket = [];
        byDate.set(item.entry.date, bucket);
        groups.push({ date: item.entry.date, items: bucket });
      }
      bucket.push(item);
    }
    return groups;
  }, [filteredEntries]);

  useEffect(() => {
    if (
      !focusKey ||
      focusedProgressIndex === null ||
      focusedProgressIndex === undefined ||
      focusedProgressIndex < 0
    ) {
      return;
    }
    if (focusKey === lastHandledFocusKeyRef.current) {
      return;
    }
    lastHandledFocusKeyRef.current = focusKey;
    setViewMode('timeline');
    setFilterQuery('');
    setHighlightedIndex(focusedProgressIndex);
    queueMicrotask(() => {
      itemRefs.current
        .get(focusedProgressIndex)
        ?.scrollIntoView?.({ block: 'center' });
    });
  }, [focusedProgressIndex, focusKey]);

  const loadRawProgress = useCallback(async () => {
    setRawLoading(true);
    setRawError(null);
    setRawMissing(false);
    try {
      const doc = await hubApi.getDoc(projectId, 'progress.md');
      setRawContent(doc.content);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setRawMissing(true);
        setRawContent(null);
      } else {
        setRawError(
          err instanceof Error ? err.message : 'Failed to load progress.md.',
        );
      }
    } finally {
      setRawLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (viewMode === 'raw') {
      void loadRawProgress();
    }
  }, [viewMode, progress.contentHash, loadRawProgress]);

  const handleAddEntry = async (e: FormEvent) => {
    e.preventDefault();
    const cleanSummary = summary.trim();
    if (!cleanSummary) {
      setSubmitError('Summary cannot be empty.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const cleanTaskId = taskId.trim();
      await hubApi.addProgressEntry(projectId, {
        summary: cleanSummary,
        taskId: cleanTaskId || undefined,
        commit: commit.trim() || undefined,
      });
      setSummary('');
      setTaskId('');
      setCommit('');
      setHighlightedIndex(0);
      await onProgressAdded();
      toast.success('Logged progress entry', cleanTaskId || undefined);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to add progress entry.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRaw = async () => {
    if (!rawContent) {
      return;
    }
    try {
      await navigator.clipboard?.writeText(rawContent);
      setCopiedRaw(true);
      toast.info('Copied raw progress.md');
      window.setTimeout(() => setCopiedRaw(false), 1600);
    } catch {
      toast.error('Failed to copy progress.md');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[var(--text-muted)]" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Progress Log
          </h2>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            {progress.entries.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {viewMode === 'timeline' ? (
            <div className="relative w-full sm:w-52">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter progress entries"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter entries, T-NNN, SHA…"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1 pr-2.5 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          ) : null}

          <div
            className="hangar-toolbar inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
            role="group"
            aria-label="Progress view mode"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'timeline'}
              onClick={() => setViewMode('timeline')}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <History className="h-3.5 w-3.5" />
              Timeline
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'raw'}
              onClick={() => setViewMode('raw')}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <FileText className="h-3.5 w-3.5" />
              Raw progress.md
            </button>
          </div>
        </div>
      </div>

      {/* Inline Append-Only Quick Log Entry Form */}
      {viewMode === 'timeline' ? (
        <form
          onSubmit={handleAddEntry}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_140px_130px_auto] md:items-end">
            <div>
              <label
                htmlFor={summaryInputId}
                className="block text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Quick Log Entry
              </label>
              <input
                id={summaryInputId}
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Logged milestone, shipped fix, or verified tests…"
                className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor={taskInputId}
                className="block text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Task ID (optional)
              </label>
              <input
                id={taskInputId}
                type="text"
                list={datalistId}
                value={taskId}
                onChange={(e) => setTaskId(e.target.value)}
                placeholder="T-007"
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <datalist id={datalistId}>
                {allTasksForSuggestions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.data.title}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor={commitInputId}
                className="block text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Commit (optional)
              </label>
              <input
                id={commitInputId}
                type="text"
                value={commit}
                onChange={(e) => setCommit(e.target.value)}
                placeholder="abc1234"
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {submitting ? 'Logging…' : 'Log Entry'}
            </button>
          </div>

          {submitError ? (
            <p
              role="alert"
              className="mt-2.5 rounded-lg bg-[var(--danger-bg)] px-3 py-1.5 text-xs font-medium text-[var(--danger-fg)]"
            >
              {submitError}
            </p>
          ) : null}
        </form>
      ) : null}

      {/* Timeline vs Raw View */}
      {viewMode === 'raw' ? (
        <section
          aria-label="Raw progress.md viewer"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>
                Read-only raw <code>progress.md</code> — use Quick Log in
                Timeline view to append entries.
              </span>
            </div>
            {rawContent ? (
              <button
                type="button"
                onClick={() => void handleCopyRaw()}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                {copiedRaw ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--success-fg)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Raw
                  </>
                )}
              </button>
            ) : null}
          </div>

          <LoadingAnnouncer
            loading={rawLoading}
            message="Loading progress.md…"
          />
          {rawLoading ? (
            <DocumentViewerSkeleton compact />
          ) : rawMissing ? (
            <p className="text-xs text-[var(--text-muted)]">
              No <code>progress.md</code> file exists yet. Log your first entry
              in Timeline view to create it.
            </p>
          ) : rawError ? (
            <p role="alert" className="text-xs text-[var(--danger-fg)]">
              {rawError}
            </p>
          ) : (
            <pre className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[var(--text-primary)]">
              {rawContent ?? ''}
            </pre>
          )}
        </section>
      ) : groupedByDate.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <History className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
            {progress.entries.length === 0
              ? 'No progress entries yet'
              : 'No matching entries'}
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {progress.entries.length === 0
              ? 'Use the Quick Log form above or run hangar done / hangar log from the CLI.'
              : 'Try adjusting your filter query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <section
              key={group.date}
              aria-label={`Progress entries for ${group.date}`}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <header className="mb-3 flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
                <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
                <h3 className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                  {group.date}
                </h3>
                <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)] tabular-nums">
                  {group.items.length}
                </span>
              </header>

              <ol className="relative ml-2 space-y-2.5 border-l border-[var(--border-subtle)] pl-4">
                {group.items.map(({ index, entry }) => {
                  const isHighlighted = highlightedIndex === index;
                  const taskExists = entry.taskId
                    ? knownTaskIds.has(entry.taskId)
                    : false;
                  return (
                    <li
                      key={`${entry.date}:${index}:${entry.rawLine}`}
                      ref={(el) => {
                        if (el) {
                          itemRefs.current.set(index, el);
                        } else {
                          itemRefs.current.delete(index);
                        }
                      }}
                      data-highlighted={isHighlighted ? 'true' : undefined}
                      className={`relative rounded-lg border px-3 py-2 text-xs transition-colors ${
                        isHighlighted
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/45'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute top-3 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] ${
                          isHighlighted
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--border-strong)]'
                        }`}
                      />

                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 leading-relaxed text-[var(--text-primary)]">
                          {entry.taskId ? (
                            taskExists ? (
                              <button
                                type="button"
                                onClick={() => onOpenTaskById(entry.taskId!)}
                                title={`Open ${entry.taskId}`}
                                className="mr-2 inline-flex items-center rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)]"
                              >
                                {entry.taskId}
                              </button>
                            ) : (
                              <span className="mr-2 inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                                {entry.taskId}
                              </span>
                            )
                          ) : null}
                          <span>
                            {renderSummaryWithInlineCode(entry.summary)}
                          </span>
                        </div>

                        {entry.commit ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                            <GitCommitHorizontal className="h-3 w-3 text-[var(--text-muted)]" />
                            {entry.commit}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
