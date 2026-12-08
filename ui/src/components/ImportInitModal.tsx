import { useState, type FormEvent } from 'react';
import { FolderGit2, FolderPlus } from 'lucide-react';
import { ApiError, hubApi } from '../api/client';
import type { ProjectSummary, StorageMode } from '../types/hub';
import { ModalDialog } from './ModalDialog';

interface ImportInitModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (project: ProjectSummary) => void;
}

type ModalMode = 'import' | 'init';

const STORAGE_MODES: Array<{
  value: StorageMode;
  label: string;
  description: string;
}> = [
  {
    value: 'in-repo',
    label: 'in-repo',
    description: 'Stores specs inside <repo>/docs/ and commits with code.',
  },
  {
    value: 'shadow-symlink',
    label: 'shadow-symlink',
    description:
      'Canonical files in ~/.hangar/shadow/<id>, symlinked at .hangar (git-excluded).',
  },
  {
    value: 'shadow',
    label: 'shadow',
    description: 'Private specs in ~/.hangar/shadow/<id>; zero files in repo.',
  },
];

export function ImportInitModal({
  open,
  onClose,
  onSuccess,
}: ImportInitModalProps) {
  const [actionMode, setActionMode] = useState<ModalMode>('import');
  const [repoPath, setRepoPath] = useState('');
  const [storageMode, setStorageMode] = useState<StorageMode>('in-repo');
  const [name, setName] = useState('');
  const [slugId, setSlugId] = useState('');
  const [docsPath, setDocsPath] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setRepoPath('');
    setName('');
    setSlugId('');
    setDocsPath('');
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedPath = repoPath.trim();
    if (!trimmedPath) {
      setError('Repository folder path is required.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const project =
        actionMode === 'import'
          ? await hubApi.importProject({
              path: trimmedPath,
              mode: storageMode,
              id: slugId.trim() || undefined,
              name: name.trim() || undefined,
              docsPath: docsPath.trim() || undefined,
            })
          : await hubApi.initProject({
              path: trimmedPath,
              mode: storageMode,
              id: slugId.trim() || undefined,
              name: name.trim() || undefined,
            });
      resetForm();
      onSuccess(project);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to register project.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Import or Initialize Project"
      subtitle="Register an existing Hangar folder or scaffold a new local repository"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div
          role="tablist"
          aria-label="Project registration mode"
          className="grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={actionMode === 'import'}
            onClick={() => {
              setActionMode('import');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              actionMode === 'import'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FolderGit2 className="h-3.5 w-3.5" />
            Import Existing
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={actionMode === 'init'}
            onClick={() => {
              setActionMode('init');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              actionMode === 'init'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Initialize New
          </button>
        </div>

        <div>
          <label
            htmlFor="project-folder-path"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Repository Folder Path *
          </label>
          <input
            id="project-folder-path"
            type="text"
            autoFocus
            data-autofocus=""
            required
            value={repoPath}
            onChange={(e) => setRepoPath(e.target.value)}
            placeholder="/Users/you/code/my-repo"
            className="mt-1.5 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-[var(--text-secondary)]">
            Storage Mode
          </legend>
          <div className="grid gap-2">
            {STORAGE_MODES.map((option) => {
              const selected = storageMode === option.value;
              return (
                <label
                  key={option.value}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="storage-mode"
                    value={option.value}
                    checked={selected}
                    onChange={() => setStorageMode(option.value)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="block font-mono text-xs font-semibold text-[var(--text-primary)]">
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                      {option.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="project-display-name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Display Name (optional)
            </label>
            <input
              id="project-display-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Project"
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label
              htmlFor="project-slug-id"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Project Slug ID (optional)
            </label>
            <input
              id="project-slug-id"
              type="text"
              value={slugId}
              onChange={(e) => setSlugId(e.target.value)}
              placeholder="my-project"
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {actionMode === 'import' ? (
          <div>
            <label
              htmlFor="project-docs-override"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Custom docsPath Override (optional)
            </label>
            <input
              id="project-docs-override"
              type="text"
              value={docsPath}
              onChange={(e) => setDocsPath(e.target.value)}
              placeholder="Auto-detected from .hangar/ or docs/"
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-[var(--danger-fg)]/30 bg-[var(--danger-bg)] px-3 py-2 text-xs font-medium text-[var(--danger-fg)]"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {submitting
              ? actionMode === 'import'
                ? 'Importing…'
                : 'Initializing…'
              : actionMode === 'import'
                ? 'Import Project'
                : 'Initialize Project'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
