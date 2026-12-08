import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import type { Priority } from '../types/hub';
import { ModalDialog } from './ModalDialog';

interface NewTaskModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    priority: Priority;
    milestone?: string;
    tags?: string[];
  }) => Promise<void>;
}

export function NewTaskModal({ open, onClose, onCreate }: NewTaskModalProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [milestone, setMilestone] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Task title is required.');
      return;
    }

    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        title: trimmed,
        priority,
        milestone: milestone.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
      });
      setTitle('');
      setPriority('medium');
      setMilestone('');
      setTagsRaw('');
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to create task.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Create New Task"
      subtitle="Allocates the next T-NNN ID and writes a new Markdown task spec"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="new-task-title"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Title *
          </label>
          <input
            id="new-task-title"
            type="text"
            autoFocus
            data-autofocus=""
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Implement OAuth callback validation"
            className="mt-1.5 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="new-task-priority"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Priority
            </label>
            <select
              id="new-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="new-task-milestone"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Milestone (optional)
            </label>
            <input
              id="new-task-milestone"
              type="text"
              value={milestone}
              onChange={(e) => setMilestone(e.target.value)}
              placeholder="M2: Hub & Web UI"
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="new-task-tags"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Tags (comma-separated, optional)
          </label>
          <input
            id="new-task-tags"
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="ui, auth, backend"
            className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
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
            {submitting ? 'Creating…' : 'Create Task'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
