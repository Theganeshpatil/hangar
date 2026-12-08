import { GitBranch, Lock } from 'lucide-react';
import type {
  AdrStatus,
  GitStatus,
  Priority,
  ProjectStatus,
  StorageMode,
  TaskStatus,
} from '../types/hub';
import { formatTaskStatusLabel } from '../utils/format';

export function StorageModeBadge({ mode }: { mode: StorageMode }) {
  const styles: Record<StorageMode, string> = {
    'in-repo':
      'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
    'shadow-symlink':
      'border-transparent bg-[var(--accent-soft)] text-[var(--accent)]',
    shadow:
      'border-transparent bg-[var(--info-bg)] text-[var(--info-fg)]',
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${styles[mode]}`}
    >
      {mode}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const styles: Record<Priority, string> = {
    high: 'bg-[var(--danger-bg)] text-[var(--danger-fg)]',
    medium: 'bg-[var(--warning-bg)] text-[var(--warning-fg)]',
    low: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${styles[priority]}`}
    >
      {priority}
    </span>
  );
}

export function ProjectStatusBadge({
  status,
}: {
  status: ProjectStatus | null;
}) {
  if (!status) {
    return (
      <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
        untracked
      </span>
    );
  }

  const styles: Record<ProjectStatus, string> = {
    active: 'bg-[var(--success-bg)] text-[var(--success-fg)]',
    planning: 'bg-[var(--info-bg)] text-[var(--info-fg)]',
    backlog: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
    paused: 'bg-[var(--warning-bg)] text-[var(--warning-fg)]',
    complete: 'bg-[var(--accent-soft)] text-[var(--accent)]',
    archived: 'bg-[var(--bg-subtle)] text-[var(--text-muted)]',
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const styles: Record<TaskStatus, string> = {
    not_started: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
    in_progress: 'bg-[var(--info-bg)] text-[var(--info-fg)]',
    blocked: 'bg-[var(--danger-bg)] text-[var(--danger-fg)]',
    done: 'bg-[var(--success-bg)] text-[var(--success-fg)]',
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ${styles[status]}`}
    >
      {status === 'in_progress' ? <Lock className="h-3 w-3" /> : null}
      {formatTaskStatusLabel(status)}
    </span>
  );
}

export function AdrStatusBadge({ status }: { status: AdrStatus }) {
  const styles: Record<AdrStatus, string> = {
    proposed: 'bg-[var(--info-bg)] text-[var(--info-fg)]',
    accepted: 'bg-[var(--success-bg)] text-[var(--success-fg)]',
    superseded: 'bg-[var(--warning-bg)] text-[var(--warning-fg)]',
    deprecated: 'bg-[var(--bg-subtle)] text-[var(--text-muted)]',
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-medium capitalize ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function GitStatusBadges({ git }: { git: GitStatus | null }) {
  if (!git) {
    return (
      <span className="text-xs text-[var(--text-muted)]">Git pending…</span>
    );
  }
  if (!git.isGitRepo) {
    return (
      <span className="inline-flex items-center rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
        No Git repo
      </span>
    );
  }

  const dirtyTitle = git.dirty
    ? `${git.changedCount} changed (${git.stagedCount} staged, ${git.unstagedCount} unstaged, ${git.untrackedCount} untracked)`
    : 'Working tree clean';

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
        <GitBranch className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
        {git.branch ?? 'HEAD'}
      </span>
      <span
        title={dirtyTitle}
        className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ${
          git.dirty
            ? 'bg-[var(--warning-bg)] text-[var(--warning-fg)]'
            : 'bg-[var(--success-bg)] text-[var(--success-fg)]'
        }`}
      >
        {git.dirty ? `dirty (${git.changedCount})` : 'clean'}
      </span>
    </div>
  );
}
