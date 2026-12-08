import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, BookOpen, ExternalLink, Pencil, X } from 'lucide-react';
import { parseDocument, stringify } from 'yaml';
import { ApiError, hubApi } from '../api/client';
import type {
  Priority,
  ProjectIndex,
  ProjectStatus,
  ReadmeResponse,
} from '../types/hub';
import { formatBytes } from '../utils/format';
import {
  formatLocalIsoDate,
  patchContractDocument,
  splitFrontmatter,
} from '../utils/frontmatter';
import { isSaveShortcut } from '../utils/keyboard';
import { PriorityBadge, ProjectStatusBadge, StorageModeBadge } from './Badges';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownView } from './MarkdownView';
import { DocumentViewerSkeleton, LoadingAnnouncer } from './Skeletons';
import { useToast } from './ToastStack';

interface ProjectOverviewTabProps {
  project: ProjectIndex;
  onReloadProject: () => Promise<void>;
  onNavigateRelative?: (href: string) => boolean;
}

const PROJECT_STATUSES: ProjectStatus[] = [
  'backlog',
  'planning',
  'active',
  'paused',
  'complete',
  'archived',
];
const PRIORITY_OPTIONS: Priority[] = ['high', 'medium', 'low'];

function toTitleCase(val: string): string {
  return val ? val[0]!.toUpperCase() + val.slice(1) : val;
}

function synthesizeProjectRaw(project: ProjectIndex): string {
  const doc = project.projectDoc;
  if (!doc) {
    return '';
  }
  const fm = stringify(doc.data, {
    lineWidth: 0,
    flowCollectionPadding: false,
  });
  return `---\n${fm}---\n${doc.body}`;
}

export function ProjectOverviewTab({
  project,
  onReloadProject,
  onNavigateRelative,
}: ProjectOverviewTabProps) {
  const toast = useToast();
  const [readmeOpen, setReadmeOpen] = useState(false);
  const [readmeLoading, setReadmeLoading] = useState(false);
  const [readmeData, setReadmeData] = useState<ReadmeResponse | null>(null);
  const [readmeError, setReadmeError] = useState<string | null>(null);
  const readmeSectionRef = useRef<HTMLElement>(null);

  const [editing, setEditing] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [baselineRaw, setBaselineRaw] = useState('');
  const [baselineHash, setBaselineHash] = useState('');
  const [baselineBody, setBaselineBody] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<ProjectStatus>('active');
  const [priorityDraft, setPriorityDraft] = useState<Priority>('medium');
  const [stackDraft, setStackDraft] = useState('');
  const [repoDraft, setRepoDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');
  const [rawYamlMode, setRawYamlMode] = useState(false);
  const [rawDraft, setRawDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [externalUpdateNotice, setExternalUpdateNotice] = useState(false);
  const [confirmingCloseEditor, setConfirmingCloseEditor] = useState(false);
  const keepEditingBtnRef = useRef<HTMLButtonElement>(null);
  const discardNoticeId = useId();

  const applyLoadedProjectDoc = useCallback(
    (raw: string, contentHash: string) => {
      const split = splitFrontmatter(raw);
      const body = split ? split.body : (project.projectDoc?.body ?? '');
      const data = project.projectDoc?.data;

      setBaselineRaw(raw);
      setBaselineHash(contentHash);
      setBaselineBody(body);
      setNameDraft(data?.name ?? project.entry.name);
      setStatusDraft(data?.status ?? 'active');
      setPriorityDraft(data?.priority ?? 'medium');
      setStackDraft((data?.stack ?? []).join(', '));
      setRepoDraft(data?.repo ?? '');
      setBodyDraft(body);
      setRawDraft(raw);
      setSaveError(null);
      setConflictMessage(null);
      setExternalUpdateNotice(false);
    },
    [project.entry.name, project.projectDoc],
  );

  const loadProjectDocFromDisk = useCallback(async () => {
    setLoadingDoc(true);
    try {
      const doc = await hubApi.getDoc(project.entry.id, 'project.md');
      applyLoadedProjectDoc(doc.content, doc.contentHash);
    } catch {
      const fallbackRaw = synthesizeProjectRaw(project);
      applyLoadedProjectDoc(
        fallbackRaw,
        project.projectDoc?.contentHash ?? '',
      );
    } finally {
      setLoadingDoc(false);
    }
  }, [applyLoadedProjectDoc, project]);

  const isDirty = project.projectDoc
    ? rawYamlMode
      ? rawDraft !== baselineRaw
      : bodyDraft !== baselineBody ||
        nameDraft !== project.projectDoc.data.name ||
        statusDraft !== project.projectDoc.data.status ||
        priorityDraft !== project.projectDoc.data.priority ||
        stackDraft !== (project.projectDoc.data.stack ?? []).join(', ') ||
        repoDraft !== (project.projectDoc.data.repo ?? '')
    : false;

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  useEffect(() => {
    if (!editing || !isDirty) {
      setConfirmingCloseEditor(false);
    }
  }, [editing, isDirty]);

  useEffect(() => {
    if (!editing || !project.projectDoc) {
      return;
    }
    if (baselineHash && project.projectDoc.contentHash !== baselineHash) {
      if (isDirtyRef.current) {
        setExternalUpdateNotice(true);
      } else {
        void loadProjectDocFromDisk();
      }
    }
  }, [
    editing,
    project.projectDoc,
    baselineHash,
    loadProjectDocFromDisk,
  ]);

  const closeEditorNow = () => {
    setConfirmingCloseEditor(false);
    setEditing(false);
    setRawYamlMode(false);
    setSaveError(null);
    setConflictMessage(null);
  };

  const handleToggleEdit = () => {
    if (editing) {
      if (isDirty) {
        setConfirmingCloseEditor(true);
        queueMicrotask(() => {
          keepEditingBtnRef.current?.focus();
        });
        return;
      }
      closeEditorNow();
      return;
    }
    setConfirmingCloseEditor(false);
    setEditing(true);
    setRawYamlMode(false);
    void loadProjectDocFromDisk();
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || !isSaveShortcut(e)) {
      return;
    }
    e.preventDefault();
    if (!saving) {
      void handleSaveProjectDoc();
    }
  };

  const buildStructuredPatch = (): Record<string, unknown> => {
    const parsedStack = stackDraft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanRepo = repoDraft.trim();

    return {
      name: nameDraft.trim() || project.projectDoc?.data.name || project.entry.name,
      status: statusDraft,
      priority: priorityDraft,
      stack: parsedStack.length > 0 ? parsedStack : undefined,
      repo: cleanRepo ? cleanRepo : undefined,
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
    if (typeof data.name === 'string') {
      setNameDraft(data.name);
    }
    if (
      typeof data.status === 'string' &&
      PROJECT_STATUSES.includes(data.status as ProjectStatus)
    ) {
      setStatusDraft(data.status as ProjectStatus);
    }
    if (
      typeof data.priority === 'string' &&
      PRIORITY_OPTIONS.includes(data.priority as Priority)
    ) {
      setPriorityDraft(data.priority as Priority);
    }
    setStackDraft(
      Array.isArray(data.stack) ? data.stack.map(String).join(', ') : '',
    );
    setRepoDraft(typeof data.repo === 'string' ? data.repo : '');
    setBodyDraft(split.body);
    setRawYamlMode(false);
  };

  const handleSaveProjectDoc = async () => {
    if (!project.projectDoc) {
      return;
    }
    if (!rawYamlMode && !nameDraft.trim()) {
      setSaveError('Project name cannot be empty.');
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

      const res = await hubApi.putDoc(project.entry.id, 'project.md', {
        content: nextContent,
        expectedHash: baselineHash || project.projectDoc.contentHash,
      });

      const split = splitFrontmatter(nextContent);
      setBaselineRaw(nextContent);
      setBaselineHash(res.contentHash);
      setBaselineBody(split ? split.body : bodyDraft);
      setRawDraft(nextContent);
      setExternalUpdateNotice(false);
      await onReloadProject();
      toast.success('Saved project.md');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictMessage(
          'Conflict saving project.md: the file changed on disk. Reload the latest version before saving.',
        );
      } else {
        setSaveError(
          err instanceof Error ? err.message : 'Failed to save project.md.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReadme = async () => {
    if (readmeOpen) {
      setReadmeOpen(false);
      return;
    }
    setReadmeOpen(true);
    requestAnimationFrame(() => {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      readmeSectionRef.current?.scrollIntoView?.({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'start',
      });
    });
    if (readmeData && readmeData.contentHash === project.readme.contentHash) {
      return;
    }
    setReadmeLoading(true);
    setReadmeError(null);
    try {
      const data = await hubApi.getReadme(project.entry.id);
      setReadmeData(data);
    } catch (err) {
      setReadmeError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to load repository README.md.',
      );
    } finally {
      setReadmeLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                project.md
              </h2>
              {loadingDoc ? (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Loading…
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {project.projectDoc ? (
                <button
                  type="button"
                  onClick={handleToggleEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                >
                  {editing ? (
                    <>
                      <X className="h-3.5 w-3.5" />
                      Close Editor
                    </>
                  ) : (
                    <>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit project.md
                    </>
                  )}
                </button>
              ) : null}

              {project.readme.exists ? (
                <button
                  type="button"
                  onClick={() => void handleToggleReadme()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  {readmeOpen
                    ? 'Hide Repo README.md'
                    : `View Repo README.md (${formatBytes(project.readme.sizeBytes)})`}
                </button>
              ) : null}
            </div>
          </div>

          {!project.projectDoc ? (
            <p className="text-sm text-[var(--text-muted)]">
              No <code>project.md</code> file found in{' '}
              <code>{project.canonicalDocsPath}</code>.
            </p>
          ) : editing ? (
            <div className="space-y-3" onKeyDown={handleEditorKeyDown}>
              <div className="grid rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-2">
                <div
                  style={{
                    visibility: confirmingCloseEditor ? 'hidden' : 'visible',
                  }}
                  aria-hidden={confirmingCloseEditor}
                  className="col-start-1 row-start-1 flex min-h-7 items-center justify-between gap-2 text-xs text-[var(--text-muted)]"
                >
                  <span>
                    {isDirty
                      ? 'Unsaved changes · Cmd/Ctrl+S to save'
                      : 'Cmd/Ctrl+S to save'}
                  </span>
                </div>
                <div
                  data-confirm-discard={
                    confirmingCloseEditor ? 'open' : 'closed'
                  }
                  style={{
                    visibility: confirmingCloseEditor ? 'visible' : 'hidden',
                  }}
                  aria-hidden={!confirmingCloseEditor}
                  className="col-start-1 row-start-1 flex min-h-7 flex-wrap items-center justify-between gap-2"
                >
                  <p
                    id={discardNoticeId}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--warning-fg)]"
                  >
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Unsaved changes in project.md will be lost if you close the
                      editor.
                    </span>
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-describedby={discardNoticeId}
                      tabIndex={confirmingCloseEditor ? 0 : -1}
                      onClick={closeEditorNow}
                      className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--danger-fg)] transition-opacity hover:opacity-90"
                    >
                      Discard Changes
                    </button>
                    <button
                      ref={keepEditingBtnRef}
                      type="button"
                      aria-describedby={discardNoticeId}
                      tabIndex={confirmingCloseEditor ? 0 : -1}
                      onClick={() => setConfirmingCloseEditor(false)}
                      className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
                    >
                      Keep Editing
                    </button>
                  </div>
                </div>
              </div>
              {!rawYamlMode ? (
                <div className="grid gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Name
                    <input
                      type="text"
                      aria-label="Edit project name"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Status
                    <select
                      aria-label="Edit project status"
                      value={statusDraft}
                      onChange={(e) =>
                        setStatusDraft(e.target.value as ProjectStatus)
                      }
                      className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    >
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {toTitleCase(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Priority
                    <select
                      aria-label="Edit project priority"
                      value={priorityDraft}
                      onChange={(e) =>
                        setPriorityDraft(e.target.value as Priority)
                      }
                      className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {toTitleCase(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] sm:col-span-2">
                    Stack (comma-separated)
                    <input
                      type="text"
                      aria-label="Edit project stack"
                      value={stackDraft}
                      onChange={(e) => setStackDraft(e.target.value)}
                      placeholder="typescript, node, react"
                      className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Upstream Repo
                    <input
                      type="text"
                      aria-label="Edit upstream repo"
                      value={repoDraft}
                      onChange={(e) => setRepoDraft(e.target.value)}
                      placeholder="https://github.com/..."
                      className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                </div>
              ) : null}

              <MarkdownEditor
                projectId={project.entry.id}
                docPath="project.md"
                value={rawYamlMode ? rawDraft : bodyDraft}
                onChange={(next) => {
                  if (rawYamlMode) {
                    setRawDraft(next);
                  } else {
                    setBodyDraft(next);
                  }
                }}
                onSave={handleSaveProjectDoc}
                saving={saving}
                isDirty={isDirty}
                defaultViewMode="block"
                rawYamlSupported
                rawYamlMode={rawYamlMode}
                onToggleRawYaml={handleToggleRawYaml}
                saveError={saveError}
                conflictMessage={conflictMessage}
                onReloadFromDisk={loadProjectDocFromDisk}
                externalUpdateNotice={externalUpdateNotice}
                onNavigateRelative={onNavigateRelative}
                ariaLabel="Markdown editor for project.md"
              />
            </div>
          ) : (
            <MarkdownView
              projectId={project.entry.id}
              content={project.projectDoc.body}
              onNavigateRelative={onNavigateRelative}
            />
          )}
        </div>

        <aside className="min-w-0 space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Project Metadata
            </h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Storage Mode</dt>
                <dd>
                  <StorageModeBadge mode={project.entry.mode} />
                </dd>
              </div>
              {project.projectDoc ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--text-muted)]">Status</dt>
                    <dd>
                      <ProjectStatusBadge
                        status={project.projectDoc.data.status}
                      />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--text-muted)]">Priority</dt>
                    <dd>
                      <PriorityBadge
                        priority={project.projectDoc.data.priority}
                      />
                    </dd>
                  </div>
                </>
              ) : null}
              <div>
                <dt className="text-[var(--text-muted)]">Repository Path</dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-[var(--text-secondary)]">
                  {project.entry.repoPath}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Canonical Docs Path</dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-[var(--text-secondary)]">
                  {project.canonicalDocsPath}
                </dd>
              </div>
              {project.projectDoc?.data.repo ? (
                <div>
                  <dt className="text-[var(--text-muted)]">Upstream Repo</dt>
                  <dd className="mt-0.5">
                    <a
                      href={project.projectDoc.data.repo}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 break-all text-xs text-[var(--accent)] hover:underline"
                    >
                      {project.projectDoc.data.repo}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          {project.parseErrors.length > 0 ? (
            <div className="rounded-xl border border-[var(--danger-fg)]/30 bg-[var(--danger-bg)] p-4">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--danger-fg)]">
                <AlertTriangle className="h-4 w-4" />
                Frontmatter Parse Issues ({project.parseErrors.length})
              </h2>
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--danger-fg)]">
                {project.parseErrors.map((issue) => (
                  <li key={issue.relativePath}>
                    <code className="font-semibold">{issue.relativePath}</code>:{' '}
                    {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>

      {readmeOpen ? (
        <section
          ref={readmeSectionRef}
          aria-label="Repository README (Read-Only)"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[var(--text-muted)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Repository README.md
              </h2>
              <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                Read-only
              </span>
            </div>
          </div>

          <LoadingAnnouncer
            loading={readmeLoading}
            message="Loading README.md…"
          />
          {readmeLoading ? (
            <DocumentViewerSkeleton compact />
          ) : readmeError ? (
            <p className="text-xs text-[var(--danger-fg)]" role="alert">
              {readmeError}
            </p>
          ) : readmeData ? (
            <MarkdownView
              projectId={project.entry.id}
              content={readmeData.content}
              onNavigateRelative={onNavigateRelative}
            />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
