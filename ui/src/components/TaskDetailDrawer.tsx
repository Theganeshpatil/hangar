import { Archive, Lock, Unlock } from 'lucide-react';
import type { IndexedTask, Priority, TaskStatus } from '../types/hub';
import { formatTaskStatusLabel } from '../utils/format';
import { PriorityBadge, TaskStatusBadge } from './Badges';
import { MarkdownView } from './MarkdownView';
import { ModalDialog } from './ModalDialog';

interface TaskDetailDrawerProps {
  projectId: string;
  task: IndexedTask | null;
  isUnlocked: boolean;
  isBusy: boolean;
  onClose: () => void;
  onUnlockTask: (taskId: string) => void;
  onPatchTask: (
    task: IndexedTask,
    patch: { status?: TaskStatus; priority?: Priority },
  ) => Promise<void>;
  onRequestArchive: (task: IndexedTask) => void;
}

const STATUS_OPTIONS: TaskStatus[] = [
  'not_started',
  'in_progress',
  'blocked',
  'done',
];
const PRIORITY_OPTIONS: Priority[] = ['high', 'medium', 'low'];

export function TaskDetailDrawer({
  projectId,
  task,
  isUnlocked,
  isBusy,
  onClose,
  onUnlockTask,
  onPatchTask,
  onRequestArchive,
}: TaskDetailDrawerProps) {
  const isSoftLocked =
    task !== null && task.data.status === 'in_progress' && !isUnlocked;

  return (
    <ModalDialog
      open={task !== null}
      onClose={onClose}
      size="wide"
      title={task ? `${task.id} · ${task.data.title}` : 'Task Details'}
      subtitle={task ? task.relativePath : undefined}
    >
      {task ? (
        <div className="space-y-4">
          {isSoftLocked ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--info-fg)]/35 bg-[var(--info-bg)] px-3.5 py-2.5 text-xs text-[var(--info-fg)]">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  <strong>Soft-locked:</strong> This task is currently{' '}
                  <code>in_progress</code> (agent-owned). Unlock it to change
                  status or priority manually.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onUnlockTask(task.id)}
                className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:bg-[var(--bg-subtle)]"
              >
                <Unlock className="h-3.5 w-3.5" />
                Unlock
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <TaskStatusBadge status={task.data.status} />
              <PriorityBadge priority={task.data.priority} />
              {task.data.milestone ? (
                <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                  {task.data.milestone}
                </span>
              ) : null}
              {task.data.tags?.map((tag) => (
                <span
                  key={tag}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]"
                >
                  #{tag}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>Status</span>
                <select
                  aria-label="Task status"
                  disabled={isSoftLocked || isBusy || task.archived}
                  value={task.data.status}
                  onChange={(e) => {
                    const next = e.target.value as TaskStatus;
                    if (next !== task.data.status) {
                      void onPatchTask(task, { status: next });
                    }
                  }}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] disabled:opacity-60"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {formatTaskStatusLabel(s)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>Priority</span>
                <select
                  aria-label="Task priority"
                  disabled={isSoftLocked || isBusy || task.archived}
                  value={task.data.priority}
                  onChange={(e) => {
                    const next = e.target.value as Priority;
                    if (next !== task.data.priority) {
                      void onPatchTask(task, { priority: next });
                    }
                  }}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] disabled:opacity-60"
                >
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              {task.data.status === 'done' && !task.archived ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRequestArchive(task)}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--success-fg)]"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Quick Archive
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>
              Created {task.data.created} · Updated {task.data.updated}
              {task.data.depends_on?.length
                ? ` · Depends on ${task.data.depends_on.join(', ')}`
                : ''}
            </span>
            <span>Read-only preview (rich editor arrives in T-006)</span>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:p-5">
            {task.body.trim() ? (
              <MarkdownView projectId={projectId} content={task.body} />
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                This task has no Markdown body yet.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
