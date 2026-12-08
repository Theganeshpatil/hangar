import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { Check, Code2, Pencil, Workflow } from 'lucide-react';
import { MermaidDiagram } from '../MermaidDiagram';

export function CodeBlockNodeView({
  node,
  updateAttributes,
  editor,
  getPos,
  selected,
}: ReactNodeViewProps) {
  const language = String(node.attrs.language ?? '').trim();
  const isMermaid = language.toLowerCase() === 'mermaid';
  const code = node.textContent;

  const [editingMermaid, setEditingMermaid] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editingMermaid) {
      return;
    }
    const textarea = textareaRef.current;
    queueMicrotask(() => {
      textarea?.focus();
    });
    if (!textarea) {
      return;
    }
    const onNativeKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setEditingMermaid(false);
      }
    };
    textarea.addEventListener('keydown', onNativeKeyDown);
    return () => {
      textarea.removeEventListener('keydown', onNativeKeyDown);
    };
  }, [editingMermaid]);

  const updateCodeContent = (nextCode: string) => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos !== 'number') {
      return;
    }
    const start = pos + 1;
    const end = pos + 1 + node.content.size;
    const { tr } = editor.state;
    if (nextCode.length > 0) {
      tr.replaceWith(start, end, editor.state.schema.text(nextCode));
    } else if (end > start) {
      tr.delete(start, end);
    }
    editor.view.dispatch(tr);
  };

  const handleMermaidKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setEditingMermaid(false);
    }
  };

  if (isMermaid) {
    return (
      <NodeViewWrapper
        as="div"
        data-block-type="mermaid"
        className={`hangar-mermaid-block my-3 rounded-xl border transition-colors ${
          selected
            ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25'
            : 'border-[var(--border-subtle)]'
        } bg-[var(--bg-surface)]`}
      >
        <div
          contentEditable={false}
          className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-1.5"
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
            <Workflow className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Mermaid Diagram
          </span>
          {editor.isEditable ? (
            <button
              type="button"
              onClick={() => setEditingMermaid((prev) => !prev)}
              aria-label={editingMermaid ? 'Done editing Mermaid' : 'Edit Mermaid diagram'}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              {editingMermaid ? (
                <>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Done
                </>
              ) : (
                <>
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  Edit
                </>
              )}
            </button>
          ) : null}
        </div>

        <div contentEditable={false} className="p-3 space-y-3">
          {editingMermaid && editor.isEditable ? (
            <div>
              <textarea
                ref={textareaRef}
                aria-label="Mermaid diagram source"
                value={code}
                onChange={(e) => updateCodeContent(e.target.value)}
                onKeyDown={handleMermaidKeyDown}
                rows={Math.max(4, Math.min(14, code.split('\n').length + 1))}
                spellCheck={false}
                placeholder="flowchart LR&#10;  A[Start] --> B[Done]"
                className="w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 font-mono text-xs leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Live preview updates below · Press Esc or Done to collapse
              </p>
            </div>
          ) : null}

          <div
            role={editor.isEditable && !editingMermaid ? 'button' : undefined}
            tabIndex={editor.isEditable && !editingMermaid ? 0 : undefined}
            aria-label={
              editor.isEditable && !editingMermaid
                ? 'Click to edit Mermaid diagram source'
                : undefined
            }
            onClick={() => {
              if (editor.isEditable && !editingMermaid) {
                setEditingMermaid(true);
              }
            }}
            onKeyDown={(e) => {
              if (
                editor.isEditable &&
                !editingMermaid &&
                (e.key === 'Enter' || e.key === ' ')
              ) {
                e.preventDefault();
                setEditingMermaid(true);
              }
            }}
            className={
              editor.isEditable && !editingMermaid
                ? 'cursor-pointer rounded-lg transition-colors hover:bg-[var(--bg-subtle)]/40'
                : undefined
            }
          >
            {code.trim() ? (
              <MermaidDiagram code={code} />
            ) : (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                Empty Mermaid diagram. Click Edit to write diagram syntax.
              </p>
            )}
          </div>
        </div>
        <NodeViewContent className="hidden" aria-hidden="true" />
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      as="div"
      className={`hangar-code-block group relative my-3 rounded-lg border ${
        selected
          ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
          : 'border-[var(--border-subtle)]'
      } bg-[var(--bg-subtle)]`}
    >
      <div
        contentEditable={false}
        className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1 text-[11px] text-[var(--text-muted)]"
      >
        <span className="inline-flex items-center gap-1">
          <Code2 className="h-3 w-3" aria-hidden="true" />
          <span>Code</span>
        </span>
        {editor.isEditable ? (
          <input
            type="text"
            aria-label="Code block language"
            value={language}
            placeholder="plain"
            onChange={(e) =>
              updateAttributes({ language: e.target.value.trim() || null })
            }
            className="w-24 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-right font-mono text-[11px] text-[var(--text-secondary)] outline-none hover:border-[var(--border-subtle)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]"
          />
        ) : language ? (
          <span className="font-mono text-[11px]">{language}</span>
        ) : null}
      </div>
      <pre className="!my-0 !border-0 !bg-transparent px-3.5 py-2.5">
        <code className="block font-mono text-xs">
          <NodeViewContent />
        </code>
      </pre>
    </NodeViewWrapper>
  );
}
