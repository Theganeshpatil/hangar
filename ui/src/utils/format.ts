export function formatRelativeTimestamp(
  unixSecondsOrIso: number | string | null | undefined,
): string {
  if (unixSecondsOrIso === null || unixSecondsOrIso === undefined) {
    return '—';
  }
  const ms =
    typeof unixSecondsOrIso === 'number'
      ? unixSecondsOrIso * 1000
      : Date.parse(unixSecondsOrIso);
  if (!Number.isFinite(ms)) {
    return '—';
  }
  const diffSec = Math.round((Date.now() - ms) / 1000);
  if (diffSec < 45) {
    return 'just now';
  }
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) {
    return `${diffHr}h ago`;
  }
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) {
    return `${diffDay}d ago`;
  }
  return new Date(ms).toLocaleDateString();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatStorageModeLabel(
  mode: 'in-repo' | 'shadow' | 'shadow-symlink',
): string {
  return mode;
}

export function formatTaskStatusLabel(
  status: 'not_started' | 'in_progress' | 'blocked' | 'done',
): string {
  switch (status) {
    case 'not_started':
      return 'Not Started';
    case 'in_progress':
      return 'In Progress';
    case 'blocked':
      return 'Blocked';
    case 'done':
      return 'Done';
  }
}

export function parseTaskNumericId(id: string): number {
  const match = /^T-(\d+)$/.exec(id);
  return match?.[1] ? Number.parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}
