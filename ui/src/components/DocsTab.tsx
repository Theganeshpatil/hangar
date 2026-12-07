import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
} from 'lucide-react';
import { ApiError, hubApi } from '../api/client';
import type { DocContentResponse, IndexedGeneralDoc } from '../types/hub';
import { formatBytes, formatRelativeTimestamp } from '../utils/format';
import { MarkdownView } from './MarkdownView';

interface DocsTabProps {
  projectId: string;
  docs: IndexedGeneralDoc[];
  refreshKey: number;
}

interface TreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  doc?: IndexedGeneralDoc;
  children: TreeNode[];
}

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

export function DocsTab({ projectId, docs, refreshKey }: DocsTabProps) {
  const tree = useMemo(() => buildDocsTree(docs), [docs]);
  const [selectedPath, setSelectedPath] = useState<string | null>(
    docs[0]?.relativePath ?? null,
  );
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [docContent, setDocContent] = useState<DocContentResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (docs.length === 0) {
      setSelectedPath(null);
      setDocContent(null);
      return;
    }
    if (!selectedPath || !docs.some((d) => d.relativePath === selectedPath)) {
      setSelectedPath(docs[0]!.relativePath);
    }
  }, [docs, selectedPath]);

  const selectedMeta = useMemo(
    () => docs.find((d) => d.relativePath === selectedPath) ?? null,
    [docs, selectedPath],
  );

  useEffect(() => {
    if (!selectedPath) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    void hubApi
      .getDoc(projectId, selectedPath)
      .then((res) => {
        if (!cancelled) {
          setDocContent(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError || err instanceof Error
              ? err.message
              : 'Failed to load document.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, selectedPath, selectedMeta?.contentHash, refreshKey]);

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
          onClick={() => setSelectedPath(node.path)}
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

  if (docs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center">
        <FileText className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
        <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
          No general Markdown documents
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Add any non-task <code>.md</code> files inside your project docs
          directory (e.g., <code>architecture.md</code>,{' '}
          <code>guides/setup.md</code>) to browse them here.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)]">
      <aside
        aria-label="Project documentation files"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
      >
        <h2 className="mb-2 px-2 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Docs Tree ({docs.length})
        </h2>
        <nav aria-label="Documentation tree" className="space-y-0.5">
          {renderNodes(tree, 0)}
        </nav>
      </aside>

      <section
        aria-label="Document viewer"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
      >
        {selectedPath ? (
          <>
            <header className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                {selectedPath}
              </div>
              {selectedMeta ? (
                <div className="text-xs text-[var(--text-muted)]">
                  {formatBytes(selectedMeta.sizeBytes)} · updated{' '}
                  {formatRelativeTimestamp(selectedMeta.updatedAt)}
                </div>
              ) : null}
            </header>

            {loading ? (
              <p className="text-sm text-[var(--text-muted)]">
                Loading document…
              </p>
            ) : error ? (
              <p className="text-sm text-[var(--danger-fg)]" role="alert">
                {error}
              </p>
            ) : docContent ? (
              <MarkdownView projectId={projectId} content={docContent.content} />
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
