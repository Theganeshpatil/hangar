import type { HandoffProjectContext } from '../types/hub';

function trimTrailingSlashes(p: string): string {
  return p.replace(/\/+$/, '');
}

/**
 * Computes the mode-appropriate task file path to paste into an AI coding agent prompt:
 * - `in-repo`: repo-relative path (e.g. `docs/tasks/T-NNN-slug.md`)
 * - `shadow-symlink`: `.hangar/tasks/T-NNN-slug.md`
 * - `shadow`: canonical absolute path inside `~/.hangar/shadow/.../tasks/T-NNN-slug.md`
 */
export function resolveTaskHandoffPath(
  project: HandoffProjectContext,
  task: { relativePath: string },
): string {
  const rel = task.relativePath.replace(/^\/+/, '');

  if (project.mode === 'shadow-symlink') {
    return `.hangar/${rel}`;
  }

  if (project.mode === 'shadow') {
    return `${trimTrailingSlashes(project.canonicalDocsPath)}/${rel}`;
  }

  const repoRoot = trimTrailingSlashes(project.repoPath);
  const docsRoot = trimTrailingSlashes(
    project.docsPath || project.canonicalDocsPath,
  );
  if (repoRoot && docsRoot.startsWith(`${repoRoot}/`)) {
    const docsPrefix = docsRoot.slice(repoRoot.length + 1);
    return `${docsPrefix}/${rel}`;
  }

  return `docs/${rel}`;
}

/**
 * Generates the exact 1-Click Agent Handoff prompt instructing the agent to read
 * the mode-accurate task spec, confirm open design choices before coding if sparse,
 * implement it, verify criteria, fill Implementation Notes, and run `hangar done T-NNN`.
 */
export function buildAgentHandoffPrompt(
  project: HandoffProjectContext,
  task: { id: string; relativePath: string },
): string {
  const taskPath = resolveTaskHandoffPath(project, task);
  return `Read ${taskPath}. If the spec is sparse or has open design choices, confirm them with me first and update the spec before coding; then implement, verify acceptance criteria, fill Implementation Notes, and run hangar done ${task.id}.`;
}

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText =
    'position:fixed;inset-block-start:0;inset-inline-start:0;opacity:0;pointer-events:none';
  document.body.append(field);
  field.select();
  try {
    return typeof document.execCommand === 'function'
      ? document.execCommand('copy')
      : false;
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

/**
 * Copies text via Async Clipboard API with a focus-restoring execCommand fallback
 * when clipboard permission or secure-context access is unavailable.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) {
    return false;
  }
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacyCopy fallback below.
  }

  return legacyCopy(text);
}
