import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Archive, ArchiveRestore, Lock, Unlock } from 'lucide-react';
import { parseDocument, stringify } from 'yaml';
import { ApiError, hubApi } from '../api/client';
import type {
  HandoffProjectContext,
  IndexedTask,
  Priority,
  TaskStatus,
} from '../types/hub';
import { formatTaskStatusLabel } from '../utils/format';
import {
  formatLocalIsoDate,
  getTaskEditState,
  patchContractDocument,
  splitFrontmatter,
} from '../utils/frontmatter';
import { isSaveShortcut } from '../utils/keyboard';
import { PriorityBadge, TaskStatusBadge } from './Badges';
import { CopyHandoffButton } from './CopyHandoffButton';
import { MarkdownEditor } from './MarkdownEditor';
import { ModalDialog } from './ModalDialog';
import { useToast } from './ToastStack';

interface TaskDetailDrawerProps {
  projectId: string;
  handoffProject: HandoffProjectContext;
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
  onRequestUnarchive?: (task: IndexedTask) => void;
  onReloadProject: () => Promise<void>;
  onNavigateRelative?: (href: string) => boolean;
}

const STATUS_OPTIONS: TaskStatus[] = [
  'not_started',
  'in_progress',
  'blocked',
  'done',
];
const PRIORITY_OPTIONS: Priority[] = ['high', 'medium', 'low'];

function toTitleCase(val: string): string {
  return val ? val[0]!.toUpperCase() + val.slice(1) : val;
}

function synthesizeTaskRaw(task: IndexedTask): string {
  const fm = stringify(task.data, {
    lineWidth: 0,
    flowCollectionPadding: false,
  });
  return `---\n${fm}---\n${task.body}`;
}

export function TaskDetailDrawer({
  projectId,
  handoffProject,
  task,
  isUnlocked,
  isBusy,
  onClose,
  onUnlockTask,
  onPatchTask,
  onRequestArchive,
  onRequestUnarchive,
  onReloadProject,
  onNavigateRelative,
}: TaskDetailDrawerProps) {
  const toast = useToast();
  const [baselineRaw, setBaselineRaw] = useState('');
  const [baselineHash, setBaselineHash] = useState('');
  const [baselineBody, setBaselineBody] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<TaskStatus>('not_started');
  const [priorityDraft, setPriorityDraft] = useState<Priority>('medium');
  const [milestoneDraft, setMilestoneDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');
  const [rawYamlMode, setRawYamlMode] = useState(false);
  const [rawDraft, setRawDraft] = useState('');
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [externalUpdateNotice, setExternalUpdateNotice] = useState(false);

  const loadedTaskIdRef = useRef<string | null>(null);

  const applyLoadedTask = useCallback(
    (targetTask: IndexedTask, raw: string, contentHash: string) => {
      const split = splitFrontmatter(raw);
      const body = split ? split.body : targetTask.body;

      setBaselineRaw(raw);
      setBaselineHash(contentHash);
      setBaselineBody(body);
      setTitleDraft(targetTask.data.title);
      setStatusDraft(targetTask.data.status);
      setPriorityDraft(targetTask.data.priority);
      setMilestoneDraft(targetTask.data.milestone ?? '');
      setTagsDraft((targetTask.data.tags ?? []).join(', '));
      setBodyDraft(body);
      setRawDraft(raw);
      setSaveError(null);
      setConflictMessage(null);
      setExternalUpdateNotice(false);
    },
    [],
  );

  const loadFromDisk = useCallback(
    async (targetTask: IndexedTask) => {
      setLoadingDoc(true);
      try {
        const doc = await hubApi.getDoc(projectId, targetTask.relativePath);
        applyLoadedTask(targetTask, doc.content, doc.contentHash);
      } catch {
        // Fallback cleanly to indexed task fields if raw fetch is unavailable
        const fallbackRaw = synthesizeTaskRaw(targetTask);
        applyLoadedTask(targetTask, fallbackRaw, targetTask.contentHash);
      } finally {
        setLoadingDoc(false);
      }
    },
    [applyLoadedTask, projectId],
  );

  const isDirty = task
    ? rawYamlMode
      ? rawDraft !== baselineRaw
      : bodyDraft !== baselineBody ||
        titleDraft !== task.data.title ||
        statusDraft !== task.data.status ||
        priorityDraft !== task.data.priority ||
        milestoneDraft !== (task.data.milestone ?? '') ||
        tagsDraft !== (task.data.tags ?? []).join(', ')
    : false;

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  useEffect(() => {
    if (!task) {
      loadedTaskIdRef.current = null;
      setRawYamlMode(false);
      return;
    }

    const isSameTask = loadedTaskIdRef.current === task.id;
    if (!isSameTask) {
      loadedTaskIdRef.current = task.id;
      setRawYamlMode(false);
      void loadFromDisk(task);
      return;
    }

    if (baselineHash && task.contentHash !== baselineHash) {
      if (isDirtyRef.current) {
        setExternalUpdateNotice(true);
      } else {
        void loadFromDisk(task);
      }
    }
  }, [task, baselineHash, loadFromDisk]);

  const editState = task
    ? getTaskEditState({ status: task.data.status, archived: task.archived })
    : 'archived_readonly';
  const isSoftLocked = editState === 'soft_locked' && !isUnlocked;
  const isReadOnly =
    editState === 'archived_readonly' || isSoftLocked || isBusy;

  const buildStructuredPatch = (): Record<string, unknown> => {
    const cleanTitle = titleDraft.trim();
    const parsedTags = tagsDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const cleanMilestone = milestoneDraft.trim();

    return {
      title: cleanTitle || task?.data.title,
      status: statusDraft,
      priority: priorityDraft,
      milestone: cleanMilestone ? cleanMilestone : undefined,
      tags: parsedTags.length > 0 ? parsedTags : undefined,
      updated: formatLocalIsoDate(),
    };
  };

  const handleToggleRawYaml = () => {
    setSaveError(null);
    if (!rawYamlMode) {
      if (!isDirty) {
        setRawDraft(baselineRaw);
        setRawYamlMode(true);
        return;
      }
      try {
        const nextRaw = patchContractDocument(baselineRaw, {
          patch: buildStructuredPatch(),
          body: bodyDraft,
        });
        setRawDraft(nextRaw);
        setRawYamlMode(true);
      } catch (err) {
        setSaveError(
          err instanceof Error ? err.message : 'Unable to switch to Raw YAML.',
        );
      }
      return;
    }

    const split = splitFrontmatter(rawDraft);
    if (!split) {
      setSaveError('Raw YAML must begin and end with --- frontmatter fences.');
      return;
    }
    const parsedDoc = parseDocument(split.rawFrontmatter, {
      schema: 'core',
      strict: true,
    });
    if (parsedDoc.errors.length > 0) {
      setSaveError(
        `Invalid YAML frontmatter: ${parsedDoc.errors.map((e) => e.message).join('; ')}`,
      );
      return;
    }
    const data = (parsedDoc.toJS() ?? {}) as Record<string, unknown>;
    if (typeof data.title === 'string') {
      setTitleDraft(data.title);
    }
    if (
      data.status === 'not_started' ||
      data.status === 'in_progress' ||
      data.status === 'blocked' ||
      data.status === 'done'
    ) {
      setStatusDraft(data.status);
    }
    if (
      data.priority === 'low' ||
      data.priority === 'medium' ||
      data.priority === 'high'
    ) {
      setPriorityDraft(data.priority);
    }
    setMilestoneDraft(typeof data.milestone === 'string' ? data.milestone : '');
    setTagsDraft(
      Array.isArray(data.tags) ? data.tags.map(String).join(', ') : '',
    );
    setBodyDraft(split.body);
    setRawYamlMode(false);
  };

  const handleSave = async () => {
    if (!task || isReadOnly) {
      return;
    }
    if (!rawYamlMode && !titleDraft.trim()) {
      setSaveError('Task title cannot be empty.');
      return;
    }

    setSaving(true);
    setSaveError(null);
    setConflictMessage(null);

    try {
      const nextContent = rawYamlMode
        ? rawDraft
        : patchContractDocument(baselineRaw, {
            patch: buildStructuredPatch(),
            body: bodyDraft,
          });

      const res = await hubApi.putDoc(projectId, task.relativePath, {
        content: nextContent,
        expectedHash: baselineHash || task.contentHash,
      });

      const split = splitFrontmatter(nextContent);
      setBaselineRaw(nextContent);
      setBaselineHash(res.contentHash);
      setBaselineBody(split ? split.body : bodyDraft);
      setRawDraft(nextContent);
      setExternalUpdateNotice(false);
      await onReloadProject();
      toast.success(`Saved ${task.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictMessage(
          `Conflict saving ${task.id}: the file changed on disk (likely updated by an agent). Reload the latest version before saving.`,
        );
      } else {
        setSaveError(
          err instanceof Error ? err.message : `Failed to save ${task.id}.`,
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || !isSaveShortcut(e)) {
      return;
    }
    e.preventDefault();
    if (!isReadOnly && !saving) {
      void handleSave();
    }
  };

  const readOnlyBanner = task ? (
    editState === 'archived_readonly' ? (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            {task.archived
              ? 'Archived task — read-only historical record.'
              : 'Completed task (done) — read-only unless moved back from done.'}
          </span>
        </div>
        {task.archived && onRequestUnarchive ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onRequestUnarchive(task)}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
          >
            <ArchiveRestore className="h-3.5 w-3.5" />
            Un-archive
          </button>
        ) : null}
      </div>
    ) : isSoftLocked ? (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--info-fg)]/35 bg-[var(--info-bg)] px-3.5 py-2.5 text-xs text-[var(--info-fg)]">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" />
          <span>In progress — send mid-task changes in chat, or unlock to edit</span>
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
    ) : null
  ) : null;

  return (
    <ModalDialog
      open={task !== null}
      onClose={onClose}
      size="editor"
      hasUnsavedChanges={isDirty}
      title={task ? `${task.id} · ${task.data.title}` : 'Task Details'}
      subtitle={task ? task.relativePath : undefined}
    >
      {task ? (
        <div className="space-y-4" onKeyDown={handleEditorKeyDown}>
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
              <CopyHandoffButton
                project={handoffProject}
                task={task}
                variant="labeled"
              />

              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>Status</span>
                <select
                  aria-label="Task status"
                  disabled={isSoftLocked || isBusy || task.archived}
                  value={isReadOnly ? task.data.status : statusDraft}
                  onChange={(e) => {
                    const next = e.target.value as TaskStatus;
                    setStatusDraft(next);
                    if (!isDirty && next !== task.data.status) {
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
                  value={isReadOnly ? task.data.priority : priorityDraft}
                  onChange={(e) => {
                    const next = e.target.value as Priority;
                    setPriorityDraft(next);
                    if (!isDirty && next !== task.data.priority) {
                      void onPatchTask(task, { priority: next });
                    }
                  }}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] disabled:opacity-60"
                >
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {toTitleCase(p)}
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

          {!isReadOnly && !rawYamlMode ? (
            <div className="grid gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:grid-cols-2">
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] sm:col-span-2">
                Title
                <input
                  type="text"
                  aria-label="Edit task title"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Milestone
                <input
                  type="text"
                  aria-label="Edit task milestone"
                  value={milestoneDraft}
                  onChange={(e) => setMilestoneDraft(e.target.value)}
                  placeholder="e.g. M2: Hub & Web UI"
                  className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Tags (comma-separated)
                <input
                  type="text"
                  aria-label="Edit task tags"
                  value={tagsDraft}
                  onChange={(e) => setTagsDraft(e.target.value)}
                  placeholder="ui, editor, assets"
                  className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>
              Created {task.data.created} · Updated {task.data.updated}
              {task.data.depends_on?.length
                ? ` · Depends on ${task.data.depends_on.join(', ')}`
                : ''}
            </span>
            {loadingDoc ? <span>Syncing latest file…</span> : null}
          </div>

          <MarkdownEditor
            projectId={projectId}
            docPath={task.relativePath}
            value={rawYamlMode ? rawDraft : bodyDraft}
            onChange={(next) => {
              if (rawYamlMode) {
                setRawDraft(next);
              } else {
                setBodyDraft(next);
              }
            }}
            onSave={handleSave}
            saving={saving}
            isDirty={isDirty}
            readOnly={isReadOnly}
            readOnlyBanner={readOnlyBanner}
            defaultViewMode={isReadOnly ? 'preview' : 'split'}
            rawYamlSupported={!isReadOnly}
            rawYamlMode={rawYamlMode}
            onToggleRawYaml={handleToggleRawYaml}
            saveError={saveError}
            conflictMessage={conflictMessage}
            onReloadFromDisk={() => loadFromDisk(task)}
            externalUpdateNotice={externalUpdateNotice}
            onNavigateRelative={onNavigateRelative}
            ariaLabel={`Markdown editor for ${task.id}`}
          />
        </div>
      ) : null}
    </ModalDialog>
  );
}
