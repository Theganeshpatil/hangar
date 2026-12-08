import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'default' | 'wide' | 'editor';
  variant?: 'modal' | 'drawer';
  headerActions?: ReactNode;
  hasUnsavedChanges?: boolean;
  confirmDiscardPrompt?: {
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
  } | null;
  children: ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  size = 'default',
  variant = 'modal',
  headerActions,
  hasUnsavedChanges,
  confirmDiscardPrompt = null,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepEditingBtnRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const discardNoticeId = useId();

  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const isDirty = Boolean(hasUnsavedChanges);
  const isConfirming = confirmingDiscard || Boolean(confirmDiscardPrompt);
  const hasUnsavedRef = useRef(isDirty);
  hasUnsavedRef.current = isDirty;

  useEffect(() => {
    if (!open || !isDirty) {
      setConfirmingDiscard(false);
    }
  }, [open, isDirty]);

  useEffect(() => {
    if (open && confirmDiscardPrompt) {
      queueMicrotask(() => {
        keepEditingBtnRef.current?.focus();
      });
    }
  }, [open, confirmDiscardPrompt]);

  const requestDismiss = useCallback(() => {
    if (hasUnsavedRef.current) {
      setConfirmingDiscard(true);
      queueMicrotask(() => {
        keepEditingBtnRef.current?.focus();
      });
      return;
    }
    dialogRef.current?.close();
  }, []);

  const handleConfirmDiscard = useCallback(() => {
    if (confirmDiscardPrompt) {
      confirmDiscardPrompt.onConfirm();
      return;
    }
    setConfirmingDiscard(false);
    dialogRef.current?.close();
  }, [confirmDiscardPrompt]);

  const handleKeepEditing = useCallback(() => {
    setConfirmingDiscard(false);
    if (confirmDiscardPrompt) {
      confirmDiscardPrompt.onCancel();
    }
  }, [confirmDiscardPrompt]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      queueMicrotask(() => {
        if (!dialog.open) {
          return;
        }
        const preferred = dialog.querySelector<HTMLElement>(
          '[data-autofocus], [autofocus]',
        );
        if (preferred && typeof preferred.focus === 'function') {
          preferred.focus();
        }
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const handleClose = () => {
      dialog.returnValue = '';
      setConfirmingDiscard(false);
      onClose();
    };

    const handleCancel = (e: Event) => {
      if (hasUnsavedRef.current) {
        e.preventDefault();
        requestDismiss();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) {
        return;
      }
      if (e.key === 'Escape' && hasUnsavedRef.current) {
        e.preventDefault();
        requestDismiss();
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('keydown', handleKeyDown);

    // Light-dismiss & dirty backdrop guard:
    // Attach when native `closedby` is unsupported OR when dirty (since `closedby="none"`
    // suppresses native backdrop clicks and we want clicks outside to prompt Keep/Discard).
    const needsPointerListener =
      isDirty ||
      (typeof HTMLDialogElement !== 'undefined' &&
        !('closedBy' in HTMLDialogElement.prototype));

    let removePointer: (() => void) | undefined;
    if (needsPointerListener) {
      const outside = (e: PointerEvent) => {
        if (
          e.target instanceof Element &&
          e.target.closest('[popover]') !== null &&
          dialog.contains(e.target)
        ) {
          return false;
        }
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) {
          requestDismiss();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      removePointer = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('keydown', handleKeyDown);
      removePointer?.();
    };
  }, [onClose, isDirty, requestDismiss]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-size={size}
      data-variant={variant}
      className="hangar-dialog"
      {...({ closedby: isDirty ? 'none' : 'any' } as Record<string, string>)}
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="min-w-0">
          <h1
            id={titleId}
            className="truncate text-base font-semibold text-[var(--text-primary)]"
          >
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
              {subtitle}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {headerActions}
          <button
            type="button"
            onClick={requestDismiss}
            aria-label="Close dialog"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      {hasUnsavedChanges !== undefined || confirmDiscardPrompt ? (
        <div className="grid border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-5 py-2.5">
          <div
            style={{ visibility: isConfirming ? 'hidden' : 'visible' }}
            aria-hidden={isConfirming}
            className="col-start-1 row-start-1 flex min-h-8 items-center justify-between gap-3 text-xs text-[var(--text-muted)]"
          >
            <span>
              {isDirty
                ? 'Unsaved changes · Cmd/Ctrl+S to save'
                : 'Cmd/Ctrl+S to save · Esc to close'}
            </span>
          </div>
          <div
            data-confirm-discard={isConfirming ? 'open' : 'closed'}
            style={{ visibility: isConfirming ? 'visible' : 'hidden' }}
            aria-hidden={!isConfirming}
            className="col-start-1 row-start-1 flex min-h-8 flex-wrap items-center justify-between gap-3"
          >
            <p
              id={discardNoticeId}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--warning-fg)]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {confirmDiscardPrompt
                  ? confirmDiscardPrompt.message
                  : 'Unsaved changes will be lost if you close.'}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-describedby={discardNoticeId}
                tabIndex={isConfirming ? 0 : -1}
                onClick={handleConfirmDiscard}
                className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--danger-fg)] transition-opacity hover:opacity-90"
              >
                Discard Changes
              </button>
              <button
                ref={keepEditingBtnRef}
                type="button"
                aria-describedby={discardNoticeId}
                tabIndex={isConfirming ? 0 : -1}
                onClick={handleKeepEditing}
                className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                Keep Editing
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
