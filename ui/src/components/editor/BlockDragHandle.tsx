import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { DragHandle } from '@tiptap/extension-drag-handle-react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Trash2,
} from 'lucide-react';
import {
  deleteTopLevelBlock,
  duplicateTopLevelBlock,
  moveTopLevelBlock,
} from './markdownCodec';

interface BlockDragHandleProps {
  editor: Editor;
}

export function BlockDragHandle({ editor }: BlockDragHandleProps) {
  const [activePos, setActivePos] = useState<number>(-1);
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const handlePointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const targetPos =
    activePos >= 0
      ? activePos
      : editor.state.selection.$from.depth >= 1
        ? editor.state.selection.$from.before(1)
        : 0;

  return (
    <DragHandle
      editor={editor}
      onNodeChange={({ pos, node }) => {
        if (node && pos >= 0) {
          setActivePos(pos);
        }
      }}
      className="hangar-drag-handle"
    >
      <div ref={containerRef} className="relative flex items-center pr-1.5">
        <button
          type="button"
          aria-label="Block actions and drag handle"
          title="Drag to reorder or click for block actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenuOpen((prev) => !prev);
          }}
          className="inline-flex h-6 w-5 cursor-grab items-center justify-center rounded text-[var(--text-muted)] opacity-75 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] hover:opacity-100 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {menuOpen ? (
          <div
            role="menu"
            aria-label="Block actions"
            className="absolute top-7 left-0 z-50 w-40 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-md)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                moveTopLevelBlock(editor, targetPos, 'up');
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <ArrowUp className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Move up
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                moveTopLevelBlock(editor, targetPos, 'down');
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <ArrowDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Move down
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                duplicateTopLevelBlock(editor, targetPos);
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Duplicate
            </button>
            <hr className="my-1 border-[var(--border-subtle)]" aria-hidden="true" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                deleteTopLevelBlock(editor, targetPos);
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs text-[var(--danger-fg)] hover:bg-[var(--danger-bg)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete block
            </button>
          </div>
        ) : null}
      </div>
    </DragHandle>
  );
}
