import { useMemo, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import type { IndexedTask, Priority, TaskStatus } from '../types/hub';
import { formatTaskStatusLabel } from '../utils/format';
import {
  extractTaskFilterOptions,
  hasActiveTaskFilters,
  UNASSIGNED_MILESTONE,
  type TaskFilterState,
} from '../utils/taskFilters';

interface TaskFilterBarProps {
  tasks: IndexedTask[];
  filters: TaskFilterState;
  filteredCount: number;
  onChangeFilters: (next: TaskFilterState) => void;
  onClearFilters: () => void;
  statusFilter?: 'all' | TaskStatus;
  onChangeStatusFilter?: (next: 'all' | TaskStatus) => void;
  trailingSlot?: ReactNode;
}

const ALL_STATUSES: TaskStatus[] = [
  'not_started',
  'in_progress',
  'blocked',
  'done',
];

export function TaskFilterBar({
  tasks,
  filters,
  filteredCount,
  onChangeFilters,
  onClearFilters,
  statusFilter,
  onChangeStatusFilter,
  trailingSlot,
}: TaskFilterBarProps) {
  const { milestones, hasUnassigned, tags } = useMemo(
    () => extractTaskFilterOptions(tasks),
    [tasks],
  );

  const milestoneOptions = useMemo(() => {
    if (
      filters.milestone === 'all' ||
      filters.milestone === UNASSIGNED_MILESTONE ||
      milestones.includes(filters.milestone)
    ) {
      return milestones;
    }
    return [...milestones, filters.milestone];
  }, [milestones, filters.milestone]);

  const tagOptions = useMemo(() => {
    if (filters.tag === 'all' || tags.includes(filters.tag)) {
      return tags;
    }
    return [...tags, filters.tag];
  }, [tags, filters.tag]);

  const showUnassignedOption =
    hasUnassigned || filters.milestone === UNASSIGNED_MILESTONE;
  const active = hasActiveTaskFilters(filters, statusFilter ?? 'all');

  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
      <div className="relative min-w-[200px] flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="search"
          value={filters.search}
          onChange={(e) =>
            onChangeFilters({ ...filters, search: e.target.value })
          }
          placeholder="Search ID, title, milestone, tag…"
          aria-label="Filter tasks"
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
      </div>

      {statusFilter !== undefined && onChangeStatusFilter ? (
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) =>
            onChangeStatusFilter(e.target.value as 'all' | TaskStatus)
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
      ) : null}

      <select
        aria-label="Filter by priority"
        value={filters.priority}
        onChange={(e) =>
          onChangeFilters({
            ...filters,
            priority: e.target.value as 'all' | Priority,
          })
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
        value={filters.milestone}
        onChange={(e) =>
          onChangeFilters({ ...filters, milestone: e.target.value })
        }
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
      >
        <option value="all">All milestones</option>
        {milestoneOptions.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
        {showUnassignedOption ? (
          <option value={UNASSIGNED_MILESTONE}>Unassigned</option>
        ) : null}
      </select>

      <select
        aria-label="Filter by tag"
        value={filters.tag}
        onChange={(e) => onChangeFilters({ ...filters, tag: e.target.value })}
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
      >
        <option value="all">All tags</option>
        {tagOptions.map((t) => (
          <option key={t} value={t}>
            #{t}
          </option>
        ))}
      </select>

      {active ? (
        <>
          <button
            type="button"
            onClick={onClearFilters}
            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            Clear
          </button>
          <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            Showing {filteredCount} of {tasks.length}
          </span>
        </>
      ) : null}

      {trailingSlot ? (
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {trailingSlot}
        </div>
      ) : null}
    </div>
  );
}
