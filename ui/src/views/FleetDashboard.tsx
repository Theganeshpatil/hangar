import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FolderOpen,
  LayoutGrid,
  Plus,
  RefreshCw,
  Search,
  Table as TableIcon,
} from 'lucide-react';
import type { ProjectSummary, StorageMode } from '../types/hub';
import { formatRelativeTimestamp } from '../utils/format';
import {
  getFleetLayoutPreference,
  setFleetLayoutPreference,
  type FleetLayout,
} from '../utils/preferences';
import {
  GitStatusBadges,
  PriorityBadge,
  ProjectStatusBadge,
  StorageModeBadge,
} from '../components/Badges';
import { ImportInitModal } from '../components/ImportInitModal';
import {
  FleetCardsSkeleton,
  FleetKpiSkeleton,
  FleetTableSkeleton,
  LoadingAnnouncer,
} from '../components/Skeletons';

interface FleetDashboardProps {
  projects: ProjectSummary[];
  loading: boolean;
  error: string | null;
  onOpenProject: (projectId: string) => void;
  onRefreshGit: (projectId: string) => Promise<void>;
  onProjectRegistered: (project: ProjectSummary) => void;
}

export function FleetDashboard({
  projects,
  loading,
  error,
  onOpenProject,
  onRefreshGit,
  onProjectRegistered,
}: FleetDashboardProps) {
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | StorageMode>('all');
  const [layout, setLayout] = useState<FleetLayout>(
    () => getFleetLayoutPreference() ?? 'cards',
  );
  const [importOpen, setImportOpen] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const handleSelectLayout = (next: FleetLayout) => {
    setLayout(next);
    setFleetLayoutPreference(next);
  };

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (modeFilter !== 'all' && p.mode !== modeFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        p.name.toLowerCase().includes(query) ||
        p.id.toLowerCase().includes(query) ||
        p.repoPath.toLowerCase().includes(query) ||
        p.stack.some((s) => s.toLowerCase().includes(query))
      );
    });
  }, [projects, search, modeFilter]);

  const fleetStats = useMemo(() => {
    let activeTasks = 0;
    let inProgress = 0;
    let totalTasks = 0;
    let completedTasks = 0;
    for (const p of projects) {
      activeTasks += p.metrics.activeCount;
      inProgress += p.metrics.inProgressCount;
      totalTasks += p.metrics.totalTasks;
      completedTasks += p.metrics.completedCount;
    }
    const completionPercent =
      totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
    return {
      projectCount: projects.length,
      activeTasks,
      inProgress,
      completionPercent,
    };
  }, [projects]);

  const handleGitRefresh = async (projectId: string) => {
    setRefreshingId(projectId);
    try {
      await onRefreshGit(projectId);
    } finally {
      setRefreshingId((current) => (current === projectId ? null : current));
    }
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Fleet Dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Monitor all registered repositories, task completion, and live Git
            status with zero LLM tokens.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Plus className="h-4 w-4" />
          Import / Init Project
        </button>
      </div>

      {/* Fleet KPI Summary */}
      <LoadingAnnouncer
        loading={loading && projects.length === 0}
        message="Loading registered projects…"
      />
      {loading && projects.length === 0 ? (
        <FleetKpiSkeleton />
      ) : (
        <section
          aria-label="Fleet summary"
          className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Registered Projects
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {fleetStats.projectCount}
            </p>
          </div>
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Active Tasks
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {fleetStats.activeTasks}
            </p>
          </div>
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              In Progress
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--info-fg)]">
              {fleetStats.inProgress}
            </p>
          </div>
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Fleet Completion
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--success-fg)]">
              {fleetStats.completionPercent}%
            </p>
          </div>
        </section>
      )}

      {/* Toolbar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter projects, paths, stack…"
              aria-label="Filter projects"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pr-3 pl-9 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <select
            aria-label="Filter by storage mode"
            value={modeFilter}
            onChange={(e) =>
              setModeFilter(e.target.value as 'all' | StorageMode)
            }
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All modes</option>
            <option value="in-repo">in-repo</option>
            <option value="shadow-symlink">shadow-symlink</option>
            <option value="shadow">shadow</option>
          </select>

          {search.trim() !== '' || modeFilter !== 'all' ? (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setModeFilter('all');
              }}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              Clear
            </button>
          ) : null}
        </div>

        <div
          role="group"
          aria-label="Fleet layout"
          className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
        >
          <button
            type="button"
            onClick={() => handleSelectLayout('cards')}
            aria-pressed={layout === 'cards'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              layout === 'cards'
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Cards
          </button>
          <button
            type="button"
            onClick={() => handleSelectLayout('table')}
            aria-pressed={layout === 'table'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              layout === 'table'
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <TableIcon className="h-3.5 w-3.5" />
            Table
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[var(--danger-fg)]/30 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger-fg)]"
        >
          {error}
        </div>
      ) : null}

      {loading && projects.length === 0 ? (
        layout === 'table' ? (
          <FleetTableSkeleton />
        ) : (
          <FleetCardsSkeleton />
        )
      ) : filtered.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
            {projects.length === 0
              ? 'No projects registered yet'
              : 'No matching projects'}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {projects.length === 0
              ? 'Import an existing Hangar directory or initialize a new repository to get started.'
              : 'Try adjusting your search query or storage mode filter.'}
          </p>
          {projects.length === 0 ? (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Import / Init Project
            </button>
          ) : null}
        </div>
      ) : layout === 'cards' ? (
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => (
            <article
              key={project.id}
              className="flex min-w-0 flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
            >
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="block max-w-full truncate text-left text-base font-semibold text-[var(--text-primary)] hover:text-[var(--accent)]"
                    >
                      {project.name}
                    </button>
                    <p
                      title={project.repoPath}
                      className="truncate font-mono text-[11px] text-[var(--text-muted)]"
                    >
                      {project.repoPath}
                    </p>
                  </div>
                  <StorageModeBadge mode={project.mode} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <ProjectStatusBadge status={project.projectStatus} />
                  {project.projectPriority ? (
                    <PriorityBadge priority={project.projectPriority} />
                  ) : null}
                  {project.parseErrorCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger-fg)]">
                      <AlertTriangle className="h-3 w-3" />
                      {project.parseErrorCount} parse issue(s)
                    </span>
                  ) : null}
                </div>

                {/* Progress bar */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">
                      Completion
                    </span>
                    <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                      {project.metrics.completionPercent}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all"
                      style={{
                        width: `${project.metrics.completionPercent}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                    <span>
                      {project.metrics.activeCount} active (
                      {project.metrics.inProgressCount} in progress)
                    </span>
                    <span>{project.metrics.archivedCount} archived</span>
                  </div>
                </div>

                {/* Git metadata */}
                <div className="mt-4 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <GitStatusBadges git={project.git} />
                    <button
                      type="button"
                      onClick={() => void handleGitRefresh(project.id)}
                      aria-label={`Refresh Git status for ${project.name}`}
                      title="Refresh Git status"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${refreshingId === project.id ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                  {project.git?.isGitRepo && project.git.lastCommitSubject ? (
                    <div
                      title={`${project.git.lastCommitSubject} · ${formatRelativeTimestamp(project.git.lastCommitTimestamp)}`}
                      className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-[var(--text-secondary)]"
                    >
                      <span className="min-w-0 truncate font-medium text-[var(--text-primary)]">
                        {project.git.lastCommitSubject}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[var(--text-muted)]">
                        ·{' '}
                        {formatRelativeTimestamp(
                          project.git.lastCommitTimestamp,
                        )}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex min-w-0 flex-wrap gap-1">
                  {project.stack.slice(0, 3).map((tech) => (
                    <span
                      key={tech}
                      className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                >
                  Open Board
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Registered projects table"
          className="table-wrapper mt-5"
        >
          <table className="hangar-table responsive-stack">
            <thead>
              <tr>
                <th>Project</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Mode</th>
                <th>Completion</th>
                <th>Tasks</th>
                <th>Git</th>
                <th>Last Commit</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((project) => (
                <tr key={project.id}>
                  <th scope="row" className="font-semibold">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="text-left text-[var(--text-primary)] hover:text-[var(--accent)]"
                    >
                      {project.name}
                    </button>
                    <div className="font-mono text-[11px] font-normal text-[var(--text-muted)]">
                      {project.id}
                    </div>
                  </th>
                  <td data-label="Status">
                    <ProjectStatusBadge status={project.projectStatus} />
                  </td>
                  <td data-label="Priority">
                    {project.projectPriority ? (
                      <PriorityBadge priority={project.projectPriority} />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Mode">
                    <StorageModeBadge mode={project.mode} />
                  </td>
                  <td data-label="Completion" className="tabular-nums">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{
                            width: `${project.metrics.completionPercent}%`,
                          }}
                        />
                      </div>
                      <span className="text-xs font-medium">
                        {project.metrics.completionPercent}%
                      </span>
                    </div>
                  </td>
                  <td
                    data-label="Tasks"
                    className="text-xs text-[var(--text-secondary)] tabular-nums"
                  >
                    {project.metrics.activeCount} active /{' '}
                    {project.metrics.archivedCount} archived
                  </td>
                  <td data-label="Git">
                    <GitStatusBadges git={project.git} />
                  </td>
                  <td
                    data-label="Last Commit"
                    className="text-xs text-[var(--text-secondary)]"
                  >
                    {project.git?.lastCommitSubject ? (
                      <div
                        title={`${project.git.lastCommitSubject} (${formatRelativeTimestamp(project.git.lastCommitTimestamp)})`}
                        className="flex min-w-0 max-w-[260px] items-center gap-1.5"
                      >
                        <span className="min-w-0 truncate">
                          {project.git.lastCommitSubject}
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-[var(--text-muted)]">
                          ({formatRelativeTimestamp(project.git.lastCommitTimestamp)})
                        </span>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Actions">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleGitRefresh(project.id)}
                        aria-label={`Refresh Git status for ${project.name}`}
                        title="Refresh Git status"
                        className="rounded border border-[var(--border-subtle)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${refreshingId === project.id ? 'animate-spin' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
                      >
                        Open
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ImportInitModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSuccess={onProjectRegistered}
      />
    </main>
  );
}
