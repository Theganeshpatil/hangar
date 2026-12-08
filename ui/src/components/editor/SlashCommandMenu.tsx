import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  forwardRef,
  type ReactNode,
} from 'react';
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table2,
  Workflow,
} from 'lucide-react';
import type { SlashCommandItem, SlashMenuState } from './slashCommandExtension';
import { useFloatingOverlayPosition } from './overlayPosition';

export interface SlashCommandMenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

interface SlashCommandMenuProps {
  state: SlashMenuState | null;
}

const ICONS: Record<string, ReactNode> = {
  paragraph: <Pilcrow className="h-3.5 w-3.5" aria-hidden="true" />,
  h1: <Heading1 className="h-3.5 w-3.5" aria-hidden="true" />,
  h2: <Heading2 className="h-3.5 w-3.5" aria-hidden="true" />,
  h3: <Heading3 className="h-3.5 w-3.5" aria-hidden="true" />,
  'bullet-list': <List className="h-3.5 w-3.5" aria-hidden="true" />,
  'ordered-list': <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />,
  'task-list': <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />,
  table: <Table2 className="h-3.5 w-3.5" aria-hidden="true" />,
  blockquote: <Quote className="h-3.5 w-3.5" aria-hidden="true" />,
  'code-block': <Code2 className="h-3.5 w-3.5" aria-hidden="true" />,
  mermaid: <Workflow className="h-3.5 w-3.5" aria-hidden="true" />,
  divider: <Minus className="h-3.5 w-3.5" aria-hidden="true" />,
  attach: <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />,
};

export const SlashCommandMenu = forwardRef<
  SlashCommandMenuHandle,
  SlashCommandMenuProps
>(function SlashCommandMenu({ state }, ref) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const isOpen = Boolean(state && state.open);
  const { top, left, placement, hasPopoverSupport } = useFloatingOverlayPosition({
    open: isOpen,
    elementRef: menuRef,
    getAnchorRect: () => state?.clientRect?.() ?? null,
    defaultSize: { width: 256, height: 256 },
    gap: 6,
    deps: [state?.query, state?.items.length, state?.clientRect],
  });

  useEffect(() => {
    setSelectedIndex(0);
  }, [state?.query, state?.items.length]);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown: (event: KeyboardEvent) => {
        if (!state || !state.open) {
          return false;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          return true;
        }
        if (state.items.length === 0) {
          return false;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % state.items.length);
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setSelectedIndex(
            (prev) => (prev - 1 + state.items.length) % state.items.length,
          );
          return true;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const chosen = state.items[selectedIndex] ?? state.items[0];
          if (chosen) {
            state.command(chosen);
          }
          return true;
        }
        return false;
      },
    }),
    [selectedIndex, state],
  );

  if (!state || !state.open) {
    return null;
  }

  const selectItem = (item: SlashCommandItem) => {
    state.command(item);
  };

  return (
    <div
      ref={menuRef}
      role="listbox"
      aria-label="Insert block"
      data-placement={placement}
      {...(hasPopoverSupport
        ? ({ popover: 'manual' } as Record<string, string>)
        : {})}
      style={{
        top: `${top}px`,
        left: `${left}px`,
        zIndex: 70,
      }}
      className="hangar-editor-popover w-64 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-lg)]"
    >
      <div className="px-2 py-1 text-[10px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
        Insert Block
      </div>
      {state.items.length === 0 ? (
        <p className="px-2 py-2 text-xs text-[var(--text-muted)]">
          No matching blocks
        </p>
      ) : (
        state.items.map((item, idx) => {
          const active = idx === selectedIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={active}
              onMouseDown={(e) => {
                e.preventDefault();
                selectItem(item);
              }}
              onMouseEnter={() => setSelectedIndex(idx)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                {ICONS[item.id] ?? <Pilcrow className="h-3.5 w-3.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium">
                  {item.label}
                </span>
                <span className="block truncate text-[10px] text-[var(--text-muted)]">
                  {item.description}
                </span>
              </span>
            </button>
          );
        })
      )}
    </div>
  );
});
