import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { AlertCircle, Check, ClipboardCopy } from 'lucide-react';
import type { HandoffProjectContext } from '../types/hub';
import {
  buildAgentHandoffPrompt,
  copyTextToClipboard,
} from '../utils/handoff';
import { useToast } from './ToastStack';

interface CopyHandoffButtonProps {
  project: HandoffProjectContext;
  task: { id: string; relativePath: string };
  variant?: 'compact' | 'labeled';
  className?: string;
}

let lastAnnouncedCopyStatus = '';

export function CopyHandoffButton({
  project,
  task,
  variant = 'compact',
  className = '',
}: CopyHandoffButtonProps) {
  const toast = useToast();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  const [liveMessage, setLiveMessage] = useState('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const promptText = buildAgentHandoffPrompt(project, task);

  const handleCopy = async (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const ok = await copyTextToClipboard(promptText);
    setCopyState(ok ? 'copied' : 'failed');
    if (ok) {
      toast.info(`Copied handoff for ${task.id}`);
    } else {
      toast.error(`Failed to copy handoff for ${task.id}`);
    }

    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastAnnouncedCopyStatus) {
      message += '\u00A0';
    }
    lastAnnouncedCopyStatus = message;
    setLiveMessage(message);

    timerRef.current = window.setTimeout(() => {
      setCopyState('idle');
      setLiveMessage('');
      timerRef.current = null;
    }, 2000);
  };

  const buttonLabel =
    variant === 'labeled'
      ? copyState === 'copied'
        ? 'Copied Handoff'
        : copyState === 'failed'
          ? 'Copy Failed'
          : 'Copy Agent Handoff'
      : undefined;

  return (
    <span className={`hangar-copy-wrap ${className}`}>
      <button
        type="button"
        onClick={(e) => void handleCopy(e)}
        aria-label={
          variant === 'compact'
            ? `Copy agent handoff prompt for ${task.id}`
            : undefined
        }
        title={`Copy agent handoff: ${promptText}`}
        data-copied={copyState === 'copied' ? '' : undefined}
        data-failed={copyState === 'failed' ? '' : undefined}
        className={
          variant === 'labeled'
            ? 'hangar-copy-btn inline-flex min-h-7 min-w-6 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]'
            : 'hangar-copy-btn inline-flex min-h-6 min-w-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]'
        }
      >
        {copyState === 'copied' ? (
          <Check
            aria-hidden="true"
            className="h-3.5 w-3.5 text-[var(--success-fg)]"
          />
        ) : copyState === 'failed' ? (
          <AlertCircle
            aria-hidden="true"
            className="h-3.5 w-3.5 text-[var(--danger-fg)]"
          />
        ) : (
          <ClipboardCopy aria-hidden="true" className="h-3.5 w-3.5" />
        )}
        {buttonLabel ? <span>{buttonLabel}</span> : null}
      </button>
      <span
        role="status"
        className={`hangar-copy-tip ${liveMessage ? 'is-visible' : ''} ${
          copyState === 'failed' ? 'is-error' : ''
        }`}
      >
        {liveMessage}
      </span>
    </span>
  );
}
