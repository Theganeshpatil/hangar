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

type BadgeTone =
  | 'neutral'
  | 'muted'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

export function StorageModeBadge({ mode }: { mode: StorageMode }) {
  const tones: Record<StorageMode, BadgeTone> = {
    'in-repo': 'neutral',
    'shadow-symlink': 'accent',
    shadow: 'info',
  };

  return (
    <span data-tone={tones[mode]} className="hangar-badge font-mono">
      {mode}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const tones: Record<Priority, BadgeTone> = {
    high: 'danger',
    medium: 'warning',
    low: 'neutral',
  };

  return (
    <span data-tone={tones[priority]} className="hangar-badge capitalize">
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
      <span data-tone="muted" className="hangar-badge">
        untracked
      </span>
    );
  }

  const tones: Record<ProjectStatus, BadgeTone> = {
    active: 'success',
    planning: 'info',
    backlog: 'neutral',
    paused: 'warning',
    complete: 'accent',
    archived: 'muted',
  };

  return (
    <span data-tone={tones[status]} className="hangar-badge capitalize">
      {status}
    </span>
  );
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const tones: Record<TaskStatus, BadgeTone> = {
    not_started: 'neutral',
    in_progress: 'info',
    blocked: 'danger',
    done: 'success',
  };

  return (
    <span data-tone={tones[status]} className="hangar-badge">
      {status === 'in_progress' ? <Lock className="h-3 w-3" /> : null}
      {formatTaskStatusLabel(status)}
    </span>
  );
}

export function AdrStatusBadge({ status }: { status: AdrStatus }) {
  const tones: Record<AdrStatus, BadgeTone> = {
    proposed: 'info',
    accepted: 'success',
    superseded: 'warning',
    deprecated: 'muted',
  };

  return (
    <span
      data-tone={tones[status]}
      className="hangar-badge text-[10px] capitalize"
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
      <span data-tone="muted" className="hangar-badge">
        No Git repo
      </span>
    );
  }

  const dirtyTitle = git.dirty
    ? `${git.changedCount} changed (${git.stagedCount} staged, ${git.unstagedCount} unstaged, ${git.untrackedCount} untracked)`
    : 'Working tree clean';

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span
        data-tone="neutral"
        className="hangar-badge font-mono text-[var(--text-primary)]"
      >
        <GitBranch className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
        {git.branch ?? 'HEAD'}
      </span>
      <span
        title={dirtyTitle}
        data-tone={git.dirty ? 'warning' : 'success'}
        className="hangar-badge"
      >
        {git.dirty ? `dirty (${git.changedCount})` : 'clean'}
      </span>
    </div>
  );
}
