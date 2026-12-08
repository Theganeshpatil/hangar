import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  GitCommitHorizontal,
  Link2,
  Lock,
  Search,
} from 'lucide-react';
import type { IndexedTask, TaskRefSummary } from '../types/hub';
import { PriorityBadge } from './Badges';
import { MarkdownView } from './MarkdownView';

type ArchiveSortKey = 'completed_desc' | 'id_asc' | 'id_desc';

interface ArchiveTabProps {
  projectId: string;
  archivedTasks: IndexedTask[];
  focusedTaskId?: string | null;
  focusKey?: string | null;
  onRequestUnarchive: (task: IndexedTask) => void;
  onNavigateRelative?: (href: string) => boolean;
  onOpenTaskById?: (taskId: string) => void;
  resolveTaskRef?: (taskId: string) => TaskRefSummary | null;
}

function parseTaskNum(id: string): number {
  const m = /^T-(\d+)$/.exec(id);
  return m?.[1] ? Number.parseInt(m[1], 10) : 0;
}

function sortArchivedList(
  tasks: IndexedTask[],
  sortBy: ArchiveSortKey,
): IndexedTask[] {
  return [...tasks].sort((a, b) => {
    if (sortBy === 'id_asc') {
      return parseTaskNum(a.id) - parseTaskNum(b.id);
    }
    if (sortBy === 'id_desc') {
      return parseTaskNum(b.id) - parseTaskNum(a.id);
    }
    const dateA = a.data.completed ?? a.data.updated;
    const dateB = b.data.completed ?? b.data.updated;
    if (dateB !== dateA) {
      return dateB.localeCompare(dateA);
    }
    return parseTaskNum(b.id) - parseTaskNum(a.id);
  });
}

export function ArchiveTab({
  projectId,
  archivedTasks,
  focusedTaskId,
  focusKey,
  onRequestUnarchive,
  onNavigateRelative,
  onOpenTaskById,
  resolveTaskRef,
}: ArchiveTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [milestoneFilter, setMilestoneFilter] = useState('all');
  const [sortBy, setSortBy] = useState<ArchiveSortKey>('completed_desc');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(() => {
    if (focusedTaskId && archivedTasks.some((t) => t.id === focusedTaskId)) {
      return focusedTaskId;
    }
    return sortArchivedList(archivedTasks, 'completed_desc')[0]?.id ?? null;
  });
  const lastHandledFocusKeyRef = useRef<string | null>(
    focusedTaskId && focusKey && archivedTasks.some((t) => t.id === focusedTaskId)
      ? focusKey
      : null,
  );

  const milestones = useMemo(() => {
    const set = new Set<string>();
    for (const task of archivedTasks) {
      if (task.data.milestone) {
        set.add(task.data.milestone);
      }
    }
    return [...set].sort();
  }, [archivedTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = archivedTasks.filter((task) => {
      if (
        milestoneFilter !== 'all' &&
        (task.data.milestone ?? '') !== milestoneFilter
      ) {
        return false;
      }
      if (!q) {
        return true;
      }
      const haystack = [
        task.id,
        task.data.title,
        task.data.milestone ?? '',
        (task.data.tags ?? []).join(' '),
        task.data.commit ?? '',
        task.body,
      ]
        .join('\n')
        .toLowerCase();
      return haystack.includes(q);
    });

    return sortArchivedList(filtered, sortBy);
  }, [archivedTasks, searchQuery, milestoneFilter, sortBy]);

  useEffect(() => {
    if (!focusKey || !focusedTaskId) {
      return;
    }
    if (focusKey === lastHandledFocusKeyRef.current) {
      return;
    }
    const target = archivedTasks.find((t) => t.id === focusedTaskId);
    if (target) {
      lastHandledFocusKeyRef.current = focusKey;
      setSearchQuery('');
      setMilestoneFilter('all');
      setSelectedTaskId(target.id);
    }
  }, [focusedTaskId, focusKey, archivedTasks]);

  useEffect(() => {
    if (archivedTasks.length === 0) {
      setSelectedTaskId(null);
      return;
    }
    if (
      !selectedTaskId ||
      !archivedTasks.some((task) => task.id === selectedTaskId)
    ) {
      setSelectedTaskId(filteredTasks[0]?.id ?? archivedTasks[0]?.id ?? null);
    }
  }, [archivedTasks, filteredTasks, selectedTaskId]);

  const selectedTask = useMemo(
    () => archivedTasks.find((t) => t.id === selectedTaskId) ?? null,
    [archivedTasks, selectedTaskId],
  );

  if (archivedTasks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-14 text-center">
        <Archive className="mx-auto h-9 w-9 text-[var(--text-muted)]" />
        <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
          No archived tasks yet
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Completed tasks archived via <code>hangar done</code> or Quick Archive
          appear here without polluting active agent context.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Left Pane: Filterable Archived Task List */}
      <aside
        aria-label="Archived tasks list"
        className="min-w-0 space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
      >
        <div className="flex items-center justify-between px-1">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            <Archive className="h-3.5 w-3.5" />
            Archived ({filteredTasks.length}
            {filteredTasks.length !== archivedTasks.length
              ? `/${archivedTasks.length}`
              : ''}
            )
          </h2>
        </div>

        <div className="space-y-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Filter archived tasks"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by ID, title, tag, commit…"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pr-2.5 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Filter archive by milestone"
              value={milestoneFilter}
              onChange={(e) => setMilestoneFilter(e.target.value)}
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All milestones</option>
              {milestones.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort archived tasks"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ArchiveSortKey)}
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="completed_desc">Newest completed</option>
              <option value="id_desc">ID descending</option>
              <option value="id_asc">ID ascending</option>
            </select>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">
            No archived tasks match the current filter.
          </p>
        ) : (
          <nav aria-label="Archived tasks" className="space-y-1.5">
            {filteredTasks.map((task) => {
              const active = selectedTask?.id === task.id;
              const completedDate = task.data.completed ?? task.data.updated;
              return (
                <button
                  key={task.id}
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => setSelectedTaskId(task.id)}
                  className={`flex w-full flex-col gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        active
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {task.id}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)] tabular-nums">
                      <Calendar className="h-3 w-3" />
                      {completedDate}
                    </span>
                  </div>
                  <span
                    className={`line-clamp-2 text-xs font-medium ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {task.data.title}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                    {task.data.commit ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[var(--text-secondary)]">
                        <GitCommitHorizontal className="h-2.5 w-2.5" />
                        {task.data.commit}
                      </span>
                    ) : null}
                    {task.data.milestone ? (
                      <span className="truncate rounded bg-[var(--bg-subtle)] px-1.5 py-0.5">
                        {task.data.milestone}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </nav>
        )}
      </aside>

      {/* Right Pane: Read-Only Archived Spec & Implementation Notes Viewer */}
      <section
        aria-label="Archived task specification"
        className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
      >
        {!selectedTask ? (
          <div className="py-14 text-center text-xs text-[var(--text-muted)]">
            Select an archived task on the left to inspect its spec and
            implementation notes.
          </div>
        ) : (
          <div className="space-y-4">
            <header className="space-y-3 border-b border-[var(--border-subtle)] pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
                      {selectedTask.id}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--success-fg)]">
                      <Lock className="h-3 w-3" />
                      Archived (Read-Only)
                    </span>
                    <PriorityBadge priority={selectedTask.data.priority} />
                  </div>
                  <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                    {selectedTask.data.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => onRequestUnarchive(selectedTask)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  Un-archive
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="h-3.5 w-3.5" />
                  Completed:{' '}
                  <strong className="font-medium text-[var(--text-secondary)]">
                    {selectedTask.data.completed ?? selectedTask.data.updated}
                  </strong>
                </span>
                {selectedTask.data.commit ? (
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                    <GitCommitHorizontal className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    {selectedTask.data.commit}
                  </span>
                ) : null}
                {selectedTask.data.milestone ? (
                  <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    {selectedTask.data.milestone}
                  </span>
                ) : null}
                {selectedTask.data.tags?.map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px]"
                  >
                    #{tag}
                  </span>
                ))}
                <span className="font-mono text-[11px]">
                  {selectedTask.relativePath}
                </span>
                {selectedTask.data.depends_on?.length ? (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    <span>· Depends on</span>
                    {selectedTask.data.depends_on.map((depId) => {
                      const refInfo = resolveTaskRef?.(depId) ?? null;
                      const tooltip = refInfo
                        ? refInfo.archived
                          ? `${refInfo.id}: ${refInfo.title} (archived)`
                          : `${refInfo.id}: ${refInfo.title}`
                        : `Open ${depId}`;
                      return onOpenTaskById ? (
                        <button
                          key={depId}
                          type="button"
                          onClick={() => onOpenTaskById(depId)}
                          title={tooltip}
                          aria-label={
                            refInfo?.archived
                              ? `Open archived dependency ${depId}`
                              : `Open dependency ${depId}`
                          }
                          className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                        >
                          <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                          {depId}
                        </button>
                      ) : (
                        <span
                          key={depId}
                          className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px]"
                        >
                          <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                          {depId}
                        </span>
                      );
                    })}
                  </span>
                ) : null}
              </div>
            </header>

            <MarkdownView
              projectId={projectId}
              content={selectedTask.body}
              onNavigateRelative={onNavigateRelative}
            />
          </div>
        )}
      </section>
    </div>
  );
}
