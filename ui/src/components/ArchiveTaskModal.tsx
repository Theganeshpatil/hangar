import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import type { IndexedTask } from '../types/hub';
import { ModalDialog } from './ModalDialog';

interface ArchiveTaskModalProps {
  task: IndexedTask | null;
  onClose: () => void;
  onArchive: (
    task: IndexedTask,
    options: { note?: string; commit?: string },
  ) => Promise<void>;
}

export function ArchiveTaskModal({
  task,
  onClose,
  onArchive,
}: ArchiveTaskModalProps) {
  const [note, setNote] = useState('');
  const [commit, setCommit] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!task) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onArchive(task, {
        note: note.trim() || undefined,
        commit: commit.trim() || undefined,
      });
      setNote('');
      setCommit('');
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to archive task.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={task !== null}
      onClose={onClose}
      title={task ? `Archive ${task.id}` : 'Archive Task'}
      subtitle={
        task
          ? `Moves ${task.fileName} to tasks/archive/, rewrites asset links, and logs to progress.md`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {task ? (
          <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]">
            {task.data.title}
          </p>
        ) : null}

        <div>
          <label
            htmlFor="archive-note"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Progress Log Note (optional)
          </label>
          <input
            id="archive-note"
            type="text"
            autoFocus
            data-autofocus=""
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={task?.data.title ?? 'Verified and archived'}
            className="mt-1.5 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div>
          <label
            htmlFor="archive-commit"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Git Commit SHA (optional)
          </label>
          <input
            id="archive-commit"
            type="text"
            value={commit}
            onChange={(e) => setCommit(e.target.value)}
            placeholder="abc1234"
            className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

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
            {submitting ? 'Archiving…' : 'Archive Task'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
