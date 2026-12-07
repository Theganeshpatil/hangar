import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookText,
  Kanban,
  LayoutList,
  Plus,
  RefreshCw,
  Table as TableIcon,
} from 'lucide-react';
import { ApiError, hubApi } from '../api/client';
import type {
  IndexedTask,
  Priority,
  ProjectIndex,
  TaskStatus,
  WorkspaceTab,
} from '../types/hub';
import { ArchiveTaskModal } from '../components/ArchiveTaskModal';
import {
  GitStatusBadges,
  PriorityBadge,
  ProjectStatusBadge,
  StorageModeBadge,
} from '../components/Badges';
import { DocsTab } from '../components/DocsTab';
import { KanbanBoard } from '../components/KanbanBoard';
import { NewTaskModal } from '../components/NewTaskModal';
import { ProjectOverviewTab } from '../components/ProjectOverviewTab';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskTableView } from '../components/TaskTableView';

interface ProjectWorkspaceProps {
  project: ProjectIndex | null;
  loading: boolean;
  error: string | null;
  activeTab: WorkspaceTab;
  docsRefreshKey: number;
  onChangeTab: (tab: WorkspaceTab) => void;
  onBackToFleet: () => void;
  onReloadProject: () => Promise<void>;
  onRefreshGit: () => Promise<void>;
  onUpdateProjectLocal: (updater: (prev: ProjectIndex) => ProjectIndex) => void;
}

const TABS: Array<{ id: WorkspaceTab; label: string; icon: typeof Kanban }> = [
  { id: 'board', label: 'Board', icon: Kanban },
  { id: 'table', label: 'Table', icon: TableIcon },
  { id: 'overview', label: 'Overview', icon: LayoutList },
  { id: 'docs', label: 'Docs', icon: BookText },
];

export function ProjectWorkspace({
  project,
  loading,
  error,
  activeTab,
  docsRefreshKey,
  onChangeTab,
  onBackToFleet,
  onReloadProject,
  onRefreshGit,
  onUpdateProjectLocal,
}: ProjectWorkspaceProps) {
  const [unlockedTaskIds, setUnlockedTaskIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [busyTaskIds, setBusyTaskIds] = useState<Set<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [newTaskModalOpen, setNewTaskModalOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<IndexedTask | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [refreshingGit, setRefreshingGit] = useState(false);

  const selectedTask =
    project && selectedTaskId
      ? project.tasks.find((t) => t.id === selectedTaskId) ??
        project.archivedTasks.find((t) => t.id === selectedTaskId) ??
        null
      : null;

  const setTaskBusy = (taskId: string, busy: boolean) => {
    setBusyTaskIds((prev) => {
      const next = new Set(prev);
      if (busy) {
        next.add(taskId);
      } else {
        next.delete(taskId);
      }
      return next;
    });
  };

  const handleUnlockTask = (taskId: string) => {
    setUnlockedTaskIds((prev) => {
      const next = new Set(prev);
      next.add(taskId);
      return next;
    });
  };

  const handlePatchTask = async (
    task: IndexedTask,
    patch: { status?: TaskStatus; priority?: Priority },
  ) => {
    if (!project) {
      return;
    }
    setBannerError(null);
    setTaskBusy(task.id, true);

    const previousSnapshot = project;
    onUpdateProjectLocal((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === task.id
          ? {
              ...t,
              data: {
                ...t.data,
                ...(patch.status ? { status: patch.status } : {}),
                ...(patch.priority ? { priority: patch.priority } : {}),
              },
            }
          : t,
      ),
    }));

    try {
      const res = await hubApi.patchTask(project.entry.id, task.id, {
        expectedHash: task.contentHash,
        ...patch,
      });

      // Clear session unlock if task left in_progress
      if (res.task.data.status !== 'in_progress') {
        setUnlockedTaskIds((prev) => {
          if (!prev.has(task.id)) {
            return prev;
          }
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
      }

      onUpdateProjectLocal((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                contentHash: res.task.contentHash,
                editState: res.task.editState,
                data: res.task.data,
              }
            : t,
        ),
      }));
      void onReloadProject();
    } catch (err) {
      onUpdateProjectLocal(() => previousSnapshot);
      if (err instanceof ApiError && err.status === 409) {
        setBannerError(
          `Conflict updating ${task.id}: the file changed on disk. Reloaded latest state.`,
        );
        void onReloadProject();
      } else {
        setBannerError(
          err instanceof Error ? err.message : `Failed to update ${task.id}.`,
        );
      }
    } finally {
      setTaskBusy(task.id, false);
    }
  };

  const handleCreateTask = async (input: {
    title: string;
    priority: Priority;
    milestone?: string;
    tags?: string[];
  }) => {
    if (!project) {
      return;
    }
    setBannerError(null);
    await hubApi.createTask(project.entry.id, input);
    await onReloadProject();
  };

  const handleArchiveTask = async (
    task: IndexedTask,
    options: { note?: string; commit?: string },
  ) => {
    if (!project) {
      return;
    }
    setBannerError(null);
    setTaskBusy(task.id, true);
    try {
      await hubApi.archiveTask(project.entry.id, task.id, {
        expectedHash: task.contentHash,
        note: options.note,
        commit: options.commit,
        archive: true,
      });
      if (selectedTaskId === task.id) {
        setSelectedTaskId(null);
      }
      await onReloadProject();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setBannerError(
          `Conflict archiving ${task.id}: file changed on disk. Reloading…`,
        );
        void onReloadProject();
      }
      throw err;
    } finally {
      setTaskBusy(task.id, false);
    }
  };

  const handleGitRefresh = async () => {
    setRefreshingGit(true);
    try {
      await onRefreshGit();
    } finally {
      setRefreshingGit(false);
    }
  };

  if (loading && !project) {
    return (
      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6">
        <p className="text-sm text-[var(--text-muted)]">
          Loading project workspace…
        </p>
      </main>
    );
  }

  if (error || !project) {
    return (
      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6">
        <button
          type="button"
          onClick={onBackToFleet}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Fleet Dashboard
        </button>
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[var(--danger-fg)]/30 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-fg)]"
        >
          {error ?? 'Project not found.'}
        </div>
      </main>
    );
  }

  const displayName = project.projectDoc?.data.name ?? project.entry.name;

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Workspace Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToFleet}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Fleet Dashboard
          </button>

          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              {displayName}
            </h1>
            <StorageModeBadge mode={project.entry.mode} />
            {project.projectDoc ? (
              <>
                <ProjectStatusBadge status={project.projectDoc.data.status} />
                <PriorityBadge priority={project.projectDoc.data.priority} />
              </>
            ) : null}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <GitStatusBadges git={project.git} />
            <button
              type="button"
              onClick={() => void handleGitRefresh()}
              aria-label="Refresh Git status"
              title="Refresh Git status"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <RefreshCw
                className={`h-3 w-3 ${refreshingGit ? 'animate-spin' : ''}`}
              />
              Refresh Git
            </button>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {project.metrics.completionPercent}% complete ·{' '}
              {project.metrics.activeCount} active ·{' '}
              {project.metrics.archivedCount} archived
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setNewTaskModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {/* Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Project workspace views"
        className="mt-5 flex flex-wrap items-center gap-1 border-b border-[var(--border-subtle)]"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeTab(tab.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              {tab.id === 'docs' ? (
                <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                  {project.generalDocs.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {bannerError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--danger-fg)]/30 bg-[var(--danger-bg)] px-4 py-2.5 text-xs font-medium text-[var(--danger-fg)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {bannerError}
          </span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="mt-5">
        {activeTab === 'board' ? (
          <KanbanBoard
            tasks={project.tasks}
            unlockedTaskIds={unlockedTaskIds}
            busyTaskIds={busyTaskIds}
            onUnlockTask={handleUnlockTask}
            onOpenDetail={(task) => setSelectedTaskId(task.id)}
            onMoveStatus={(task, status) =>
              handlePatchTask(task, { status })
            }
            onRequestArchive={(task) => setArchiveTarget(task)}
          />
        ) : activeTab === 'table' ? (
          <TaskTableView
            tasks={project.tasks}
            unlockedTaskIds={unlockedTaskIds}
            busyTaskIds={busyTaskIds}
            onUnlockTask={handleUnlockTask}
            onOpenDetail={(task) => setSelectedTaskId(task.id)}
            onMoveStatus={(task, status) =>
              handlePatchTask(task, { status })
            }
            onCreateTask={handleCreateTask}
            onRequestArchive={(task) => setArchiveTarget(task)}
          />
        ) : activeTab === 'overview' ? (
          <ProjectOverviewTab project={project} />
        ) : (
          <DocsTab
            projectId={project.entry.id}
            docs={project.generalDocs}
            refreshKey={docsRefreshKey}
          />
        )}
      </div>

      <TaskDetailDrawer
        projectId={project.entry.id}
        task={selectedTask}
        isUnlocked={selectedTask ? unlockedTaskIds.has(selectedTask.id) : false}
        isBusy={selectedTask ? busyTaskIds.has(selectedTask.id) : false}
        onClose={() => setSelectedTaskId(null)}
        onUnlockTask={handleUnlockTask}
        onPatchTask={handlePatchTask}
        onRequestArchive={(task) => setArchiveTarget(task)}
      />

      <NewTaskModal
        open={newTaskModalOpen}
        onClose={() => setNewTaskModalOpen(false)}
        onCreate={handleCreateTask}
      />

      <ArchiveTaskModal
        task={archiveTarget}
        onClose={() => setArchiveTarget(null)}
        onArchive={handleArchiveTask}
      />
    </main>
  );
}
