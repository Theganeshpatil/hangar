import type { DragEvent } from 'react';
import { Archive, Link2, Lock, Unlock } from 'lucide-react';
import type {
  HandoffProjectContext,
  IndexedTask,
  TaskRefSummary,
  TaskStatus,
} from '../types/hub';
import { formatTaskStatusLabel } from '../utils/format';
import { PriorityBadge } from './Badges';
import { CopyHandoffButton } from './CopyHandoffButton';

interface TaskCardProps {
  project: HandoffProjectContext;
  task: IndexedTask;
  isUnlocked: boolean;
  isBusy: boolean;
  onUnlock: (taskId: string) => void;
  onOpenDetail: (task: IndexedTask) => void;
  onOpenTaskById?: (taskId: string) => void;
  resolveTaskRef?: (taskId: string) => TaskRefSummary | null;
  onMoveStatus: (task: IndexedTask, status: TaskStatus) => Promise<void>;
  onRequestArchive: (task: IndexedTask) => void;
  onDragStartTask: (e: DragEvent<HTMLElement>, task: IndexedTask) => void;
}

const ALL_STATUSES: TaskStatus[] = [
  'not_started',
  'in_progress',
  'blocked',
  'done',
];

export function TaskCard({
  project,
  task,
  isUnlocked,
  isBusy,
  onUnlock,
  onOpenDetail,
  onOpenTaskById,
  resolveTaskRef,
  onMoveStatus,
  onRequestArchive,
  onDragStartTask,
}: TaskCardProps) {
  const isSoftLocked = task.data.status === 'in_progress' && !isUnlocked;
  const canDrag = !isSoftLocked && !isBusy;

  return (
    <article
      draggable={canDrag}
      onDragStart={(e) => {
        if (!canDrag) {
          e.preventDefault();
          return;
        }
        onDragStartTask(e, task);
      }}
      data-task-id={task.id}
      data-locked={isSoftLocked ? 'true' : 'false'}
      className={`group rounded-lg border bg-[var(--bg-surface)] p-3 transition-colors ${
        isSoftLocked
          ? 'border-[var(--info-fg)]/40'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
      } ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''} ${isBusy ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] font-semibold text-[var(--text-muted)]">
            {task.id}
          </span>
          <PriorityBadge priority={task.data.priority} />
        </div>

        {task.data.status === 'in_progress' ? (
          isSoftLocked ? (
            <button
              type="button"
              onClick={() => onUnlock(task.id)}
              title="Agent-owned in_progress task is soft-locked. Click to unlock for manual move."
              className="inline-flex items-center gap-1 rounded border border-[var(--info-fg)]/35 bg-[var(--info-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--info-fg)] transition-colors hover:brightness-95"
            >
              <Lock className="h-2.5 w-2.5" />
              Unlock
            </button>
          ) : (
            <span
              title="Unlocked for manual edits in this session"
              className="inline-flex items-center gap-1 rounded border border-[var(--warning-fg)]/35 bg-[var(--warning-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning-fg)]"
            >
              <Unlock className="h-2.5 w-2.5" />
              Unlocked
            </span>
          )
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => onOpenDetail(task)}
        className="mt-2 block w-full text-left text-sm font-medium leading-snug text-[var(--text-primary)] hover:text-[var(--accent)]"
      >
        {task.data.title}
      </button>

      {task.data.milestone ||
      (task.data.tags && task.data.tags.length > 0) ||
      (task.data.depends_on && task.data.depends_on.length > 0) ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-1">
          {task.data.milestone ? (
            <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
              {task.data.milestone}
            </span>
          ) : null}
          {task.data.tags?.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
            >
              #{tag}
            </span>
          ))}
          {task.data.depends_on && task.data.depends_on.length > 0
            ? task.data.depends_on.map((depId) => {
                const refInfo = resolveTaskRef?.(depId) ?? null;
                const tooltip = refInfo
                  ? refInfo.archived
                    ? `Depends on ${refInfo.id}: ${refInfo.title} (archived)`
                    : `Depends on ${refInfo.id}: ${refInfo.title}`
                  : `Depends on ${depId}`;
                return onOpenTaskById ? (
                  <button
                    key={depId}
                    type="button"
                    draggable={false}
                    onDragStart={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTaskById(depId);
                    }}
                    title={tooltip}
                    aria-label={
                      refInfo?.archived
                        ? `Open archived dependency ${depId}`
                        : `Open dependency ${depId}`
                    }
                    className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)] hover:underline"
                  >
                    <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                    {depId}
                  </button>
                ) : (
                  <span
                    key={depId}
                    title={tooltip}
                    className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
                  >
                    <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                    {depId}
                  </span>
                );
              })
            : null}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
        <select
          aria-label={`Change status for ${task.id}`}
          disabled={isSoftLocked || isBusy}
          value={task.data.status}
          onChange={(e) => {
            const nextStatus = e.target.value as TaskStatus;
            if (nextStatus !== task.data.status) {
              void onMoveStatus(task, nextStatus);
            }
          }}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] outline-none focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {ALL_STATUSES.map((status) => (
            <option key={status} value={status}>
              {formatTaskStatusLabel(status)}
            </option>
          ))}
        </select>

        {task.data.status === 'done' ? (
          <div className="flex items-center gap-1.5">
            <CopyHandoffButton project={project} task={task} variant="compact" />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRequestArchive(task)}
              className="inline-flex items-center gap-1 rounded bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success-fg)] transition-colors hover:brightness-95 disabled:opacity-60"
            >
              <Archive className="h-3 w-3" />
              Archive
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {task.data.updated}
            </span>
            <CopyHandoffButton project={project} task={task} variant="compact" />
          </div>
        )}
      </div>
    </article>
  );
}
