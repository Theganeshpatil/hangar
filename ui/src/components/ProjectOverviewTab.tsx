import { useState } from 'react';
import { AlertTriangle, BookOpen, ExternalLink } from 'lucide-react';
import { ApiError, hubApi } from '../api/client';
import type { ProjectIndex, ReadmeResponse } from '../types/hub';
import { formatBytes } from '../utils/format';
import { PriorityBadge, ProjectStatusBadge, StorageModeBadge } from './Badges';
import { MarkdownView } from './MarkdownView';

interface ProjectOverviewTabProps {
  project: ProjectIndex;
}

export function ProjectOverviewTab({ project }: ProjectOverviewTabProps) {
  const [readmeOpen, setReadmeOpen] = useState(false);
  const [readmeLoading, setReadmeLoading] = useState(false);
  const [readmeData, setReadmeData] = useState<ReadmeResponse | null>(null);
  const [readmeError, setReadmeError] = useState<string | null>(null);

  const handleToggleReadme = async () => {
    if (readmeOpen) {
      setReadmeOpen(false);
      return;
    }
    setReadmeOpen(true);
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
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              project.md
            </h2>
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

          {project.projectDoc ? (
            <MarkdownView
              projectId={project.entry.id}
              content={project.projectDoc.body}
            />
          ) : (
            <p className="text-sm text-[var(--text-muted)]">
              No <code>project.md</code> file found in{' '}
              <code>{project.canonicalDocsPath}</code>.
            </p>
          )}
        </div>

        <aside className="space-y-4">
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

          {readmeLoading ? (
            <p className="text-xs text-[var(--text-muted)]">
              Loading README.md…
            </p>
          ) : readmeError ? (
            <p className="text-xs text-[var(--danger-fg)]" role="alert">
              {readmeError}
            </p>
          ) : readmeData ? (
            <MarkdownView
              projectId={project.entry.id}
              content={readmeData.content}
            />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
