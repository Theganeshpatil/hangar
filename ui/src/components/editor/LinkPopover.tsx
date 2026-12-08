import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, ExternalLink, Unlink, X } from 'lucide-react';
import { sanitizeMarkdownUrl } from '../../utils/sanitize';

export interface ActiveLinkState {
  href: string;
  pos: number | null;
  rect: { top: number; left: number; bottom: number };
}

interface LinkPopoverProps {
  linkState: ActiveLinkState | null;
  onApply: (nextHref: string) => void;
  onUnlink: () => void;
  onOpen: (href: string) => void;
  onClose: () => void;
}

export function LinkPopover({
  linkState,
  onApply,
  onUnlink,
  onOpen,
  onClose,
}: LinkPopoverProps) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (linkState) {
      setDraft(linkState.href);
      setError(null);
    }
  }, [linkState]);

  useEffect(() => {
    if (!linkState) {
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [linkState, onClose]);

  if (!linkState) {
    return null;
  }

  const top = Math.min(
    linkState.rect.bottom + 8,
    (typeof window !== 'undefined' ? window.innerHeight : 768) - 96,
  );
  const left = Math.max(
    12,
    Math.min(
      linkState.rect.left,
      (typeof window !== 'undefined' ? window.innerWidth : 1024) - 340,
    ),
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      onUnlink();
      onClose();
      return;
    }
    const safe = sanitizeMarkdownUrl(trimmed);
    if (!safe) {
      setError('Unsafe URL scheme blocked.');
      return;
    }
    onApply(safe);
    onClose();
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Edit link"
      style={{
        position: 'fixed',
        top: `${Math.max(12, top)}px`,
        left: `${left}px`,
        zIndex: 70,
      }}
      className="w-80 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 shadow-[var(--shadow-lg)]"
    >
      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Edit link URL"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            aria-label="Save link URL"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Close link popover"
            onClick={onClose}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        {error ? (
          <p className="text-[11px] text-[var(--danger-fg)]">{error}</p>
        ) : null}
        <div className="flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              onOpen(linkState.href);
              onClose();
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            Open link
          </button>
          <button
            type="button"
            onClick={() => {
              onUnlink();
              onClose();
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-[var(--danger-fg)] hover:bg-[var(--danger-bg)]"
          >
            <Unlink className="h-3 w-3" aria-hidden="true" />
            Unlink
          </button>
        </div>
      </form>
    </div>
  );
}
