import { useMemo, useState, type DragEvent } from 'react';
import { ChevronDown, Columns3, Layers } from 'lucide-react';
import type {
  HandoffProjectContext,
  IndexedTask,
  TaskRefSummary,
  TaskStatus,
} from '../types/hub';
import {
  getBoardGroupByPreference,
  setBoardGroupByPreference,
  type BoardGroupBy,
} from '../utils/preferences';
import {
  filterTasks,
  groupTasksByMilestone,
  hasActiveTaskFilters,
  type TaskFilterState,
} from '../utils/taskFilters';
import { TaskCard } from './TaskCard';
import { TaskFilterBar } from './TaskFilterBar';

interface KanbanBoardProps {
  project: HandoffProjectContext;
  tasks: IndexedTask[];
  filters: TaskFilterState;
  onChangeFilters: (next: TaskFilterState) => void;
  onClearFilters: () => void;
  unlockedTaskIds: ReadonlySet<string>;
  busyTaskIds: ReadonlySet<string>;
  onUnlockTask: (taskId: string) => void;
  onOpenDetail: (task: IndexedTask) => void;
  onOpenTaskById?: (taskId: string) => void;
  resolveTaskRef?: (taskId: string) => TaskRefSummary | null;
  onMoveStatus: (task: IndexedTask, targetStatus: TaskStatus) => Promise<void>;
  onMoveTask: (
    task: IndexedTask,
    patch: { status?: TaskStatus; milestone?: string | null },
  ) => Promise<void>;
  onRequestArchive: (task: IndexedTask) => void;
}

const COLUMNS: Array<{
  status: TaskStatus;
  label: string;
  accentClass: string;
}> = [
  {
    status: 'not_started',
    label: 'Not Started',
    accentClass: 'bg-[var(--text-muted)]',
  },
  {
    status: 'in_progress',
    label: 'In Progress',
    accentClass: 'bg-[var(--info-fg)]',
  },
  {
    status: 'blocked',
    label: 'Blocked',
    accentClass: 'bg-[var(--danger-fg)]',
  },
  {
    status: 'done',
    label: 'Done',
    accentClass: 'bg-[var(--success-fg)]',
  },
];

interface DragOverTarget {
  status: TaskStatus;
  laneKey: string | null;
}

export function KanbanBoard({
  project,
  tasks,
  filters,
  onChangeFilters,
  onClearFilters,
  unlockedTaskIds,
  busyTaskIds,
  onUnlockTask,
  onOpenDetail,
  onOpenTaskById,
  resolveTaskRef,
  onMoveStatus,
  onMoveTask,
  onRequestArchive,
}: KanbanBoardProps) {
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<DragOverTarget | null>(
    null,
  );
  const [groupBy, setGroupBy] = useState<BoardGroupBy>(
    () => getBoardGroupByPreference() ?? 'none',
  );
  const [collapsedLanes, setCollapsedLanes] = useState<Set<string>>(
    () => new Set(),
  );

  const filteredTasks = useMemo(
    () => filterTasks(tasks, filters),
    [tasks, filters],
  );
  const swimlanes = useMemo(
    () => groupTasksByMilestone(filteredTasks),
    [filteredTasks],
  );
  const activeFilters = hasActiveTaskFilters(filters);

  const allExpanded =
    swimlanes.length > 0 &&
    swimlanes.every((lane) => !collapsedLanes.has(lane.key));

  const handleSelectGroupBy = (next: BoardGroupBy) => {
    setGroupBy(next);
    setBoardGroupByPreference(next);
  };

  const toggleLane = (laneKey: string) => {
    setCollapsedLanes((prev) => {
      const next = new Set(prev);
      if (next.has(laneKey)) {
        next.delete(laneKey);
      } else {
        next.add(laneKey);
      }
      return next;
    });
  };

  const handleToggleAllLanes = () => {
    if (allExpanded) {
      setCollapsedLanes(new Set(swimlanes.map((lane) => lane.key)));
    } else {
      setCollapsedLanes(new Set());
    }
  };

  const handleDragStart = (
    e: DragEvent<HTMLElement>,
    task: IndexedTask,
  ) => {
    setDraggingTaskId(task.id);
    e.dataTransfer.setData('text/plain', task.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnColumn = (
    e: DragEvent<HTMLElement>,
    targetStatus: TaskStatus,
    targetMilestone?: string | null,
  ) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDragOverTarget(null);
    setDraggingTaskId(null);

    if (!taskId) {
      return;
    }
    const task = tasks.find((t) => t.id === taskId);
    if (!task) {
      return;
    }
    if (task.data.status === 'in_progress' && !unlockedTaskIds.has(task.id)) {
      return;
    }

    const patch: { status?: TaskStatus; milestone?: string | null } = {};
    if (task.data.status !== targetStatus) {
      patch.status = targetStatus;
    }
    if (targetMilestone !== undefined) {
      const currentMilestone = task.data.milestone?.trim() || null;
      if (currentMilestone !== targetMilestone) {
        patch.milestone = targetMilestone;
      }
    }

    if (patch.status === undefined && patch.milestone === undefined) {
      return;
    }
    void onMoveTask(task, patch);
  };

  const renderColumns = (
    laneTasks: IndexedTask[],
    lane?: { key: string; label: string; milestone: string | null },
  ) => {
    const laneKey = lane?.key ?? null;
    const isGrouped = lane !== undefined;

    return (
      <div
        className={
          isGrouped
            ? 'grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-4'
            : 'grid gap-4 md:grid-cols-2 xl:grid-cols-4'
        }
      >
        {COLUMNS.map((col) => {
          const columnTasks = laneTasks.filter(
            (t) => t.data.status === col.status,
          );
          const isDropTarget =
            dragOverTarget?.status === col.status &&
            dragOverTarget?.laneKey === laneKey;

          return (
            <section
              key={col.status}
              aria-label={
                lane
                  ? `${lane.label} — ${col.label} column`
                  : `${col.label} column`
              }
              data-column-status={col.status}
              data-lane-milestone={lane ? (lane.milestone ?? '') : undefined}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (
                  dragOverTarget?.status !== col.status ||
                  dragOverTarget?.laneKey !== laneKey
                ) {
                  setDragOverTarget({ status: col.status, laneKey });
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverTarget((current) =>
                    current?.status === col.status &&
                    current?.laneKey === laneKey
                      ? null
                      : current,
                  );
                }
              }}
              onDrop={(e) =>
                handleDropOnColumn(
                  e,
                  col.status,
                  lane ? lane.milestone : undefined,
                )
              }
              className={`flex flex-col rounded-xl border p-3 transition-colors ${
                isGrouped ? 'min-h-[160px]' : 'min-h-[280px]'
              } ${
                isDropTarget
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-column)]'
              }`}
            >
              <header className="mb-3 flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${col.accentClass}`}
                    aria-hidden="true"
                  />
                  <h2 className="text-xs font-semibold tracking-wide text-[var(--text-primary)] uppercase">
                    {col.label}
                  </h2>
                </div>
                <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                  {columnTasks.length}
                </span>
              </header>

              <div className="flex flex-1 flex-col gap-2.5">
                {columnTasks.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                    {col.status === 'done'
                      ? 'Drag completed tasks here to quick-archive'
                      : 'No tasks'}
                  </div>
                ) : (
                  columnTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      project={project}
                      task={task}
                      isUnlocked={unlockedTaskIds.has(task.id)}
                      isBusy={busyTaskIds.has(task.id)}
                      onUnlock={onUnlockTask}
                      onOpenDetail={onOpenDetail}
                      onOpenTaskById={onOpenTaskById}
                      resolveTaskRef={resolveTaskRef}
                      onMoveStatus={onMoveStatus}
                      onRequestArchive={onRequestArchive}
                      onDragStartTask={handleDragStart}
                    />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>
    );
  };

  const boardTrailingControls = (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Group board by"
        className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
      >
        <button
          type="button"
          onClick={() => handleSelectGroupBy('none')}
          aria-pressed={groupBy === 'none'}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
            groupBy === 'none'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Columns3 aria-hidden="true" className="h-3.5 w-3.5" />
          None
        </button>
        <button
          type="button"
          onClick={() => handleSelectGroupBy('milestone')}
          aria-pressed={groupBy === 'milestone'}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
            groupBy === 'milestone'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Layers aria-hidden="true" className="h-3.5 w-3.5" />
          Milestone
        </button>
      </div>

      {groupBy === 'milestone' && swimlanes.length > 0 ? (
        <button
          type="button"
          aria-expanded={allExpanded}
          onClick={handleToggleAllLanes}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          {allExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      ) : null}
    </div>
  );

  return (
    <div className="space-y-4">
      <TaskFilterBar
        tasks={tasks}
        filters={filters}
        filteredCount={filteredTasks.length}
        onChangeFilters={onChangeFilters}
        onClearFilters={onClearFilters}
        trailingSlot={boardTrailingControls}
      />

      {activeFilters && filteredTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No tasks match the current filters.
          </p>
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            Clear filters
          </button>
        </div>
      ) : groupBy === 'milestone' && swimlanes.length > 0 ? (
        <div className="space-y-4">
          {swimlanes.map((lane) => {
            const isCollapsed = collapsedLanes.has(lane.key);
            return (
              <details
                key={lane.key}
                open={!isCollapsed}
                data-milestone-lane={lane.label}
                className="hangar-swimlane rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <summary
                  onClick={(e) => {
                    e.preventDefault();
                    toggleLane(lane.key);
                  }}
                  className="hangar-swimlane-summary flex cursor-pointer items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] select-none hover:bg-[var(--bg-subtle)]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ChevronDown
                      aria-hidden="true"
                      className="hangar-swimlane-chevron h-4 w-4 shrink-0 text-[var(--text-muted)]"
                    />
                    <span className="truncate">{lane.label}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success-fg)] tabular-nums">
                      {lane.doneCount}/{lane.totalCount} done
                    </span>
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                      {lane.totalCount} {lane.totalCount === 1 ? 'task' : 'tasks'}
                    </span>
                  </span>
                </summary>
                {renderColumns(lane.tasks, lane)}
              </details>
            );
          })}
        </div>
      ) : (
        renderColumns(filteredTasks)
      )}
    </div>
  );
}
