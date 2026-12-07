import { useState, type DragEvent } from 'react';
import type {
  HandoffProjectContext,
  IndexedTask,
  TaskStatus,
} from '../types/hub';
import { TaskCard } from './TaskCard';

interface KanbanBoardProps {
  project: HandoffProjectContext;
  tasks: IndexedTask[];
  unlockedTaskIds: ReadonlySet<string>;
  busyTaskIds: ReadonlySet<string>;
  onUnlockTask: (taskId: string) => void;
  onOpenDetail: (task: IndexedTask) => void;
  onMoveStatus: (task: IndexedTask, targetStatus: TaskStatus) => Promise<void>;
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

export function KanbanBoard({
  project,
  tasks,
  unlockedTaskIds,
  busyTaskIds,
  onUnlockTask,
  onOpenDetail,
  onMoveStatus,
  onRequestArchive,
}: KanbanBoardProps) {
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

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
  ) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDragOverColumn(null);
    setDraggingTaskId(null);

    if (!taskId) {
      return;
    }
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.data.status === targetStatus) {
      return;
    }
    if (task.data.status === 'in_progress' && !unlockedTaskIds.has(task.id)) {
      return;
    }
    void onMoveStatus(task, targetStatus);
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {COLUMNS.map((col) => {
        const columnTasks = tasks.filter((t) => t.data.status === col.status);
        const isDropTarget = dragOverColumn === col.status;

        return (
          <section
            key={col.status}
            aria-label={`${col.label} column`}
            data-column-status={col.status}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverColumn !== col.status) {
                setDragOverColumn(col.status);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDragOverColumn((current) =>
                  current === col.status ? null : current,
                );
              }
            }}
            onDrop={(e) => handleDropOnColumn(e, col.status)}
            className={`flex min-h-[280px] flex-col rounded-xl border p-3 transition-colors ${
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
}
