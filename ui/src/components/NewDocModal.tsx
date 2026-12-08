import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, hubApi } from '../api/client';
import type { AdrStatus, IndexedAdr } from '../types/hub';
import {
  allocateNextAdrId,
  buildNewAdrDocument,
  slugifyDocSegment,
} from '../utils/frontmatter';
import { ModalDialog } from './ModalDialog';

interface NewDocModalProps {
  open: boolean;
  mode: 'doc' | 'adr';
  projectId: string;
  decisions: IndexedAdr[];
  onClose: () => void;
  onCreated: (relativePath: string) => void | Promise<void>;
}

const ADR_STATUSES: AdrStatus[] = [
  'proposed',
  'accepted',
  'superseded',
  'deprecated',
];

export function NewDocModal({
  open,
  mode,
  projectId,
  decisions,
  onClose,
  onCreated,
}: NewDocModalProps) {
  const [docPathInput, setDocPathInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [adrStatus, setAdrStatus] = useState<AdrStatus>('proposed');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDocPathInput('');
      setTitleInput('');
      setAdrStatus('proposed');
      setError(null);
    }
  }, [open, mode]);

  const nextAdrId = allocateNextAdrId(decisions);
  const previewAdrPath = `decisions/${nextAdrId}-${slugifyDocSegment(titleInput || 'decision')}.md`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'adr') {
      const cleanTitle = titleInput.trim();
      if (!cleanTitle) {
        setError('ADR title is required.');
        return;
      }
      const relativePath = `decisions/${nextAdrId}-${slugifyDocSegment(cleanTitle)}.md`;
      const content = buildNewAdrDocument({
        id: nextAdrId,
        title: cleanTitle,
        status: adrStatus,
      });

      setSubmitting(true);
      try {
        await hubApi.putDoc(projectId, relativePath, {
          content,
          expectedHash: null,
        });
        await onCreated(relativePath);
        onClose();
      } catch (err) {
        setError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Failed to create ADR.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    let relativePath = docPathInput
      .trim()
      .replace(/^\/+/, '')
      .replace(/\\/g, '/');
    if (!relativePath) {
      setError('Document path is required.');
      return;
    }
    if (!relativePath.endsWith('.md')) {
      relativePath = `${relativePath}.md`;
    }
    if (
      relativePath === 'project.md' ||
      relativePath === 'progress.md' ||
      relativePath.startsWith('tasks/') ||
      relativePath.startsWith('decisions/') ||
      relativePath.startsWith('assets/')
    ) {
      setError(
        'General docs cannot be placed inside tasks/, decisions/, assets/, or overwrite project.md/progress.md.',
      );
      return;
    }
    if (relativePath.split('/').some((seg) => !seg || seg === '.' || seg === '..' || seg.startsWith('.'))) {
      setError('Invalid document path.');
      return;
    }

    const heading =
      titleInput.trim() ||
      relativePath
        .split('/')
        .pop()
        ?.replace(/\.md$/i, '')
        .replace(/[-_]+/g, ' ') ||
      'Document';
    const content = `# ${heading}\n\n`;

    setSubmitting(true);
    try {
      await hubApi.putDoc(projectId, relativePath, {
        content,
        expectedHash: null,
      });
      await onCreated(relativePath);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to create document.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={mode === 'adr' ? 'New Architecture Decision (ADR)' : 'New Project Document'}
      subtitle={
        mode === 'adr'
          ? `Allocates ${nextAdrId} inside decisions/`
          : 'Create a Markdown file inside your project docs directory'
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {mode === 'doc' ? (
          <>
            <div>
              <label
                htmlFor="new-doc-path"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Relative Path (`.md` auto-appended)
              </label>
              <input
                id="new-doc-path"
                type="text"
                autoFocus
                data-autofocus=""
                value={docPathInput}
                onChange={(e) => setDocPathInput(e.target.value)}
                placeholder="e.g. guides/deployment.md"
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="new-doc-title"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Initial Heading (optional)
              </label>
              <input
                id="new-doc-title"
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="e.g. Deployment Runbook"
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </>
        ) : (
          <>
            <div>
              <label
                htmlFor="new-adr-title"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Decision Title
              </label>
              <input
                id="new-adr-title"
                type="text"
                autoFocus
                data-autofocus=""
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="e.g. Use SSE for live hub updates"
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                File: {previewAdrPath}
              </p>
            </div>

            <div>
              <label
                htmlFor="new-adr-status"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Status
              </label>
              <select
                id="new-adr-status"
                value={adrStatus}
                onChange={(e) => setAdrStatus(e.target.value as AdrStatus)}
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {ADR_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s[0]!.toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {error ? (
          <p role="alert" className="text-xs font-medium text-[var(--danger-fg)]">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {submitting
              ? 'Creating…'
              : mode === 'adr'
                ? `Create ${nextAdrId}`
                : 'Create Document'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
