import type { Editor } from '@tiptap/core';
import { Columns2, Minus, Plus, Rows2, Trash2 } from 'lucide-react';

interface TableControlsBarProps {
  editor: Editor;
  visible: boolean;
}

export function TableControlsBar({ editor, visible }: TableControlsBarProps) {
  if (!visible) {
    return null;
  }

  return (
    <div
      role="toolbar"
      aria-label="Table controls"
      className="flex flex-wrap items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 px-3 py-1.5 text-[11px]"
    >
      <span className="mr-1 font-semibold text-[var(--text-muted)]">Table</span>
      <button
        type="button"
        onClick={() => editor.chain().focus().addRowAfter().run()}
        className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
        <Rows2 className="h-3 w-3" aria-hidden="true" />
        Row
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteRow().run()}
        className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
      >
        <Minus className="h-3 w-3" aria-hidden="true" />
        Row
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().addColumnAfter().run()}
        className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
        <Columns2 className="h-3 w-3" aria-hidden="true" />
        Col
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteColumn().run()}
        className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
      >
        <Minus className="h-3 w-3" aria-hidden="true" />
        Col
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteTable().run()}
        className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-medium text-[var(--danger-fg)] hover:bg-[var(--danger-bg)]"
      >
        <Trash2 className="h-3 w-3" aria-hidden="true" />
        Delete Table
      </button>
    </div>
  );
}
