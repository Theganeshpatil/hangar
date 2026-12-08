import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive as ArchiveIcon,
  ArrowLeft,
  BookText,
  CheckCircle2,
  History,
  Kanban,
  LayoutList,
  Plus,
  RefreshCw,
  Table as TableIcon,
} from 'lucide-react';
import { ApiError, hubApi } from '../api/client';
import type {
  HandoffProjectContext,
  IndexedTask,
  Priority,
  ProjectIndex,
  TaskRefSummary,
  TaskStatus,
  WorkspaceFocusTarget,
  WorkspaceTab,
} from '../types/hub';
import { ArchiveTab } from '../components/ArchiveTab';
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
import { ProgressTab } from '../components/ProgressTab';
import { ProjectOverviewTab } from '../components/ProjectOverviewTab';
import {
  LoadingAnnouncer,
  ProjectWorkspaceSkeleton,
} from '../components/Skeletons';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskTableView } from '../components/TaskTableView';
import { useToast } from '../components/ToastStack';
import {
  UnarchiveTaskModal,
  type UnarchiveTargetStatus,
} from '../components/UnarchiveTaskModal';
import { formatTaskStatusLabel } from '../utils/format';
import {
  hasOpenModalDialog,
  isShortcutTargetEditable,
} from '../utils/keyboard';
import {
  DEFAULT_TASK_FILTERS,
  type TaskFilterState,
} from '../utils/taskFilters';

interface ProjectWorkspaceProps {
  project: ProjectIndex | null;
  loading: boolean;
  error: string | null;
  activeTab: WorkspaceTab;
  docsRefreshKey: number;
  focusTarget?: WorkspaceFocusTarget | null;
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
  { id: 'archive', label: 'Archive', icon: ArchiveIcon },
  { id: 'progress', label: 'Progress Log', icon: History },
];

export function ProjectWorkspace({
  project,
  loading,
  error,
  activeTab,
  docsRefreshKey,
  focusTarget,
  onChangeTab,
  onBackToFleet,
  onReloadProject,
  onRefreshGit,
  onUpdateProjectLocal,
}: ProjectWorkspaceProps) {
  const toast = useToast();
  const [unlockedTaskIds, setUnlockedTaskIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [busyTaskIds, setBusyTaskIds] = useState<Set<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [newTaskModalOpen, setNewTaskModalOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<IndexedTask | null>(null);
  const [unarchiveTarget, setUnarchiveTarget] = useState<IndexedTask | null>(
    null,
  );
  const [unarchiveNotice, setUnarchiveNotice] = useState<{
    taskId: string;
    status: UnarchiveTargetStatus;
  } | null>(null);
  const [localArchiveFocus, setLocalArchiveFocus] = useState<{
    taskId: string;
    key: string;
    afterSearchToken: number;
  } | null>(null);
  const [localDocFocus, setLocalDocFocus] = useState<{
    docPath: string;
    key: string;
    afterSearchToken: number;
  } | null>(null);
  const localFocusSeqRef = useRef(0);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [refreshingGit, setRefreshingGit] = useState(false);
  const [taskFilters, setTaskFilters] = useState<TaskFilterState>(
    DEFAULT_TASK_FILTERS,
  );
  const [tableStatusFilter, setTableStatusFilter] = useState<
    'all' | TaskStatus
  >('all');

  const projectId = project?.entry.id ?? null;
  useEffect(() => {
    setTaskFilters(DEFAULT_TASK_FILTERS);
    setTableStatusFilter('all');
  }, [projectId]);

  const lastHandledTaskFocusTokenRef = useRef<number>(0);

  useEffect(() => {
    if (!project || !focusTarget) {
      return;
    }
    if (project.entry.id !== focusTarget.projectId) {
      return;
    }
    if (focusTarget.token === lastHandledTaskFocusTokenRef.current) {
      return;
    }
    lastHandledTaskFocusTokenRef.current = focusTarget.token;

    if (focusTarget.kind === 'task' && focusTarget.taskId) {
      setSelectedTaskId(focusTarget.taskId);
    }
  }, [project, focusTarget]);

  const hasProject = project !== null;
  useEffect(() => {
    if (!hasProject) {
      return;
    }

    const onWorkspaceKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey
      ) {
        return;
      }

      if (isShortcutTargetEditable(e) || hasOpenModalDialog()) {
        return;
      }

      if (e.key === 'c') {
        e.preventDefault();
        setNewTaskModalOpen(true);
        return;
      }

      if (e.key >= '1' && e.key <= '6') {
        const target = TABS[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          onChangeTab(target.id);
        }
      }
    };

    window.addEventListener('keydown', onWorkspaceKeyDown);
    return () => {
      window.removeEventListener('keydown', onWorkspaceKeyDown);
    };
  }, [hasProject, onChangeTab]);

  const searchMatchesProject = Boolean(
    project && focusTarget && project.entry.id === focusTarget.projectId,
  );
  const currentSearchToken = focusTarget?.token ?? 0;

  const activeArchiveFocus =
    localArchiveFocus &&
    localArchiveFocus.afterSearchToken === currentSearchToken
      ? { taskId: localArchiveFocus.taskId, key: localArchiveFocus.key }
      : searchMatchesProject &&
          focusTarget?.kind === 'archived_task' &&
          focusTarget.taskId
        ? {
            taskId: focusTarget.taskId,
            key: `search:${focusTarget.token}`,
          }
        : null;

  const activeDocFocus =
    localDocFocus && localDocFocus.afterSearchToken === currentSearchToken
      ? { docPath: localDocFocus.docPath, key: localDocFocus.key }
      : searchMatchesProject &&
          focusTarget?.kind === 'doc' &&
          focusTarget.docPath
        ? {
            docPath: focusTarget.docPath,
            key: `search:${focusTarget.token}`,
          }
        : null;

  const activeProgressFocus =
    searchMatchesProject &&
    focusTarget?.kind === 'progress' &&
    focusTarget.progressIndex !== undefined
      ? {
          progressIndex: focusTarget.progressIndex,
          key: `search:${focusTarget.token}`,
        }
      : null;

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
    patch: { status?: TaskStatus; priority?: Priority; milestone?: string | null },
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
                ...(patch.milestone !== undefined
                  ? { milestone: patch.milestone ?? undefined }
                  : {}),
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
      if (patch.status && patch.milestone !== undefined) {
        toast.success(
          `Moved ${task.id} to ${formatTaskStatusLabel(patch.status)} · ${patch.milestone ?? 'Unassigned'}`,
        );
      } else if (patch.status) {
        toast.success(
          `Moved ${task.id} to ${formatTaskStatusLabel(patch.status)}`,
        );
      } else if (patch.milestone !== undefined) {
        toast.success(
          `Moved ${task.id} to ${patch.milestone ?? 'Unassigned'}`,
        );
      } else if (patch.priority) {
        toast.success(`Updated ${task.id} priority to ${patch.priority}`);
      }
      void onReloadProject();
    } catch (err) {
      onUpdateProjectLocal(() => previousSnapshot);
      if (err instanceof ApiError && err.status === 409) {
        const message = `Conflict updating ${task.id}: the file changed on disk. Reloaded latest state.`;
        setBannerError(message);
        toast.error(`Conflict updating ${task.id}`, 'Reloaded latest state.');
        void onReloadProject();
      } else {
        const message =
          err instanceof Error ? err.message : `Failed to update ${task.id}.`;
        setBannerError(message);
        toast.error(`Failed to update ${task.id}`, message);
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
    const created = await hubApi.createTask(project.entry.id, input);
    const createdId = created?.task?.id;
    toast.success(createdId ? `Created ${createdId}` : 'Created task');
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
      toast.success(`Archived ${task.id}`);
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

  const handleUnarchiveTask = async (
    task: IndexedTask,
    status: UnarchiveTargetStatus,
  ) => {
    if (!project) {
      return;
    }
    setBannerError(null);
    setTaskBusy(task.id, true);
    try {
      await hubApi.unarchiveTask(project.entry.id, task.id, {
        expectedHash: task.contentHash,
        status,
      });
      if (selectedTaskId === task.id) {
        setSelectedTaskId(null);
      }
      setUnarchiveNotice({ taskId: task.id, status });
      toast.success(
        `Restored ${task.id}`,
        `Moved to ${formatTaskStatusLabel(status)}`,
      );
      await onReloadProject();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setBannerError(
          `Conflict un-archiving ${task.id}: file changed on disk. Reloading…`,
        );
        void onReloadProject();
      }
      throw err;
    } finally {
      setTaskBusy(task.id, false);
    }
  };

  const resolveTaskRef = (taskId: string): TaskRefSummary | null => {
    if (!project) {
      return null;
    }
    const active = project.tasks.find((t) => t.id === taskId);
    if (active) {
      return {
        id: active.id,
        title: active.data.title,
        status: active.data.status,
        archived: false,
      };
    }
    const archived = project.archivedTasks.find((t) => t.id === taskId);
    if (archived) {
      return {
        id: archived.id,
        title: archived.data.title,
        status: archived.data.status,
        archived: true,
      };
    }
    return null;
  };

  const handleOpenTaskById = (taskId: string) => {
    if (!project) {
      return;
    }
    if (project.tasks.some((t) => t.id === taskId)) {
      setSelectedTaskId(taskId);
      return;
    }
    if (project.archivedTasks.some((t) => t.id === taskId)) {
      setSelectedTaskId(null);
      localFocusSeqRef.current += 1;
      setLocalArchiveFocus({
        taskId,
        key: `local:${localFocusSeqRef.current}`,
        afterSearchToken: currentSearchToken,
      });
      onChangeTab('archive');
      return;
    }
    toast.info(`Task ${taskId} not found in active or archived tasks.`);
  };

  const handleNavigateRelativeLink = (rawHref: string): boolean => {
    if (!project) {
      return false;
    }
    const clean = rawHref
      .trim()
      .split('#')[0]!
      .split('?')[0]!
      .replace(/^\.\//, '')
      .replace(/^docs\//, '');

    if (!clean) {
      return false;
    }

    if (clean === 'project.md') {
      onChangeTab('overview');
      return true;
    }
    if (clean === 'progress.md') {
      onChangeTab('progress');
      return true;
    }
    if (clean === 'tasks' || clean === 'tasks/') {
      onChangeTab('board');
      return true;
    }
    if (clean === 'decisions' || clean === 'decisions/') {
      const firstAdr = project.decisions[0];
      if (firstAdr) {
        localFocusSeqRef.current += 1;
        setLocalDocFocus({
          docPath: firstAdr.relativePath,
          key: `local:${localFocusSeqRef.current}`,
          afterSearchToken: currentSearchToken,
        });
      }
      onChangeTab('docs');
      return true;
    }

    const activeTaskMatch = project.tasks.find(
      (t) => t.relativePath === clean || t.fileName === clean,
    );
    if (activeTaskMatch) {
      setSelectedTaskId(activeTaskMatch.id);
      return true;
    }

    const archivedTaskMatch = project.archivedTasks.find(
      (t) => t.relativePath === clean || t.fileName === clean,
    );
    if (archivedTaskMatch) {
      handleOpenTaskById(archivedTaskMatch.id);
      return true;
    }

    const docMatch =
      project.generalDocs.find((d) => d.relativePath === clean)?.relativePath ??
      project.decisions.find(
        (d) => d.relativePath === clean || d.relativePath === `decisions/${clean}`,
      )?.relativePath;

    if (docMatch) {
      localFocusSeqRef.current += 1;
      setLocalDocFocus({
        docPath: docMatch,
        key: `local:${localFocusSeqRef.current}`,
        afterSearchToken: currentSearchToken,
      });
      onChangeTab('docs');
      return true;
    }

    return false;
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
      <>
        <LoadingAnnouncer loading message="Loading project workspace…" />
        <ProjectWorkspaceSkeleton activeTab={activeTab} />
      </>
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
  const handoffProject: HandoffProjectContext = {
    mode: project.entry.mode,
    repoPath: project.entry.repoPath,
    docsPath: project.entry.docsPath,
    canonicalDocsPath: project.canonicalDocsPath,
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Workspace Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToFleet}
            aria-label="Back to Fleet Dashboard"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Projects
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
          title="New Task (c)"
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
        className="hangar-tabs-scroller mt-5"
      >
        {TABS.map((tab, idx) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={`${tab.label} (${idx + 1})`}
              onClick={() => onChangeTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              {tab.id === 'board' || tab.id === 'table' ? (
                <span
                  aria-hidden="true"
                  className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] tabular-nums"
                >
                  {project.tasks.length}
                </span>
              ) : tab.id === 'docs' ? (
                <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                  {project.generalDocs.length + project.decisions.length}
                </span>
              ) : tab.id === 'archive' ? (
                <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                  {project.archivedTasks.length}
                </span>
              ) : tab.id === 'progress' ? (
                <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                  {project.progress.entries.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {unarchiveNotice ? (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--success-fg)]/30 bg-[var(--success-bg)] px-4 py-2.5 text-xs font-medium text-[var(--success-fg)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Restored <code>{unarchiveNotice.taskId}</code> to active tasks (
            {formatTaskStatusLabel(unarchiveNotice.status)}).
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const targetId = unarchiveNotice.taskId;
                setUnarchiveNotice(null);
                onChangeTab('board');
                setSelectedTaskId(targetId);
              }}
              className="rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:bg-[var(--bg-subtle)]"
            >
              Open Task
            </button>
            <button
              type="button"
              onClick={() => setUnarchiveNotice(null)}
              className="underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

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
            project={handoffProject}
            tasks={project.tasks}
            filters={taskFilters}
            onChangeFilters={setTaskFilters}
            onClearFilters={() => {
              setTaskFilters(DEFAULT_TASK_FILTERS);
              setTableStatusFilter('all');
            }}
            unlockedTaskIds={unlockedTaskIds}
            busyTaskIds={busyTaskIds}
            onUnlockTask={handleUnlockTask}
            onOpenDetail={(task) => setSelectedTaskId(task.id)}
            onOpenTaskById={handleOpenTaskById}
            resolveTaskRef={resolveTaskRef}
            onMoveStatus={(task, status) =>
              handlePatchTask(task, { status })
            }
            onMoveTask={(task, patch) => handlePatchTask(task, patch)}
            onRequestArchive={(task) => setArchiveTarget(task)}
          />
        ) : activeTab === 'table' ? (
          <TaskTableView
            project={handoffProject}
            tasks={project.tasks}
            filters={taskFilters}
            statusFilter={tableStatusFilter}
            onChangeFilters={setTaskFilters}
            onChangeStatusFilter={setTableStatusFilter}
            onClearFilters={() => {
              setTaskFilters(DEFAULT_TASK_FILTERS);
              setTableStatusFilter('all');
            }}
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
          <ProjectOverviewTab
            project={project}
            onReloadProject={onReloadProject}
            onNavigateRelative={handleNavigateRelativeLink}
          />
        ) : activeTab === 'docs' ? (
          <DocsTab
            projectId={project.entry.id}
            docs={project.generalDocs}
            decisions={project.decisions}
            refreshKey={docsRefreshKey}
            focusedDocPath={activeDocFocus?.docPath}
            focusKey={activeDocFocus?.key}
            onDocSaved={onReloadProject}
            onNavigateRelative={handleNavigateRelativeLink}
          />
        ) : activeTab === 'archive' ? (
          <ArchiveTab
            projectId={project.entry.id}
            archivedTasks={project.archivedTasks}
            focusedTaskId={activeArchiveFocus?.taskId}
            focusKey={activeArchiveFocus?.key}
            onRequestUnarchive={(task) => setUnarchiveTarget(task)}
            onNavigateRelative={handleNavigateRelativeLink}
            onOpenTaskById={handleOpenTaskById}
            resolveTaskRef={resolveTaskRef}
          />
        ) : (
          <ProgressTab
            projectId={project.entry.id}
            progress={project.progress}
            activeTasks={project.tasks}
            archivedTasks={project.archivedTasks}
            focusedProgressIndex={activeProgressFocus?.progressIndex}
            focusKey={activeProgressFocus?.key}
            onProgressAdded={onReloadProject}
            onOpenTaskById={handleOpenTaskById}
          />
        )}
      </div>

      <TaskDetailDrawer
        projectId={project.entry.id}
        handoffProject={handoffProject}
        task={selectedTask}
        isUnlocked={selectedTask ? unlockedTaskIds.has(selectedTask.id) : false}
        isBusy={selectedTask ? busyTaskIds.has(selectedTask.id) : false}
        onClose={() => setSelectedTaskId(null)}
        onUnlockTask={handleUnlockTask}
        onPatchTask={handlePatchTask}
        onRequestArchive={(task) => setArchiveTarget(task)}
        onRequestUnarchive={(task) => setUnarchiveTarget(task)}
        onReloadProject={onReloadProject}
        onOpenTaskById={handleOpenTaskById}
        resolveTaskRef={resolveTaskRef}
        onNavigateRelative={(href) => {
          const handled = handleNavigateRelativeLink(href);
          if (handled) {
            setSelectedTaskId(null);
          }
          return handled;
        }}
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

      <UnarchiveTaskModal
        task={unarchiveTarget}
        onClose={() => setUnarchiveTarget(null)}
        onUnarchive={handleUnarchiveTask}
      />
    </main>
  );
}
