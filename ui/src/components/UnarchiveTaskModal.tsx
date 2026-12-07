import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import type { IndexedTask, TaskStatus } from '../types/hub';
import { ModalDialog } from './ModalDialog';

export type UnarchiveTargetStatus = Exclude<TaskStatus, 'done'>;

interface UnarchiveTaskModalProps {
  task: IndexedTask | null;
  onClose: () => void;
  onUnarchive: (
    task: IndexedTask,
    status: UnarchiveTargetStatus,
  ) => Promise<void>;
}

const STATUS_CHOICES: Array<{
  value: UnarchiveTargetStatus;
  label: string;
  description: string;
}> = [
  {
    value: 'not_started',
    label: 'Not Started',
    description: 'Return to backlog (editable in Hub UI)',
  },
  {
    value: 'in_progress',
    label: 'In Progress',
    description: 'Resume active work (soft-locked in Hub UI)',
  },
  {
    value: 'blocked',
    label: 'Blocked',
    description: 'Waiting on dependency (editable in Hub UI)',
  },
];

export function UnarchiveTaskModal({
  task,
  onClose,
  onUnarchive,
}: UnarchiveTaskModalProps) {
  const [status, setStatus] = useState<UnarchiveTargetStatus>('not_started');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatus('not_started');
    setError(null);
  }, [task?.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!task) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onUnarchive(task, status);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to un-archive task.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={task !== null}
      onClose={onClose}
      title={task ? `Un-archive ${task.id}` : 'Un-archive Task'}
      subtitle={
        task
          ? `Moves ${task.fileName} from tasks/archive/ back to tasks/, removes completed, and rewrites ../../assets/ → ../assets/`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {task ? (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {task.data.title}
            </p>
            {task.data.completed ? (
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Archived on {task.data.completed}
                {task.data.commit ? ` · commit ${task.data.commit}` : ''}
              </p>
            ) : null}
          </div>
        ) : null}

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-[var(--text-secondary)]">
            Restored Status
          </legend>
          <div className="space-y-2">
            {STATUS_CHOICES.map((choice) => {
              const checked = status === choice.value;
              return (
                <label
                  key={choice.value}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                    checked
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="unarchive-status"
                    value={choice.value}
                    checked={checked}
                    autoFocus={choice.value === 'not_started'}
                    onChange={() => setStatus(choice.value)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-[var(--text-primary)]">
                      {choice.label}
                    </span>
                    <span className="block text-[11px] text-[var(--text-muted)]">
                      {choice.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error ? (
          <p
            role="alert"
            className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs font-medium text-[var(--danger-fg)]"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {submitting ? 'Un-archiving…' : 'Restore to Active Tasks'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
