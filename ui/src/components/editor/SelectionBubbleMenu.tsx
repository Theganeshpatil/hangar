import { useState, type FormEvent } from 'react';
import type { Editor } from '@tiptap/core';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  Bold,
  Check,
  Code,
  Italic,
  Link,
  Strikethrough,
  Unlink,
  X,
} from 'lucide-react';
import { sanitizeMarkdownUrl } from '../../utils/sanitize';

interface SelectionBubbleMenuProps {
  editor: Editor;
}

type BlockTurnType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'blockquote';

function getCurrentTurnType(editor: Editor): BlockTurnType {
  if (editor.isActive('heading', { level: 1 })) return 'h1';
  if (editor.isActive('heading', { level: 2 })) return 'h2';
  if (editor.isActive('heading', { level: 3 })) return 'h3';
  if (editor.isActive('taskList')) return 'taskList';
  if (editor.isActive('bulletList')) return 'bulletList';
  if (editor.isActive('orderedList')) return 'orderedList';
  if (editor.isActive('blockquote')) return 'blockquote';
  return 'paragraph';
}

export function SelectionBubbleMenu({ editor }: SelectionBubbleMenuProps) {
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const openLinkEditor = () => {
    const existingHref = String(editor.getAttributes('link').href ?? '');
    setLinkUrl(existingHref);
    setLinkError(null);
    setLinkInputOpen(true);
  };

  const handleApplyLink = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkInputOpen(false);
      return;
    }
    const safe = sanitizeMarkdownUrl(trimmed);
    if (!safe) {
      setLinkError('Unsafe URL scheme blocked.');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: safe }).run();
    setLinkInputOpen(false);
  };

  const handleTurnInto = (target: BlockTurnType) => {
    const chain = editor.chain().focus();
    switch (target) {
      case 'paragraph':
        chain.setParagraph().run();
        break;
      case 'h1':
        chain.setHeading({ level: 1 }).run();
        break;
      case 'h2':
        chain.setHeading({ level: 2 }).run();
        break;
      case 'h3':
        chain.setHeading({ level: 3 }).run();
        break;
      case 'bulletList':
        chain.toggleBulletList().run();
        break;
      case 'orderedList':
        chain.toggleOrderedList().run();
        break;
      case 'taskList':
        chain.toggleTaskList().run();
        break;
      case 'blockquote':
        chain.toggleBlockquote().run();
        break;
    }
  };

  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor: ed, state }) => {
        if (!ed.isEditable) {
          return false;
        }
        if (state.selection.empty) {
          return false;
        }
        if (ed.isActive('codeBlock') || ed.isActive('image')) {
          return false;
        }
        return true;
      }}
    >
      <div
        role="toolbar"
        aria-label="Inline formatting"
        className="hangar-toolbar flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-md)]"
      >
        {linkInputOpen ? (
          <form
            onSubmit={handleApplyLink}
            className="flex flex-wrap items-center gap-1 px-1"
          >
            <input
              type="text"
              aria-label="Link URL"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(null);
              }}
              placeholder="https:// or ../docs/file.md"
              autoFocus
              className="w-48 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              aria-label="Apply link"
              className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-text)]"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Cancel link edit"
              onClick={() => setLinkInputOpen(false)}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
            {linkError ? (
              <span className="text-[10px] text-[var(--danger-fg)]">
                {linkError}
              </span>
            ) : null}
          </form>
        ) : (
          <>
            <select
              aria-label="Turn block into"
              value={getCurrentTurnType(editor)}
              onChange={(e) => handleTurnInto(e.target.value as BlockTurnType)}
              className="mr-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="paragraph">Text</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="bulletList">Bullet list</option>
              <option value="orderedList">Numbered list</option>
              <option value="taskList">Checklist</option>
              <option value="blockquote">Quote</option>
            </select>

            <span
              role="separator"
              aria-orientation="vertical"
              className="mx-0.5 h-4 border-l border-[var(--border-subtle)]"
            />

            <button
              type="button"
              aria-label="Bold"
              aria-pressed={editor.isActive('bold')}
              onClick={() => editor.chain().focus().toggleBold().run()}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Bold className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Italic"
              aria-pressed={editor.isActive('italic')}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Italic className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Strikethrough"
              aria-pressed={editor.isActive('strike')}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Strikethrough className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Inline code"
              aria-pressed={editor.isActive('code')}
              onClick={() => editor.chain().focus().toggleCode().run()}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Code className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Link"
              aria-pressed={editor.isActive('link')}
              onClick={openLinkEditor}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Link className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {editor.isActive('link') ? (
              <button
                type="button"
                aria-label="Remove link"
                onClick={() =>
                  editor.chain().focus().extendMarkRange('link').unsetLink().run()
                }
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--danger-fg)]"
              >
                <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </div>
    </BubbleMenu>
  );
}
