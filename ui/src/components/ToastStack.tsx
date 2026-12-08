import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'warning' | 'error';

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  durationMs: number;
}

export interface ToastApi {
  show: (options: ToastOptions) => string;
  success: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

interface ToastTimerEntry {
  timerId: number | null;
  startedAt: number | null;
  remainingMs: number;
  hovered: boolean;
  focused: boolean;
}

const NOOP_TOAST_API: ToastApi = {
  show: () => '',
  success: () => '',
  info: () => '',
  warning: () => '',
  error: () => '',
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastApi>(NOOP_TOAST_API);

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

interface ToastProviderProps {
  children: ReactNode;
  defaultDurationMs?: number;
  maxVisible?: number;
}

function getDefaultDuration(
  tone: ToastTone,
  explicitDurationMs: number | undefined,
  defaultDurationMs: number,
): number {
  if (explicitDurationMs !== undefined) {
    return Math.max(0, explicitDurationMs);
  }
  return tone === 'error' || tone === 'warning' ? 0 : defaultDurationMs;
}

function supportsManualPopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    typeof HTMLElement.prototype.showPopover === 'function'
  );
}

function announceWithAriaNotify(item: ToastItem): void {
  if (typeof document === 'undefined') {
    return;
  }
  const doc = document as Document & {
    ariaNotify?: (text: string, options?: { priority?: string }) => void;
  };
  if (typeof doc.ariaNotify !== 'function') {
    return;
  }
  const message = item.description
    ? `${item.title}. ${item.description}`
    : item.title;
  try {
    doc.ariaNotify(message, {
      priority:
        item.tone === 'error' || item.tone === 'warning' ? 'high' : 'normal',
    });
  } catch {
    // Ignore unsupported ariaNotify options
  }
}

export function ToastProvider({
  children,
  defaultDurationMs = 4000,
  maxVisible = 4,
}: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seqRef = useRef(0);
  const timersRef = useRef<Map<string, ToastTimerEntry>>(new Map());
  const stackRef = useRef<HTMLDivElement>(null);
  const toastNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const closeButtonNodesRef = useRef<Map<string, HTMLButtonElement>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const entry = timersRef.current.get(id);
    if (entry && entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
      entry.timerId = null;
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      timersRef.current.delete(id);

      const activeEl =
        typeof document !== 'undefined' ? document.activeElement : null;
      const dismissedNode = toastNodesRef.current.get(id);
      const focusInsideDismissed = Boolean(
        activeEl && dismissedNode && dismissedNode.contains(activeEl),
      );

      setToasts((prev) => {
        const idx = prev.findIndex((t) => t.id === id);
        if (idx === -1) {
          return prev;
        }
        const next = prev.filter((t) => t.id !== id);
        if (focusInsideDismissed && next.length > 0) {
          const fallbackTarget = next[Math.min(idx, next.length - 1)];
          if (fallbackTarget) {
            queueMicrotask(() => {
              closeButtonNodesRef.current.get(fallbackTarget.id)?.focus();
            });
          }
        }
        return next;
      });
    },
    [clearTimer],
  );

  const startTimerIfNeeded = useCallback(
    (id: string) => {
      const entry = timersRef.current.get(id);
      if (!entry || entry.remainingMs <= 0 || entry.hovered || entry.focused) {
        return;
      }
      if (entry.timerId !== null) {
        return;
      }
      entry.startedAt = Date.now();
      entry.timerId = window.setTimeout(() => {
        dismiss(id);
      }, entry.remainingMs);
    },
    [dismiss],
  );

  const pauseTimer = useCallback(
    (id: string) => {
      const entry = timersRef.current.get(id);
      if (!entry || entry.remainingMs <= 0) {
        return;
      }
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
        entry.timerId = null;
      }
      if (entry.startedAt !== null) {
        const elapsed = Date.now() - entry.startedAt;
        entry.remainingMs = Math.max(0, entry.remainingMs - elapsed);
        entry.startedAt = null;
      }
    },
    [],
  );

  const show = useCallback(
    (options: ToastOptions): string => {
      seqRef.current += 1;
      const id = `toast-${seqRef.current}`;
      const tone: ToastTone = options.tone ?? 'info';
      const durationMs = getDefaultDuration(
        tone,
        options.durationMs,
        defaultDurationMs,
      );

      const item: ToastItem = {
        id,
        title: options.title,
        description: options.description,
        tone,
        durationMs,
      };

      timersRef.current.set(id, {
        timerId: null,
        startedAt: null,
        remainingMs: durationMs,
        hovered: false,
        focused: false,
      });

      setToasts((prev) => {
        const next = [...prev, item];
        while (next.length > maxVisible) {
          const evictIndex = next.findIndex((candidate) => {
            const entry = timersRef.current.get(candidate.id);
            return !entry?.hovered && !entry?.focused;
          });
          const removeIndex = evictIndex === -1 ? 0 : evictIndex;
          const [removed] = next.splice(removeIndex, 1);
          if (removed) {
            clearTimer(removed.id);
            timersRef.current.delete(removed.id);
          }
        }
        return next;
      });

      startTimerIfNeeded(id);
      announceWithAriaNotify(item);
      return id;
    },
    [clearTimer, defaultDurationMs, maxVisible, startTimerIfNeeded],
  );

  const clear = useCallback(() => {
    for (const id of timersRef.current.keys()) {
      clearTimer(id);
    }
    timersRef.current.clear();
    setToasts([]);
  }, [clearTimer]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const entry of timers.values()) {
        if (entry.timerId !== null) {
          window.clearTimeout(entry.timerId);
        }
      }
      timers.clear();
    };
  }, []);

  const hasPopoverSupport = supportsManualPopover();

  useEffect(() => {
    if (!hasPopoverSupport) {
      return;
    }
    const el = stackRef.current as
      | (HTMLDivElement & {
          showPopover?: () => void;
          hidePopover?: () => void;
        })
      | null;
    if (!el) {
      return;
    }
    try {
      if (toasts.length > 0) {
        if (!el.matches(':popover-open')) {
          el.showPopover?.();
        }
      } else if (el.matches(':popover-open')) {
        el.hidePopover?.();
      }
    } catch {
      // Ignore environments where popover state cannot transition
    }
  }, [hasPopoverSupport, toasts.length]);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (title, description) =>
        show({ title, description, tone: 'success' }),
      info: (title, description) => show({ title, description, tone: 'info' }),
      warning: (title, description) =>
        show({ title, description, tone: 'warning' }),
      error: (title, description) =>
        show({ title, description, tone: 'error' }),
      dismiss,
      clear,
    }),
    [show, dismiss, clear],
  );

  const handleMouseEnter = (id: string) => {
    const entry = timersRef.current.get(id);
    if (!entry) {
      return;
    }
    entry.hovered = true;
    pauseTimer(id);
  };

  const handleMouseLeave = (id: string) => {
    const entry = timersRef.current.get(id);
    if (!entry) {
      return;
    }
    entry.hovered = false;
    startTimerIfNeeded(id);
  };

  const handleFocusCapture = (id: string) => {
    const entry = timersRef.current.get(id);
    if (!entry) {
      return;
    }
    entry.focused = true;
    pauseTimer(id);
  };

  const handleBlurCapture = (id: string, e: FocusEvent<HTMLDivElement>) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) {
      return;
    }
    const entry = timersRef.current.get(id);
    if (!entry) {
      return;
    }
    entry.focused = false;
    startTimerIfNeeded(id);
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        ref={stackRef}
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        aria-relevant="additions text"
        data-empty={toasts.length === 0 ? 'true' : 'false'}
        className="hangar-toast-stack"
        {...(hasPopoverSupport
          ? ({ popover: 'manual' } as Record<string, string>)
          : {})}
      >
        {toasts.map((item) => (
          <ToastCard
            key={item.id}
            item={item}
            onDismiss={dismiss}
            onMouseEnter={() => handleMouseEnter(item.id)}
            onMouseLeave={() => handleMouseLeave(item.id)}
            onFocusCapture={() => handleFocusCapture(item.id)}
            onBlurCapture={(e) => handleBlurCapture(item.id, e)}
            registerNode={(node) => {
              if (node) {
                toastNodesRef.current.set(item.id, node);
              } else {
                toastNodesRef.current.delete(item.id);
              }
            }}
            registerCloseButton={(node) => {
              if (node) {
                closeButtonNodesRef.current.set(item.id, node);
              } else {
                closeButtonNodesRef.current.delete(item.id);
              }
            }}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

interface ToastCardProps {
  item: ToastItem;
  onDismiss: (id: string) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocusCapture: () => void;
  onBlurCapture: (e: FocusEvent<HTMLDivElement>) => void;
  registerNode: (node: HTMLDivElement | null) => void;
  registerCloseButton: (node: HTMLButtonElement | null) => void;
}

function ToastCard({
  item,
  onDismiss,
  onMouseEnter,
  onMouseLeave,
  onFocusCapture,
  onBlurCapture,
  registerNode,
  registerCloseButton,
}: ToastCardProps) {
  const Icon =
    item.tone === 'success'
      ? CheckCircle2
      : item.tone === 'warning'
        ? AlertTriangle
        : item.tone === 'error'
          ? AlertCircle
          : Info;

  const iconColor =
    item.tone === 'success'
      ? 'text-[var(--success-fg)]'
      : item.tone === 'warning'
        ? 'text-[var(--warning-fg)]'
        : item.tone === 'error'
          ? 'text-[var(--danger-fg)]'
          : 'text-[var(--info-fg)]';

  return (
    <div
      ref={registerNode}
      role={item.tone === 'error' || item.tone === 'warning' ? 'alert' : 'status'}
      data-toast-id={item.id}
      data-tone={item.tone}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocusCapture={onFocusCapture}
      onBlurCapture={onBlurCapture}
      className="hangar-toast"
    >
      <Icon
        aria-hidden="true"
        className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[var(--text-primary)]">
          {item.title}
        </p>
        {item.description ? (
          <p className="mt-0.5 break-words text-[11px] text-[var(--text-secondary)]">
            {item.description}
          </p>
        ) : null}
      </div>
      <button
        ref={registerCloseButton}
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss notification"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
      >
        <X aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
