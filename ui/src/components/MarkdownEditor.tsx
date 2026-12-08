import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  Bold,
  CheckSquare,
  Code,
  Columns2,
  Copy,
  Eye,
  FileCode2,
  Heading2,
  ImagePlus,
  Italic,
  Link,
  Pencil,
  RefreshCw,
  Save,
  Workflow,
} from 'lucide-react';
import { ApiError, hubApi } from '../api/client';
import type { EditorViewMode } from '../types/hub';
import { splitFrontmatter } from '../utils/frontmatter';
import { copyTextToClipboard } from '../utils/handoff';
import {
  getEditorViewModePreference,
  setEditorViewModePreference,
} from '../utils/preferences';
import { MarkdownView } from './MarkdownView';
import { useToast } from './ToastStack';

interface MarkdownEditorProps {
  projectId: string;
  docPath: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSave?: () => void | Promise<void>;
  saving?: boolean;
  isDirty?: boolean;
  readOnly?: boolean;
  readOnlyBanner?: ReactNode;
  defaultViewMode?: EditorViewMode;
  rawYamlSupported?: boolean;
  rawYamlMode?: boolean;
  onToggleRawYaml?: () => void;
  saveError?: string | null;
  conflictMessage?: string | null;
  onReloadFromDisk?: () => void | Promise<void>;
  externalUpdateNotice?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  minHeightClass?: string;
  onNavigateRelative?: (href: string) => boolean;
}

const MIME_EXT_MAP: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
};

function formatAssetTimestamp(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

function normalizePastedFile(file: File): File {
  const rawName = (file.name || '').trim();
  const lower = rawName.toLowerCase();
  const isGeneric =
    !rawName ||
    lower === 'image.png' ||
    lower === 'image.jpg' ||
    lower === 'image.jpeg' ||
    lower === 'blob';

  if (!isGeneric) {
    return file;
  }

  const normalizedMime = (file.type || '')
    .toLowerCase()
    .split(';')[0]
    ?.trim();
  const extFromMime = normalizedMime ? MIME_EXT_MAP[normalizedMime] : undefined;
  const dotIdx = rawName.lastIndexOf('.');
  const extFromName = dotIdx > 0 ? rawName.slice(dotIdx).toLowerCase() : '';
  const ext = extFromMime ?? (extFromName || '.png');
  const syntheticName = `${formatAssetTimestamp()}-pasted${ext}`;

  return new File([file], syntheticName, {
    type: file.type || 'image/png',
  });
}

function collectClipboardAssetFiles(data: DataTransfer | null): File[] {
  if (!data) {
    return [];
  }
  const files: File[] = [];
  if (data.items && data.items.length > 0) {
    for (const item of Array.from(data.items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f && (f.type.startsWith('image/') || f.type === 'application/pdf')) {
          files.push(f);
        }
      }
    }
  }
  if (files.length === 0 && data.files && data.files.length > 0) {
    for (const f of Array.from(data.files)) {
      if (
        f.type.startsWith('image/') ||
        f.type === 'application/pdf' ||
        /\.(png|jpe?g|gif|webp|svg|pdf)$/i.test(f.name)
      ) {
        files.push(f);
      }
    }
  }
  return files;
}

function buildAssetMarkdownSnippet(fileName: string, markdownPath: string, mimeType: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  const label = stem || 'attachment';
  if (mimeType === 'application/pdf' || markdownPath.toLowerCase().endsWith('.pdf')) {
    return `[${label}](${markdownPath})`;
  }
  return `![${label}](${markdownPath})`;
}

export function MarkdownEditor({
  projectId,
  docPath,
  value,
  onChange,
  onSave,
  saving = false,
  isDirty = false,
  readOnly = false,
  readOnlyBanner,
  defaultViewMode = 'split',
  rawYamlSupported = false,
  rawYamlMode = false,
  onToggleRawYaml,
  saveError = null,
  conflictMessage = null,
  onReloadFromDisk,
  externalUpdateNotice = false,
  placeholder = 'Write Markdown here… Paste or drag-and-drop images to attach.',
  ariaLabel = 'Markdown editor',
  minHeightClass = 'min-h-[340px]',
  onNavigateRelative,
}: MarkdownEditorProps) {
  const toast = useToast();
  const [viewMode, setViewMode] = useState<EditorViewMode>(
    () => getEditorViewModePreference() ?? defaultViewMode,
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const [draftCopied, setDraftCopied] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const previewId = useId();

  const handleSelectViewMode = (next: EditorViewMode) => {
    setViewMode(next);
    setEditorViewModePreference(next);
  };

  useEffect(() => {
    if (getEditorViewModePreference() === null) {
      setViewMode(defaultViewMode);
    }
  }, [defaultViewMode]);

  const prevRawYamlModeRef = useRef(rawYamlMode);
  useEffect(() => {
    const wasRaw = prevRawYamlModeRef.current;
    prevRawYamlModeRef.current = rawYamlMode;
    if (!wasRaw && rawYamlMode && viewMode === 'preview') {
      setViewMode('edit');
    }
  }, [rawYamlMode, viewMode]);

  // Roving tabindex fallback for toolbar when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || typeof HTMLElement === 'undefined' || 'focusGroup' in HTMLElement.prototype) {
      return;
    }

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button[type="button"]'));

    const initTabStops = () => {
      const items = getItems();
      items.forEach((btn, idx) => {
        btn.tabIndex = idx === 0 ? 0 : -1;
      });
    };
    initTabStops();

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLButtonElement)) {
        return;
      }
      const items = getItems();
      if (!items.includes(target)) {
        return;
      }
      for (const btn of items) {
        btn.tabIndex = btn === target ? 0 : -1;
      }
    };

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const items = getItems();
      if (items.length === 0) {
        return;
      }
      const current = document.activeElement;
      const idx =
        current instanceof HTMLButtonElement ? items.indexOf(current) : -1;
      if (idx === -1) {
        return;
      }

      const rtl = getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight') {
        nextIdx = (idx + (rtl ? -1 : 1) + items.length) % items.length;
      } else if (e.key === 'ArrowLeft') {
        nextIdx = (idx + (rtl ? 1 : -1) + items.length) % items.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = items.length - 1;
      }

      if (nextIdx !== null) {
        e.preventDefault();
        const target = items[nextIdx];
        if (target) {
          for (const btn of items) {
            btn.tabIndex = btn === target ? 0 : -1;
          }
          target.focus();
        }
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [readOnly, rawYamlSupported, onSave]);

  const insertAtCursor = useCallback(
    (snippet: string, selectStartOffset?: number, selectEndOffset?: number) => {
      const current = valueRef.current;
      const el = textareaRef.current;
      const start = el ? (el.selectionStart ?? current.length) : current.length;
      const end = el ? (el.selectionEnd ?? start) : start;

      const next = current.slice(0, start) + snippet + current.slice(end);
      valueRef.current = next;
      onChange(next);

      requestAnimationFrame(() => {
        const target = textareaRef.current;
        if (!target) {
          return;
        }
        const nextStart =
          selectStartOffset !== undefined ? start + selectStartOffset : start + snippet.length;
        const nextEnd =
          selectEndOffset !== undefined ? start + selectEndOffset : nextStart;
        target.focus();
        target.setSelectionRange(nextStart, nextEnd);
      });
    },
    [onChange],
  );

  const wrapSelection = useCallback(
    (prefix: string, suffix: string, fallbackText: string) => {
      const current = valueRef.current;
      const el = textareaRef.current;
      const start = el ? (el.selectionStart ?? current.length) : current.length;
      const end = el ? (el.selectionEnd ?? start) : start;
      const selected = current.slice(start, end) || fallbackText;
      const snippet = `${prefix}${selected}${suffix}`;
      insertAtCursor(snippet, prefix.length, prefix.length + selected.length);
    },
    [insertAtCursor],
  );

  const uploadAndInsertFiles = useCallback(
    async (files: File[]) => {
      if (readOnly || files.length === 0) {
        return;
      }
      setUploading(true);
      setUploadError(null);
      setStatusAnnouncement('Uploading attachment…');

      try {
        const snippets: string[] = [];
        for (const rawFile of files) {
          const uploadFile = normalizePastedFile(rawFile);
          const res = await hubApi.uploadAsset(projectId, uploadFile, docPath);
          snippets.push(
            buildAssetMarkdownSnippet(res.fileName, res.markdownPath, res.mimeType),
          );
        }
        const joined = snippets.join('\n');
        insertAtCursor(joined);
        setStatusAnnouncement(
          files.length === 1
            ? 'Attachment uploaded and inserted.'
            : `${files.length} attachments uploaded.`,
        );
      } catch (err) {
        const msg =
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Failed to upload attachment.';
        setUploadError(msg);
        setStatusAnnouncement(`Upload failed: ${msg}`);
      } finally {
        setUploading(false);
      }
    },
    [docPath, insertAtCursor, projectId, readOnly],
  );

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) {
      return;
    }
    const files = collectClipboardAssetFiles(e.clipboardData);
    if (files.length > 0) {
      e.preventDefault();
      void uploadAndInsertFiles(files);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (readOnly) {
      return;
    }
    if (
      e.dataTransfer.types.includes('Files') ||
      e.dataTransfer.files.length > 0
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dragOver) {
        setDragOver(true);
      }
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    setDragOver(false);
    if (readOnly) {
      return;
    }
    const files = collectClipboardAssetFiles(e.dataTransfer);
    if (files.length > 0) {
      e.preventDefault();
      void uploadAndInsertFiles(files);
    }
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!readOnly && onSave && !saving) {
        void onSave();
      }
      return;
    }

    if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      insertAtCursor('  ');
    }
  };

  const handleCopyDraft = async () => {
    const ok = await copyTextToClipboard(value);
    setDraftCopied(ok);
    setStatusAnnouncement(ok ? 'Draft copied to clipboard.' : 'Copy failed.');
    if (ok) {
      toast.info('Copied draft to clipboard');
    } else {
      toast.error('Failed to copy draft');
    }
    window.setTimeout(() => setDraftCopied(false), 2000);
  };

  const effectiveViewMode: EditorViewMode = readOnly ? 'preview' : viewMode;
  const previewContent = rawYamlMode
    ? (splitFrontmatter(value)?.body ?? value)
    : value;

  return (
    <div className="space-y-3">
      {readOnlyBanner}

      {conflictMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--danger-fg)]/40 bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger-fg)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{conflictMessage}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyDraft()}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Copy className="h-3.5 w-3.5" />
              {draftCopied ? 'Copied Draft' : 'Copy My Draft'}
            </button>
            {onReloadFromDisk ? (
              <button
                type="button"
                onClick={() => void onReloadFromDisk()}
                className="inline-flex items-center gap-1 rounded-md bg-[var(--danger-fg)] px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload Latest from Disk
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!conflictMessage && externalUpdateNotice ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--warning-fg)]/40 bg-[var(--warning-bg)] px-3.5 py-2 text-xs text-[var(--warning-fg)]"
        >
          <span>
            This file changed on disk while you have unsaved edits. Your draft is preserved.
          </span>
          {onReloadFromDisk ? (
            <button
              type="button"
              onClick={() => void onReloadFromDisk()}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload Latest
            </button>
          ) : null}
        </div>
      ) : null}

      {saveError && !conflictMessage ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--danger-fg)]/35 bg-[var(--danger-bg)] px-3.5 py-2 text-xs font-medium text-[var(--danger-fg)]"
        >
          {saveError}
        </div>
      ) : null}

      {uploadError ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--danger-fg)]/35 bg-[var(--danger-bg)] px-3.5 py-2 text-xs font-medium text-[var(--danger-fg)]"
        >
          Upload error: {uploadError}
        </div>
      ) : null}

      {!readOnly ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5">
          <div
            ref={toolbarRef}
            role="toolbar"
            aria-label="Markdown editor controls"
            aria-controls={previewId}
            {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
            className="hangar-toolbar flex flex-wrap items-center gap-1"
          >
            <div
              role="group"
              aria-label="View mode"
              className="flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'edit'}
                onClick={() => handleSelectViewMode('edit')}
                className="inline-flex min-h-6 min-w-6 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium"
              >
                <Pencil aria-hidden="true" className="h-3 w-3" />
                Edit
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'split'}
                onClick={() => handleSelectViewMode('split')}
                className="inline-flex min-h-6 min-w-6 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium"
              >
                <Columns2 aria-hidden="true" className="h-3 w-3" />
                Split
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'preview'}
                onClick={() => handleSelectViewMode('preview')}
                className="inline-flex min-h-6 min-w-6 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium"
              >
                <Eye aria-hidden="true" className="h-3 w-3" />
                Preview
              </button>
            </div>

            {effectiveViewMode !== 'preview' ? (
              <>
                <span
                  role="separator"
                  aria-orientation="vertical"
                  className="mx-1 h-4 border-l border-[var(--border-strong)]"
                />
                <div
                  role="group"
                  aria-label="Formatting"
                  className="flex flex-wrap items-center gap-0.5"
                >
                  <button
                    type="button"
                    aria-label="Heading"
                    title="Insert Heading (## )"
                    onClick={() => insertAtCursor('\n## Heading\n', 4, 11)}
                    className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Heading2 aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Bold"
                    title="Bold"
                    onClick={() => wrapSelection('**', '**', 'bold text')}
                    className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Bold aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Italic"
                    title="Italic"
                    onClick={() => wrapSelection('*', '*', 'italic text')}
                    className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Italic aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Inline code"
                    title="Inline code"
                    onClick={() => wrapSelection('`', '`', 'code')}
                    className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Code aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Checklist item"
                    title="Insert checklist item"
                    onClick={() => insertAtCursor('\n- [ ] ')}
                    className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <CheckSquare aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Insert link"
                    title="Insert link"
                    onClick={() => wrapSelection('[', '](https://)', 'link text')}
                    className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Link aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Insert Mermaid diagram"
                    title="Insert Mermaid diagram"
                    onClick={() =>
                      insertAtCursor(
                        '\n```mermaid\nflowchart LR\n  A[Start] --> B[Done]\n```\n',
                      )
                    }
                    className="inline-flex min-h-6 min-w-6 items-center justify-center rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Workflow aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Attach image or PDF"
                    title="Upload image or PDF into assets/"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-6 min-w-6 items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {uploading ? 'Uploading…' : 'Attach'}
                    </span>
                  </button>
                </div>
              </>
            ) : null}

            {rawYamlSupported && onToggleRawYaml ? (
              <>
                <span
                  role="separator"
                  aria-orientation="vertical"
                  className="mx-1 h-4 border-l border-[var(--border-strong)]"
                />
                <button
                  type="button"
                  aria-pressed={rawYamlMode}
                  onClick={onToggleRawYaml}
                  className="inline-flex min-h-6 min-w-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium"
                >
                  <FileCode2 aria-hidden="true" className="h-3 w-3" />
                  Raw YAML
                </button>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {isDirty ? (
              <span className="text-[11px] font-medium text-[var(--warning-fg)]">
                Unsaved changes
              </span>
            ) : null}
            {onSave ? (
              <button
                type="button"
                aria-disabled={saving || !isDirty}
                onClick={() => {
                  if (!saving && isDirty) {
                    void onSave();
                  }
                }}
                className="inline-flex min-h-7 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              >
                <Save aria-hidden="true" className="h-3.5 w-3.5" />
                {saving ? 'Saving…' : 'Save'}
              </button>
            ) : null}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (selected.length > 0) {
                void uploadAndInsertFiles(selected);
              }
            }}
          />
        </div>
      ) : null}

      <p role="status" className="sr-only">
        {statusAnnouncement}
      </p>

      <div
        className={
          effectiveViewMode === 'split'
            ? 'grid gap-3 lg:grid-cols-2'
            : 'grid grid-cols-1'
        }
      >
        {effectiveViewMode !== 'preview' ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`relative flex flex-col rounded-xl border transition-colors ${
              dragOver
                ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30'
                : 'border-[var(--border-subtle)]'
            } bg-[var(--bg-canvas)]`}
          >
            <textarea
              ref={textareaRef}
              aria-label={ariaLabel}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={handleTextareaKeyDown}
              placeholder={placeholder}
              spellCheck={false}
              className={`${minHeightClass} w-full flex-1 resize-y rounded-xl bg-transparent p-3.5 font-mono text-xs leading-relaxed text-[var(--text-primary)] outline-none`}
            />
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
              <span>
                {uploading
                  ? 'Uploading image to assets/…'
                  : 'Paste or drag-and-drop images to attach'}
              </span>
              <span>Cmd/Ctrl+S to save</span>
            </div>
          </div>
        ) : null}

        {effectiveViewMode !== 'edit' ? (
          <div
            id={previewId}
            aria-label="Markdown preview"
            className={`${minHeightClass} overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:p-5`}
          >
            {previewContent.trim() ? (
              <MarkdownView
                projectId={projectId}
                content={previewContent}
                onNavigateRelative={onNavigateRelative}
              />
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                Nothing to preview yet.
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
