import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Plus,
  Scale,
} from 'lucide-react';
import { parseDocument, stringify } from 'yaml';
import { ApiError, hubApi } from '../api/client';
import type {
  AdrStatus,
  EditorViewMode,
  IndexedAdr,
  IndexedGeneralDoc,
} from '../types/hub';
import { formatBytes, formatRelativeTimestamp } from '../utils/format';
import { patchContractDocument, splitFrontmatter } from '../utils/frontmatter';
import { isSaveShortcut } from '../utils/keyboard';
import { AdrStatusBadge } from './Badges';
import { MarkdownEditor } from './MarkdownEditor';
import { NewDocModal } from './NewDocModal';
import { DocumentViewerSkeleton, LoadingAnnouncer } from './Skeletons';
import { useToast } from './ToastStack';

interface DocsTabProps {
  projectId: string;
  docs: IndexedGeneralDoc[];
  decisions: IndexedAdr[];
  refreshKey: number;
  focusedDocPath?: string | null;
  focusKey?: string | null;
  onDocSaved: () => Promise<void>;
  onNavigateRelative?: (href: string) => boolean;
}

interface TreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  doc?: IndexedGeneralDoc;
  children: TreeNode[];
}

const ADR_STATUSES: AdrStatus[] = [
  'proposed',
  'accepted',
  'superseded',
  'deprecated',
];

function buildDocsTree(docs: IndexedGeneralDoc[]): TreeNode[] {
  const root: TreeNode[] = [];

  const insert = (
    nodes: TreeNode[],
    segments: string[],
    doc: IndexedGeneralDoc,
    prefix: string,
  ) => {
    const [head, ...rest] = segments;
    if (!head) {
      return;
    }
    const currentPath = prefix ? `${prefix}/${head}` : head;
    if (rest.length === 0) {
      nodes.push({
        name: head,
        path: currentPath,
        type: 'file',
        doc,
        children: [],
      });
      return;
    }

    let dir = nodes.find((n) => n.type === 'dir' && n.name === head);
    if (!dir) {
      dir = {
        name: head,
        path: currentPath,
        type: 'dir',
        children: [],
      };
      nodes.push(dir);
    }
    insert(dir.children, rest, doc, currentPath);
  };

  for (const doc of docs) {
    insert(root, doc.relativePath.split('/'), doc, '');
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'dir' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children.length > 0) {
        sortNodes(node.children);
      }
    }
    return nodes;
  };

  return sortNodes(root);
}

function toTitleCase(val: string): string {
  return val ? val[0]!.toUpperCase() + val.slice(1) : val;
}

function synthesizeAdrRaw(adr: IndexedAdr): string {
  const fm = stringify(adr.data, {
    lineWidth: 0,
    flowCollectionPadding: false,
  });
  return `---\n${fm}---\n${adr.body}`;
}

export function DocsTab({
  projectId,
  docs,
  decisions,
  refreshKey,
  focusedDocPath,
  focusKey,
  onDocSaved,
  onNavigateRelative,
}: DocsTabProps) {
  const toast = useToast();
  const tree = useMemo(() => buildDocsTree(docs), [docs]);
  const [selectedPath, setSelectedPath] = useState<string | null>(() => {
    if (
      focusedDocPath &&
      (docs.some((d) => d.relativePath === focusedDocPath) ||
        decisions.some((d) => d.relativePath === focusedDocPath))
    ) {
      return focusedDocPath;
    }
    return docs[0]?.relativePath ?? decisions[0]?.relativePath ?? null;
  });
  const lastHandledFocusKeyRef = useRef<string | null>(
    focusedDocPath &&
      focusKey &&
      (docs.some((d) => d.relativePath === focusedDocPath) ||
        decisions.some((d) => d.relativePath === focusedDocPath))
      ? focusKey
      : null,
  );
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [defaultViewMode, setDefaultViewMode] =
    useState<EditorViewMode>('preview');

  const [baselineRaw, setBaselineRaw] = useState('');
  const [baselineHash, setBaselineHash] = useState('');
  const [baselineBody, setBaselineBody] = useState('');
  const [contentDraft, setContentDraft] = useState('');
  const [rawYamlMode, setRawYamlMode] = useState(false);
  const [rawDraft, setRawDraft] = useState('');

  // Structured ADR frontmatter fields
  const [adrTitleDraft, setAdrTitleDraft] = useState('');
  const [adrStatusDraft, setAdrStatusDraft] = useState<AdrStatus>('proposed');
  const [adrDateDraft, setAdrDateDraft] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [externalUpdateNotice, setExternalUpdateNotice] = useState(false);

  const [createModalMode, setCreateModalMode] = useState<'doc' | 'adr' | null>(
    null,
  );
  const [pendingSelectPath, setPendingSelectPath] = useState<string | null>(
    null,
  );
  const keepEditingBtnRef = useRef<HTMLButtonElement>(null);
  const discardNoticeId = useId();

  const selectedAdr = useMemo(
    () => decisions.find((d) => d.relativePath === selectedPath) ?? null,
    [decisions, selectedPath],
  );
  const selectedMeta = useMemo(
    () => docs.find((d) => d.relativePath === selectedPath) ?? null,
    [docs, selectedPath],
  );
  const isAdrSelected = Boolean(selectedPath?.startsWith('decisions/'));

  useEffect(() => {
    const existsInDocs = selectedPath
      ? docs.some((d) => d.relativePath === selectedPath) ||
        decisions.some((d) => d.relativePath === selectedPath)
      : false;
    if (!existsInDocs) {
      setSelectedPath(
        docs[0]?.relativePath ?? decisions[0]?.relativePath ?? null,
      );
    }
  }, [docs, decisions, selectedPath]);

  useEffect(() => {
    if (!focusKey || !focusedDocPath) {
      return;
    }
    if (focusKey === lastHandledFocusKeyRef.current) {
      return;
    }
    const exists =
      docs.some((d) => d.relativePath === focusedDocPath) ||
      decisions.some((d) => d.relativePath === focusedDocPath);
    if (!exists) {
      return;
    }
    lastHandledFocusKeyRef.current = focusKey;
    setPendingSelectPath(null);
    setDefaultViewMode('preview');
    setSelectedPath(focusedDocPath);
    const segments = focusedDocPath.split('/');
    if (segments.length > 1) {
      setCollapsedDirs((prev) => {
        const next = new Set(prev);
        let prefix = '';
        for (let i = 0; i < segments.length - 1; i += 1) {
          prefix = prefix ? `${prefix}/${segments[i]}` : segments[i]!;
          next.delete(prefix);
        }
        return next;
      });
    }
  }, [focusedDocPath, focusKey, docs, decisions]);

  const isDirty = selectedPath
    ? isAdrSelected
      ? rawYamlMode
        ? rawDraft !== baselineRaw
        : contentDraft !== baselineBody ||
          adrTitleDraft !== (selectedAdr?.data.title ?? '') ||
          adrStatusDraft !== (selectedAdr?.data.status ?? 'proposed') ||
          adrDateDraft !== (selectedAdr?.data.date ?? '')
      : contentDraft !== baselineRaw
    : false;

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  useEffect(() => {
    if (!isDirty) {
      setPendingSelectPath(null);
    }
  }, [isDirty]);

  const loadedPathRef = useRef<string | null>(null);

  const applyLoadedContent = useCallback(
    (path: string, raw: string, hash: string, adr?: IndexedAdr | null) => {
      setBaselineRaw(raw);
      setBaselineHash(hash);
      setSaveError(null);
      setConflictMessage(null);
      setExternalUpdateNotice(false);

      if (path.startsWith('decisions/')) {
        const split = splitFrontmatter(raw);
        const body = split ? split.body : (adr?.body ?? raw);
        setBaselineBody(body);
        setContentDraft(body);
        setRawDraft(raw);
        if (adr) {
          setAdrTitleDraft(adr.data.title);
          setAdrStatusDraft(adr.data.status);
          setAdrDateDraft(adr.data.date);
        } else if (split) {
          const parsed = parseDocument(split.rawFrontmatter, {
            schema: 'core',
            strict: true,
          });
          const data = (parsed.toJS() ?? {}) as Record<string, unknown>;
          setAdrTitleDraft(typeof data.title === 'string' ? data.title : '');
          setAdrStatusDraft(
            ADR_STATUSES.includes(data.status as AdrStatus)
              ? (data.status as AdrStatus)
              : 'proposed',
          );
          setAdrDateDraft(typeof data.date === 'string' ? data.date : '');
        }
      } else {
        setBaselineBody(raw);
        setContentDraft(raw);
        setRawDraft(raw);
      }
    },
    [],
  );

  const loadSelectedDoc = useCallback(
    async (path: string, adrFallback?: IndexedAdr | null) => {
      setLoading(true);
      setError(null);
      try {
        const res = await hubApi.getDoc(projectId, path);
        applyLoadedContent(path, res.content, res.contentHash, adrFallback);
      } catch (err) {
        if (adrFallback) {
          const fallbackRaw = synthesizeAdrRaw(adrFallback);
          applyLoadedContent(
            path,
            fallbackRaw,
            adrFallback.contentHash,
            adrFallback,
          );
        } else {
          setError(
            err instanceof ApiError || err instanceof Error
              ? err.message
              : 'Failed to load document.',
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [applyLoadedContent, projectId],
  );

  const remoteHash = selectedMeta?.contentHash ?? selectedAdr?.contentHash ?? null;

  useEffect(() => {
    if (!selectedPath) {
      loadedPathRef.current = null;
      return;
    }

    const pathChanged = loadedPathRef.current !== selectedPath;
    if (pathChanged) {
      loadedPathRef.current = selectedPath;
      setRawYamlMode(false);
      void loadSelectedDoc(selectedPath, selectedAdr);
      return;
    }

    if (remoteHash && baselineHash && remoteHash !== baselineHash) {
      if (isDirtyRef.current) {
        setExternalUpdateNotice(true);
      } else {
        void loadSelectedDoc(selectedPath, selectedAdr);
      }
    }
  }, [
    selectedPath,
    selectedAdr,
    remoteHash,
    baselineHash,
    refreshKey,
    loadSelectedDoc,
  ]);

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) {
        next.delete(dirPath);
      } else {
        next.add(dirPath);
      }
      return next;
    });
  };

  const buildAdrPatch = (): Record<string, unknown> => ({
    title: adrTitleDraft.trim() || selectedAdr?.data.title,
    status: adrStatusDraft,
    date: adrDateDraft.trim() || selectedAdr?.data.date,
  });

  const handleToggleRawYaml = () => {
    if (!isAdrSelected) {
      return;
    }
    setSaveError(null);
    if (!rawYamlMode) {
      if (!isDirty) {
        setRawDraft(baselineRaw);
        setRawYamlMode(true);
        return;
      }
      try {
        const nextRaw = patchContractDocument(baselineRaw, {
          patch: buildAdrPatch(),
          body: contentDraft,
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
    const parsed = parseDocument(split.rawFrontmatter, {
      schema: 'core',
      strict: true,
    });
    if (parsed.errors.length > 0) {
      setSaveError(
        `Invalid YAML frontmatter: ${parsed.errors.map((e) => e.message).join('; ')}`,
      );
      return;
    }
    const data = (parsed.toJS() ?? {}) as Record<string, unknown>;
    if (typeof data.title === 'string') {
      setAdrTitleDraft(data.title);
    }
    if (ADR_STATUSES.includes(data.status as AdrStatus)) {
      setAdrStatusDraft(data.status as AdrStatus);
    }
    if (typeof data.date === 'string') {
      setAdrDateDraft(data.date);
    }
    setContentDraft(split.body);
    setRawYamlMode(false);
  };

  const handleSave = async () => {
    if (!selectedPath) {
      return;
    }
    if (isAdrSelected && !rawYamlMode && !adrTitleDraft.trim()) {
      setSaveError('ADR title cannot be empty.');
      return;
    }

    setSaving(true);
    setSaveError(null);
    setConflictMessage(null);

    try {
      const nextContent = isAdrSelected
        ? rawYamlMode
          ? rawDraft
          : patchContractDocument(baselineRaw, {
              patch: buildAdrPatch(),
              body: contentDraft,
            })
        : contentDraft;

      const res = await hubApi.putDoc(projectId, selectedPath, {
        content: nextContent,
        expectedHash: baselineHash,
      });

      const split = isAdrSelected ? splitFrontmatter(nextContent) : null;
      setBaselineRaw(nextContent);
      setBaselineHash(res.contentHash);
      setBaselineBody(split ? split.body : nextContent);
      setRawDraft(nextContent);
      setExternalUpdateNotice(false);
      await onDocSaved();
      toast.success(`Saved ${selectedPath}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictMessage(
          `Conflict saving ${selectedPath}: the file changed on disk. Reload the latest version before saving.`,
        );
      } else {
        setSaveError(
          err instanceof Error ? err.message : 'Failed to save document.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const requestSelectDoc = (nextPath: string) => {
    if (nextPath === selectedPath) {
      return;
    }
    if (isDirty) {
      setPendingSelectPath(nextPath);
      queueMicrotask(() => {
        keepEditingBtnRef.current?.focus();
      });
      return;
    }
    setPendingSelectPath(null);
    setDefaultViewMode('preview');
    setSelectedPath(nextPath);
  };

  const handleConfirmSwitchDoc = () => {
    const target = pendingSelectPath;
    setPendingSelectPath(null);
    if (target) {
      setDefaultViewMode('preview');
      setSelectedPath(target);
    }
  };

  const handleKeepEditingDoc = () => {
    setPendingSelectPath(null);
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || !isSaveShortcut(e)) {
      return;
    }
    e.preventDefault();
    if (!saving) {
      void handleSave();
    }
  };

  const renderNodes = (nodes: TreeNode[], depth: number) => {
    return nodes.map((node) => {
      if (node.type === 'dir') {
        const isCollapsed = collapsedDirs.has(node.path);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              {isCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              )}
              {isCollapsed ? (
                <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {!isCollapsed ? (
              <div>{renderNodes(node.children, depth + 1)}</div>
            ) : null}
          </div>
        );
      }

      const active = selectedPath === node.path;
      return (
        <button
          key={node.path}
          type="button"
          onClick={() => requestSelectDoc(node.path)}
          style={{ paddingLeft: `${depth * 14 + 24}px` }}
          className={`flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-xs transition-colors ${
            active
              ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{node.name}</span>
        </button>
      );
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
      <aside
        aria-label="Project documentation files"
        className="min-w-0 space-y-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
      >
        {/* Architecture Decisions (ADRs) Section */}
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
              <Scale className="h-3.5 w-3.5" />
              Decisions ({decisions.length})
            </h2>
            <button
              type="button"
              onClick={() => setCreateModalMode('adr')}
              className="inline-flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus className="h-3 w-3" />
              New ADR
            </button>
          </div>
          {decisions.length === 0 ? (
            <p className="px-2 text-[11px] text-[var(--text-muted)]">
              No ADRs yet.
            </p>
          ) : (
            <nav aria-label="Architecture decisions" className="space-y-1">
              {decisions.map((adr) => {
                const active = selectedPath === adr.relativePath;
                return (
                  <button
                    key={adr.relativePath}
                    type="button"
                    onClick={() => requestSelectDoc(adr.relativePath)}
                    className={`flex w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-mono text-[11px]">{adr.id}</span> ·{' '}
                      {adr.data.title}
                    </span>
                    <AdrStatusBadge status={adr.data.status} />
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        {/* General Docs Tree Section */}
        <div className="border-t border-[var(--border-subtle)] pt-4">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
              General Docs ({docs.length})
            </h2>
            <button
              type="button"
              onClick={() => setCreateModalMode('doc')}
              className="inline-flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus className="h-3 w-3" />
              New Doc
            </button>
          </div>
          {docs.length === 0 ? (
            <p className="px-2 text-[11px] text-[var(--text-muted)]">
              No general Markdown documents yet.
            </p>
          ) : (
            <nav aria-label="Documentation tree" className="space-y-0.5">
              {renderNodes(tree, 0)}
            </nav>
          )}
        </div>
      </aside>

      <section
        aria-label="Document viewer and editor"
        className="min-w-0 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
      >
        <LoadingAnnouncer loading={loading} message="Loading document…" />
        {!selectedPath ? (
          <div className="py-12 text-center">
            <FileText className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
            <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
              No documents yet
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Create a new general document or Architecture Decision Record from
              the sidebar.
            </p>
          </div>
        ) : (
          <>
            <header className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  {selectedPath}
                </span>
                {selectedAdr ? (
                  <AdrStatusBadge status={selectedAdr.data.status} />
                ) : null}
              </div>
              {selectedMeta ? (
                <div className="text-xs text-[var(--text-muted)]">
                  {formatBytes(selectedMeta.sizeBytes)} · updated{' '}
                  {formatRelativeTimestamp(selectedMeta.updatedAt)}
                </div>
              ) : selectedAdr ? (
                <div className="text-xs text-[var(--text-muted)]">
                  {selectedAdr.id} · {selectedAdr.data.date}
                </div>
              ) : null}
            </header>

            <div className="mb-3 grid rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-2">
              <div
                style={{ visibility: pendingSelectPath ? 'hidden' : 'visible' }}
                aria-hidden={pendingSelectPath !== null}
                className="col-start-1 row-start-1 flex min-h-7 items-center justify-between gap-2 text-xs text-[var(--text-muted)]"
              >
                <span>
                  {isDirty
                    ? 'Unsaved changes · Cmd/Ctrl+S to save'
                    : 'Cmd/Ctrl+S to save'}
                </span>
              </div>
              <div
                data-confirm-discard={pendingSelectPath ? 'open' : 'closed'}
                style={{ visibility: pendingSelectPath ? 'visible' : 'hidden' }}
                aria-hidden={pendingSelectPath === null}
                className="col-start-1 row-start-1 flex min-h-7 flex-wrap items-center justify-between gap-2"
              >
                <p
                  id={discardNoticeId}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--warning-fg)]"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Unsaved changes in {selectedPath}. Discard and switch?
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-describedby={discardNoticeId}
                    tabIndex={pendingSelectPath ? 0 : -1}
                    onClick={handleConfirmSwitchDoc}
                    className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--danger-fg)] transition-opacity hover:opacity-90"
                  >
                    Discard Changes
                  </button>
                  <button
                    ref={keepEditingBtnRef}
                    type="button"
                    aria-describedby={discardNoticeId}
                    tabIndex={pendingSelectPath ? 0 : -1}
                    onClick={handleKeepEditingDoc}
                    className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
                  >
                    Keep Editing
                  </button>
                </div>
              </div>
            </div>

            {loading ? (
              <DocumentViewerSkeleton showAdrMeta={isAdrSelected} />
            ) : error ? (
              <p className="text-sm text-[var(--danger-fg)]" role="alert">
                {error}
              </p>
            ) : (
              <div className="space-y-3" onKeyDown={handleEditorKeyDown}>
                {isAdrSelected && !rawYamlMode ? (
                  <div className="grid gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 sm:grid-cols-3">
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] sm:col-span-2">
                      ADR Title
                      <input
                        type="text"
                        aria-label="Edit ADR title"
                        value={adrTitleDraft}
                        onChange={(e) => setAdrTitleDraft(e.target.value)}
                        className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Status
                        <select
                          aria-label="Edit ADR status"
                          value={adrStatusDraft}
                          onChange={(e) =>
                            setAdrStatusDraft(e.target.value as AdrStatus)
                          }
                          className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        >
                          {ADR_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {toTitleCase(s)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Date
                        <input
                          type="text"
                          aria-label="Edit ADR date"
                          value={adrDateDraft}
                          onChange={(e) => setAdrDateDraft(e.target.value)}
                          className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        />
                      </label>
                    </div>
                  </div>
                ) : null}

                <MarkdownEditor
                  projectId={projectId}
                  docPath={selectedPath}
                  value={isAdrSelected && rawYamlMode ? rawDraft : contentDraft}
                  onChange={(next) => {
                    if (isAdrSelected && rawYamlMode) {
                      setRawDraft(next);
                    } else {
                      setContentDraft(next);
                    }
                  }}
                  onSave={handleSave}
                  saving={saving}
                  isDirty={isDirty}
                  defaultViewMode={defaultViewMode}
                  rawYamlSupported={isAdrSelected}
                  rawYamlMode={rawYamlMode}
                  onToggleRawYaml={isAdrSelected ? handleToggleRawYaml : undefined}
                  saveError={saveError}
                  conflictMessage={conflictMessage}
                  onReloadFromDisk={() =>
                    loadSelectedDoc(selectedPath, selectedAdr)
                  }
                  externalUpdateNotice={externalUpdateNotice}
                  onNavigateRelative={onNavigateRelative}
                  ariaLabel={`Markdown editor for ${selectedPath}`}
                  minHeightClass="min-h-[420px]"
                />
              </div>
            )}
          </>
        )}
      </section>

      <NewDocModal
        open={createModalMode !== null}
        mode={createModalMode ?? 'doc'}
        projectId={projectId}
        decisions={decisions}
        onClose={() => setCreateModalMode(null)}
        onCreated={async (newPath) => {
          await onDocSaved();
          toast.success(`Created ${newPath}`);
          setDefaultViewMode('split');
          setSelectedPath(newPath);
        }}
      />
    </div>
  );
}
