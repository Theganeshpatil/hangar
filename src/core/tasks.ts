import fs from 'node:fs/promises';
import path from 'node:path';
import { readFrontmatterOnly } from './frontmatter.js';
import type { TaskStatus } from './schemas.js';

export type TaskEditState = 'editable' | 'soft_locked' | 'archived_readonly';

/**
 * Converts a task title into a lowercase URL-safe slug capped at `maxLength` chars.
 */
export function slugifyTitle(title: string, maxLength = 48): string {
  const normalized = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const clipped = normalized.slice(0, maxLength).replace(/-+$/g, '');
  return clipped.length > 0 ? clipped : 'task';
}

/** Formats a positive task number as `T-NNN` (minimum 3 digits, zero-padded). */
export function formatTaskId(num: number): string {
  if (!Number.isInteger(num) || num < 1) {
    throw new RangeError(`Task number must be a positive integer, got ${num}`);
  }
  return `T-${String(num).padStart(3, '0')}`;
}

/** Builds a canonical task filename `T-NNN-<slug>.md`. */
export function buildTaskFilename(id: string, title: string): string {
  return `${id}-${slugifyTitle(title)}.md`;
}

async function scanTaskDirMaxId(dirPath: string): Promise<number> {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return 0;
    }
    throw err;
  }

  let maxId = 0;
  for (const entry of entries) {
    if (entry.name.startsWith('.') || !entry.isFile() || !entry.name.endsWith('.md')) {
      continue;
    }

    const fileMatch = /^T-(\d+)(?:-|\.)/i.exec(entry.name);
    if (fileMatch?.[1]) {
      const n = Number.parseInt(fileMatch[1], 10);
      if (n > maxId) {
        maxId = n;
      }
    }

    try {
      const { data } = await readFrontmatterOnly(path.join(dirPath, entry.name));
      if (typeof data.id === 'string') {
        const idMatch = /^T-(\d+)$/.exec(data.id.trim());
        if (idMatch?.[1]) {
          const n = Number.parseInt(idMatch[1], 10);
          if (n > maxId) {
            maxId = n;
          }
        }
      }
    } catch {
      // Ignore malformed frontmatter during ID allocation so one broken file doesn't block creation.
    }
  }

  return maxId;
}

/**
 * Deterministically allocates the next `T-NNN` task ID by scanning filenames and
 * frontmatter `id` fields across both `<docsPath>/tasks/` and `<docsPath>/tasks/archive/`.
 */
export async function allocateNextTaskId(docsPath: string): Promise<string> {
  const activeMax = await scanTaskDirMaxId(path.join(docsPath, 'tasks'));
  const archiveMax = await scanTaskDirMaxId(
    path.join(docsPath, 'tasks', 'archive'),
  );
  return formatTaskId(Math.max(activeMax, archiveMax) + 1);
}

/**
 * Classifies UI edit ownership for a task:
 * - `archived_readonly`: `done` or explicitly archived
 * - `soft_locked`: `in_progress` (agent-owned, requires explicit Unlock override)
 * - `editable`: `not_started` or `blocked`
 */
export function getTaskEditState(task: {
  status: TaskStatus;
  archived?: boolean;
}): TaskEditState {
  if (task.archived === true || task.status === 'done') {
    return 'archived_readonly';
  }
  if (task.status === 'in_progress') {
    return 'soft_locked';
  }
  return 'editable';
}

/**
 * Rewrites relative Markdown asset links when moving a task between `tasks/`
 * (`../assets/`) and `tasks/archive/` (`../../assets/`).
 */
export function rewriteAssetLinks(
  markdown: string,
  direction: 'to-archive' | 'from-archive',
): string {
  if (direction === 'to-archive') {
    return markdown.replace(/\(\.\.\/assets\//g, '(../../assets/');
  }
  return markdown.replace(/\(\.\.\/\.\.\/assets\//g, '(../assets/');
}
