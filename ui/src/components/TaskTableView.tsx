import { useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Lock,
  Plus,
  Search,
  Unlock,
} from 'lucide-react';
import type {
  HandoffProjectContext,
  IndexedTask,
  Priority,
  TaskStatus,
} from '../types/hub';
import { formatTaskStatusLabel, parseTaskNumericId } from '../utils/format';
import { PriorityBadge, TaskStatusBadge } from './Badges';
import { CopyHandoffButton } from './CopyHandoffButton';

interface TaskTableViewProps {
  project: HandoffProjectContext;
  tasks: IndexedTask[];
  unlockedTaskIds: ReadonlySet<string>;
  busyTaskIds: ReadonlySet<string>;
  onUnlockTask: (taskId: string) => void;
  onOpenDetail: (task: IndexedTask) => void;
  onMoveStatus: (task: IndexedTask, status: TaskStatus) => Promise<void>;
  onCreateTask: (input: {
    title: string;
    priority: Priority;
    milestone?: string;
    tags?: string[];
  }) => Promise<void>;
  onRequestArchive: (task: IndexedTask) => void;
}

type SortField = 'id' | 'priority' | 'status' | 'updated';

const PRIORITY_RANK: Record<Priority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const ALL_STATUSES: TaskStatus[] = [
  'not_started',
  'in_progress',
  'blocked',
  'done',
];

export function TaskTableView({
  project,
  tasks,
  unlockedTaskIds,
  busyTaskIds,
  onUnlockTask,
  onOpenDetail,
  onMoveStatus,
  onCreateTask,
  onRequestArchive,
}: TaskTableViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all');
  const [milestoneFilter, setMilestoneFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('id');
  const [sortAsc, setSortAsc] = useState(true);
  const [sortAnnouncement, setSortAnnouncement] = useState('');

  // Inline "+ New Task" form state
  const [inlineTitle, setInlineTitle] = useState('');
  const [inlinePriority, setInlinePriority] = useState<Priority>('medium');
  const [inlineMilestone, setInlineMilestone] = useState('');
  const [inlineTags, setInlineTags] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const milestones = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.data.milestone) {
        set.add(t.data.milestone);
      }
    }
    return [...set].sort();
  }, [tasks]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      for (const tag of t.data.tags ?? []) {
        set.add(tag);
      }
    }
    return [...set].sort();
  }, [tasks]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tasks.filter((task) => {
      if (statusFilter !== 'all' && task.data.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'all' && task.data.priority !== priorityFilter) {
        return false;
      }
      if (
        milestoneFilter !== 'all' &&
        task.data.milestone !== milestoneFilter
      ) {
        return false;
      }
      if (tagFilter !== 'all' && !(task.data.tags ?? []).includes(tagFilter)) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        task.id.toLowerCase().includes(q) ||
        task.data.title.toLowerCase().includes(q) ||
        (task.data.milestone ?? '').toLowerCase().includes(q) ||
        (task.data.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'id') {
        cmp = parseTaskNumericId(a.id) - parseTaskNumericId(b.id);
      } else if (sortField === 'priority') {
        cmp = PRIORITY_RANK[a.data.priority] - PRIORITY_RANK[b.data.priority];
      } else if (sortField === 'status') {
        cmp = a.data.status.localeCompare(b.data.status);
      } else {
        cmp = a.data.updated.localeCompare(b.data.updated);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [
    tasks,
    search,
    statusFilter,
    priorityFilter,
    milestoneFilter,
    tagFilter,
    sortField,
    sortAsc,
  ]);

  const toggleSort = (field: SortField, label: string) => {
    const nextAsc = sortField === field ? !sortAsc : field === 'id';
    setSortField(field);
    setSortAsc(nextAsc);
    setSortAnnouncement(
      `Sorted by ${label}, ${nextAsc ? 'ascending' : 'descending'}`,
    );
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return (
        <ArrowUpDown
          aria-hidden="true"
          className="h-3 w-3 text-[var(--text-muted)]"
        />
      );
    }
    return sortAsc ? (
      <ArrowUp aria-hidden="true" className="h-3 w-3 text-[var(--accent)]" />
    ) : (
      <ArrowDown aria-hidden="true" className="h-3 w-3 text-[var(--accent)]" />
    );
  };

  const handleInlineCreate = async (e: FormEvent) => {
    e.preventDefault();
    const title = inlineTitle.trim();
    if (!title) {
      setCreateError('Task title is required.');
      return;
    }

    const parsedTags = inlineTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setCreating(true);
    setCreateError(null);
    try {
      await onCreateTask({
        title,
        priority: inlinePriority,
        milestone: inlineMilestone.trim() || undefined,
        tags: parsedTags.length > 0 ? parsedTags : undefined,
      });
      setInlineTitle('');
      setInlineTags('');
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Failed to create task.',
      );
    } finally {
      setCreating(false);
    }
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    milestoneFilter !== 'all' ||
    tagFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, title, milestone, tag…"
            aria-label="Filter tasks"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | TaskStatus)
          }
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        >
          <option value="all">All statuses</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {formatTaskStatusLabel(s)}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) =>
            setPriorityFilter(e.target.value as 'all' | Priority)
          }
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        >
          <option value="all">All priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          aria-label="Filter by milestone"
          value={milestoneFilter}
          onChange={(e) => setMilestoneFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        >
          <option value="all">All milestones</option>
          {milestones.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by tag"
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        >
          <option value="all">All tags</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </select>

        {hasActiveFilters ? (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setPriorityFilter('all');
              setMilestoneFilter('all');
              setTagFilter('all');
            }}
            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            Clear
          </button>
        ) : null}
      </div>

      {/* Inline + New Task Form */}
      <form
        onSubmit={handleInlineCreate}
        aria-label="Quick create task"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
      >
        <input
          type="text"
          value={inlineTitle}
          onChange={(e) => setInlineTitle(e.target.value)}
          placeholder="+ New task title…"
          aria-label="Inline task title"
          className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
        <select
          aria-label="Inline task priority"
          value={inlinePriority}
          onChange={(e) => setInlinePriority(e.target.value as Priority)}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <input
          type="text"
          value={inlineMilestone}
          onChange={(e) => setInlineMilestone(e.target.value)}
          placeholder="Milestone"
          aria-label="Inline task milestone"
          className="w-36 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
        <input
          type="text"
          value={inlineTags}
          onChange={(e) => setInlineTags(e.target.value)}
          placeholder="tags, comma-sep"
          aria-label="Inline task tags"
          className="w-36 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
          {creating ? 'Adding…' : 'New Task'}
        </button>
        {createError ? (
          <p className="w-full text-xs text-[var(--danger-fg)]" role="alert">
            {createError}
          </p>
        ) : null}
      </form>

      <p role="status" className="sr-only">
        {sortAnnouncement}
      </p>

      {/* Task Table */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Project tasks table"
        className="table-wrapper"
      >
        <table className="hangar-table responsive-stack sm:min-w-[780px]">
          <thead>
            <tr>
              <th
                scope="col"
                aria-sort={
                  sortField === 'id'
                    ? sortAsc
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
              >
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => toggleSort('id', 'ID')}
                  className="inline-flex items-center gap-1 uppercase hover:text-[var(--text-primary)]"
                >
                  ID
                  {renderSortIcon('id')}
                </button>
              </th>
              <th scope="col">Title</th>
              <th
                scope="col"
                aria-sort={
                  sortField === 'status'
                    ? sortAsc
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
              >
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => toggleSort('status', 'Status')}
                  className="inline-flex items-center gap-1 uppercase hover:text-[var(--text-primary)]"
                >
                  Status
                  {renderSortIcon('status')}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={
                  sortField === 'priority'
                    ? sortAsc
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
              >
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => toggleSort('priority', 'Priority')}
                  className="inline-flex items-center gap-1 uppercase hover:text-[var(--text-primary)]"
                >
                  Priority
                  {renderSortIcon('priority')}
                </button>
              </th>
              <th scope="col">Milestone</th>
              <th scope="col">Tags</th>
              <th
                scope="col"
                aria-sort={
                  sortField === 'updated'
                    ? sortAsc
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
              >
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => toggleSort('updated', 'Updated')}
                  className="inline-flex items-center gap-1 uppercase hover:text-[var(--text-primary)]"
                >
                  Updated
                  {renderSortIcon('updated')}
                </button>
              </th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="py-8 text-center text-xs text-[var(--text-muted)]"
                >
                  No tasks match the current filters.
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((task) => {
                const isSoftLocked =
                  task.data.status === 'in_progress' &&
                  !unlockedTaskIds.has(task.id);
                const isBusy = busyTaskIds.has(task.id);

                return (
                  <tr key={task.id}>
                    <th scope="row" className="font-mono text-xs font-semibold">
                      {task.id}
                    </th>
                    <td data-label="Title">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(task)}
                        className="text-left font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                      >
                        {task.data.title}
                      </button>
                    </td>
                    <td data-label="Status">
                      <div className="flex items-center gap-1.5">
                        <TaskStatusBadge status={task.data.status} />
                        {task.data.status === 'in_progress' ? (
                          isSoftLocked ? (
                            <button
                              type="button"
                              onClick={() => onUnlockTask(task.id)}
                              className="inline-flex items-center gap-0.5 rounded border border-[var(--info-fg)]/35 bg-[var(--info-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--info-fg)]"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              Unlock
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[var(--warning-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning-fg)]">
                              <Unlock className="h-2.5 w-2.5" />
                            </span>
                          )
                        ) : null}
                      </div>
                    </td>
                    <td data-label="Priority">
                      <PriorityBadge priority={task.data.priority} />
                    </td>
                    <td
                      data-label="Milestone"
                      className="text-xs text-[var(--text-secondary)]"
                    >
                      {task.data.milestone ?? '—'}
                    </td>
                    <td data-label="Tags">
                      <div className="flex flex-wrap gap-1">
                        {task.data.tags && task.data.tags.length > 0
                          ? task.data.tags.map((t) => (
                              <span
                                key={t}
                                className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
                              >
                                #{t}
                              </span>
                            ))
                          : '—'}
                      </div>
                    </td>
                    <td
                      data-label="Updated"
                      className="font-mono text-xs text-[var(--text-muted)]"
                    >
                      {task.data.updated}
                    </td>
                    <td data-label="Actions">
                      <div className="flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                        <select
                          aria-label={`Status for ${task.id}`}
                          disabled={isSoftLocked || isBusy}
                          value={task.data.status}
                          onChange={(e) => {
                            const next = e.target.value as TaskStatus;
                            if (next !== task.data.status) {
                              void onMoveStatus(task, next);
                            }
                          }}
                          className="whitespace-nowrap rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[11px] text-[var(--text-secondary)] disabled:opacity-60"
                        >
                          {ALL_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {formatTaskStatusLabel(s)}
                            </option>
                          ))}
                        </select>
                        <CopyHandoffButton
                          project={project}
                          task={task}
                          variant="compact"
                        />
                        {task.data.status === 'done' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onRequestArchive(task)}
                            className="inline-flex items-center gap-1 rounded bg-[var(--success-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--success-fg)]"
                          >
                            <Archive className="h-3 w-3" />
                            Archive
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
