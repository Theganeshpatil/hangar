import fs from 'node:fs/promises';
import path from 'node:path';
import { atomicWriteFile } from './atomic.js';
import {
  ArchivedReadOnlyError,
  ConflictError,
  NotFoundError,
  StorageError,
} from './errors.js';
import {
  applyFrontmatterPatch,
  readFrontmatterOnly,
  readTaskDoc,
  serializeFrontmatter,
  updateFrontmatter,
} from './frontmatter.js';
import { formatLocalIsoDate, prependProgressEntry } from './progress.js';
import {
  PrioritySchema,
  TaskFrontmatterSchema,
  TaskIdSchema,
  TaskStatusSchema,
  type Priority,
  type TaskFrontmatter,
  type TaskStatus,
} from './schemas.js';
import {
  allocateNextTaskId,
  buildTaskFilename,
  getTaskEditState,
  rewriteAssetLinks,
  type TaskEditState,
} from './tasks.js';

export type TaskListItem = TaskFrontmatter & {
  filePath: string;
  fileName: string;
  editState: TaskEditState;
};

function parseTaskNumber(id: string): number {
  const match = /^T-(\d+)$/.exec(id);
  return match?.[1] ? Number.parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

/** Normalizes `t-001` / `T-001` and validates against `TaskIdSchema`. */
export function normalizeTaskId(rawTaskId: string): string {
  const trimmed = rawTaskId.trim();
  const normalized = /^t-/i.test(trimmed)
    ? `T-${trimmed.slice(2)}`
    : trimmed;
  const parsed = TaskIdSchema.safeParse(normalized);
  if (!parsed.success) {
    throw new StorageError(
      `Invalid task ID "${rawTaskId}". Expected format T-NNN (e.g. T-001).`,
      rawTaskId,
    );
  }
  return parsed.data;
}

/**
 * Lists active tasks under `<docsPath>/tasks/*.md` reading YAML frontmatter only
 * (never loading Markdown bodies), sorted numerically by task ID.
 */
export async function listTasks(
  docsPath: string,
  filters?: { statuses?: TaskStatus[]; milestone?: string },
): Promise<TaskListItem[]> {
  const tasksDir = path.join(docsPath, 'tasks');
  let entries;
  try {
    entries = await fs.readdir(tasksDir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw err;
  }

  const statusSet = filters?.statuses?.length
    ? new Set(filters.statuses)
    : null;
  const milestoneFilter = filters?.milestone?.trim().toLowerCase() ?? null;

  const items: TaskListItem[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || !entry.isFile() || !entry.name.endsWith('.md')) {
      continue;
    }

    const filePath = path.join(tasksDir, entry.name);
    const { data } = await readFrontmatterOnly(filePath, TaskFrontmatterSchema);

    if (statusSet && !statusSet.has(data.status)) {
      continue;
    }
    if (
      milestoneFilter &&
      !(data.milestone ?? '').toLowerCase().includes(milestoneFilter)
    ) {
      continue;
    }

    items.push({
      ...data,
      filePath,
      fileName: entry.name,
      editState: getTaskEditState({ status: data.status, archived: false }),
    });
  }

  items.sort((a, b) => {
    const diff = parseTaskNumber(a.id) - parseTaskNumber(b.id);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  return items;
}

/**
 * Allocates the next `T-NNN` ID and atomically creates a new task file in `<docsPath>/tasks/`.
 */
export async function createTask(
  docsPath: string,
  input: {
    title: string;
    priority?: Priority;
    milestone?: string;
    tags?: string[];
    dependsOn?: string[];
    body?: string;
    today?: string;
  },
): Promise<{
  id: string;
  filePath: string;
  fileName: string;
  data: TaskFrontmatter;
  contentHash: string;
  editState: TaskEditState;
}> {
  const title = input.title.trim();
  if (!title) {
    throw new StorageError('Task title cannot be empty.');
  }

  const priorityParsed = PrioritySchema.safeParse(input.priority ?? 'medium');
  if (!priorityParsed.success) {
    throw new StorageError(
      `Invalid priority "${String(input.priority)}". Expected low, medium, or high.`,
    );
  }

  const dependsOn = input.dependsOn?.map((dep) => normalizeTaskId(dep));
  const id = await allocateNextTaskId(docsPath);
  const today = input.today ?? formatLocalIsoDate();

  const rawFrontmatter: Record<string, unknown> = {
    id,
    title,
    status: 'not_started',
    priority: priorityParsed.data,
    ...(input.milestone ? { milestone: input.milestone } : {}),
    ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
    ...(dependsOn && dependsOn.length > 0 ? { depends_on: dependsOn } : {}),
    created: today,
    updated: today,
  };

  const data = TaskFrontmatterSchema.parse(rawFrontmatter);
  const defaultBody = `\n## Goal & Context\n\n\n## Implementation Details\n\n\n## Acceptance Criteria\n\n- [ ] \n\n## Implementation Notes\n\n<!-- Filled when task is completed -->\n`;
  const body =
    input.body !== undefined
      ? input.body.startsWith('\n')
        ? input.body
        : `\n${input.body}`
      : defaultBody;

  const fileName = buildTaskFilename(id, title);
  const filePath = path.join(docsPath, 'tasks', fileName);
  const content = serializeFrontmatter(rawFrontmatter, body);
  const { contentHash } = await atomicWriteFile(filePath, content);

  return {
    id,
    filePath,
    fileName,
    data,
    contentHash,
    editState: getTaskEditState({ status: data.status, archived: false }),
  };
}

async function searchTaskInDir(
  dirPath: string,
  taskId: string,
): Promise<{ filePath: string; fileName: string } | null> {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  const prefixLower = `${taskId.toLowerCase()}-`;
  const exactLower = `${taskId.toLowerCase()}.md`;

  for (const entry of entries) {
    if (entry.name.startsWith('.') || !entry.isFile() || !entry.name.endsWith('.md')) {
      continue;
    }
    const lower = entry.name.toLowerCase();
    if (lower.startsWith(prefixLower) || lower === exactLower) {
      return {
        filePath: path.join(dirPath, entry.name),
        fileName: entry.name,
      };
    }
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || !entry.isFile() || !entry.name.endsWith('.md')) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    try {
      const { data } = await readFrontmatterOnly(fullPath);
      if (data.id === taskId) {
        return { filePath: fullPath, fileName: entry.name };
      }
    } catch {
      // Skip malformed files when scanning by ID.
    }
  }

  return null;
}

/** Locates a task file in `<docsPath>/tasks/` or `<docsPath>/tasks/archive/`. */
export async function findTaskFile(
  docsPath: string,
  rawTaskId: string,
): Promise<{ filePath: string; fileName: string; archived: boolean }> {
  const taskId = normalizeTaskId(rawTaskId);

  const active = await searchTaskInDir(path.join(docsPath, 'tasks'), taskId);
  if (active) {
    return { ...active, archived: false };
  }

  const archived = await searchTaskInDir(
    path.join(docsPath, 'tasks', 'archive'),
    taskId,
  );
  if (archived) {
    return { ...archived, archived: true };
  }

  throw new NotFoundError(`Task ${taskId} not found in ${docsPath}`, taskId);
}

/** Reads and returns the full Markdown spec of a single task. */
export async function showTask(
  docsPath: string,
  rawTaskId: string,
): Promise<{ filePath: string; archived: boolean; content: string }> {
  const found = await findTaskFile(docsPath, rawTaskId);
  const content = await fs.readFile(found.filePath, 'utf8');
  return {
    filePath: found.filePath,
    archived: found.archived,
    content,
  };
}

/** Atomically updates a task's `status` and `updated` frontmatter keys. */
export async function setTaskStatus(
  docsPath: string,
  rawTaskId: string,
  rawStatus: string,
  options?: { today?: string; expectedHash?: string },
): Promise<{ filePath: string; data: TaskFrontmatter; contentHash: string }> {
  const statusParsed = TaskStatusSchema.safeParse(rawStatus);
  if (!statusParsed.success) {
    throw new StorageError(
      `Invalid status "${rawStatus}". Expected not_started, in_progress, blocked, or done.`,
      rawStatus,
    );
  }

  const found = await findTaskFile(docsPath, rawTaskId);
  const today = options?.today ?? formatLocalIsoDate();
  const updated = await updateFrontmatter(
    found.filePath,
    { status: statusParsed.data, updated: today },
    { schema: TaskFrontmatterSchema, expectedHash: options?.expectedHash },
  );

  return {
    filePath: found.filePath,
    data: updated.data,
    contentHash: updated.contentHash,
  };
}

export interface TaskPatchInput {
  title?: string;
  status?: TaskStatus;
  priority?: Priority;
  milestone?: string | null;
  tags?: string[] | null;
  depends_on?: string[] | null;
  commit?: string | null;
}

/**
 * Atomically patches frontmatter fields on an active (non-archived) task while
 * preserving the Markdown body byte-for-byte. Rejects archived tasks with `ArchivedReadOnlyError`.
 */
export async function patchTask(
  docsPath: string,
  rawTaskId: string,
  patch: TaskPatchInput,
  options?: { expectedHash?: string; today?: string },
): Promise<{
  id: string;
  filePath: string;
  fileName: string;
  data: TaskFrontmatter;
  contentHash: string;
  editState: TaskEditState;
}> {
  const found = await findTaskFile(docsPath, rawTaskId);
  if (found.archived) {
    throw new ArchivedReadOnlyError(
      `Task ${normalizeTaskId(rawTaskId)} is archived and read-only. Unarchive it before editing.`,
      found.filePath,
    );
  }

  const today = options?.today ?? formatLocalIsoDate();
  const frontmatterPatch: Record<string, unknown> = {
    updated: today,
  };

  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (!trimmed) {
      throw new StorageError('Task title cannot be empty.');
    }
    frontmatterPatch.title = trimmed;
  }

  if (patch.status !== undefined) {
    const statusParsed = TaskStatusSchema.safeParse(patch.status);
    if (!statusParsed.success) {
      throw new StorageError(
        `Invalid status "${String(patch.status)}". Expected not_started, in_progress, blocked, or done.`,
        String(patch.status),
      );
    }
    frontmatterPatch.status = statusParsed.data;
  }

  if (patch.priority !== undefined) {
    const priorityParsed = PrioritySchema.safeParse(patch.priority);
    if (!priorityParsed.success) {
      throw new StorageError(
        `Invalid priority "${String(patch.priority)}". Expected low, medium, or high.`,
        String(patch.priority),
      );
    }
    frontmatterPatch.priority = priorityParsed.data;
  }

  if (patch.milestone !== undefined) {
    frontmatterPatch.milestone =
      patch.milestone === null || patch.milestone.trim() === ''
        ? undefined
        : patch.milestone.trim();
  }

  if (patch.tags !== undefined) {
    frontmatterPatch.tags = patch.tags === null ? undefined : patch.tags;
  }

  if (patch.depends_on !== undefined) {
    frontmatterPatch.depends_on =
      patch.depends_on === null
        ? undefined
        : patch.depends_on.map((dep) => normalizeTaskId(dep));
  }

  if (patch.commit !== undefined) {
    frontmatterPatch.commit =
      patch.commit === null || patch.commit.trim() === ''
        ? undefined
        : patch.commit.trim();
  }

  const updated = await updateFrontmatter(found.filePath, frontmatterPatch, {
    expectedHash: options?.expectedHash,
    schema: TaskFrontmatterSchema,
  });

  return {
    id: updated.data.id,
    filePath: found.filePath,
    fileName: found.fileName,
    data: updated.data,
    contentHash: updated.contentHash,
    editState: getTaskEditState({ status: updated.data.status, archived: false }),
  };
}

/**
 * Completes an active task: updates `status: done`, `updated`, `completed` (and optional `commit`),
 * rewrites `../assets/` → `../../assets/` when archiving to `tasks/archive/`, and prepends a
 * dated summary entry to `progress.md`.
 */
export async function completeTask(
  docsPath: string,
  rawTaskId: string,
  options?: {
    note?: string;
    commit?: string;
    archive?: boolean;
    expectedHash?: string;
    today?: string;
  },
): Promise<{
  taskId: string;
  filePath: string;
  fileName: string;
  archived: boolean;
  progressLine: string;
  data: TaskFrontmatter;
  contentHash: string;
}> {
  const found = await findTaskFile(docsPath, rawTaskId);
  if (found.archived) {
    throw new StorageError(
      `Task ${normalizeTaskId(rawTaskId)} is already archived at ${found.filePath}`,
      found.filePath,
    );
  }

  const doc = await readTaskDoc(found.filePath);
  if (
    options?.expectedHash !== undefined &&
    doc.contentHash !== options.expectedHash
  ) {
    throw new ConflictError(found.filePath, options.expectedHash, doc.contentHash);
  }

  const today = options?.today ?? formatLocalIsoDate();
  const shouldArchive = options?.archive ?? true;
  const commit = options?.commit?.trim() || undefined;

  const patch: Record<string, unknown> = {
    status: 'done',
    updated: today,
    completed: today,
    ...(commit ? { commit } : {}),
  };

  let finalPath = found.filePath;
  let finalData: TaskFrontmatter;
  let finalHash: string;

  if (shouldArchive) {
    const patched = applyFrontmatterPatch(doc.raw, patch, {
      schema: TaskFrontmatterSchema,
      filePath: found.filePath,
      transformBody: (body) => rewriteAssetLinks(body, 'to-archive'),
    });

    const archivePath = path.join(docsPath, 'tasks', 'archive', found.fileName);
    const written = await atomicWriteFile(archivePath, patched.content);
    await fs.unlink(found.filePath);
    finalPath = archivePath;
    finalData = patched.data;
    finalHash = written.contentHash;
  } else {
    const updated = await updateFrontmatter(found.filePath, patch, {
      expectedHash: doc.contentHash,
      schema: TaskFrontmatterSchema,
    });
    finalData = updated.data;
    finalHash = updated.contentHash;
  }

  const progress = await prependProgressEntry(docsPath, {
    date: today,
    taskId: doc.data.id,
    summary: options?.note?.trim() || doc.data.title,
    commit,
  });

  return {
    taskId: doc.data.id,
    filePath: finalPath,
    fileName: found.fileName,
    archived: shouldArchive,
    progressLine: progress.line,
    data: finalData,
    contentHash: finalHash,
  };
}

/**
 * Unarchives a task from `tasks/archive/` back to `tasks/`, rewriting
 * `../../assets/` → `../assets/`, setting `status` (default `not_started`),
 * and removing `completed`.
 */
export async function unarchiveTask(
  docsPath: string,
  rawTaskId: string,
  options?: {
    status?: Exclude<TaskStatus, 'done'>;
    expectedHash?: string;
    today?: string;
  },
): Promise<{
  taskId: string;
  filePath: string;
  fileName: string;
  archived: false;
  data: TaskFrontmatter;
  contentHash: string;
  editState: TaskEditState;
}> {
  const found = await findTaskFile(docsPath, rawTaskId);
  if (!found.archived) {
    throw new StorageError(
      `Task ${normalizeTaskId(rawTaskId)} is not archived.`,
      found.filePath,
    );
  }

  const doc = await readTaskDoc(found.filePath);
  if (
    options?.expectedHash !== undefined &&
    doc.contentHash !== options.expectedHash
  ) {
    throw new ConflictError(found.filePath, options.expectedHash, doc.contentHash);
  }

  const nextStatus = options?.status ?? 'not_started';
  const today = options?.today ?? formatLocalIsoDate();
  const patched = applyFrontmatterPatch(
    doc.raw,
    {
      status: nextStatus,
      updated: today,
      completed: undefined,
    },
    {
      schema: TaskFrontmatterSchema,
      filePath: found.filePath,
      transformBody: (body) => rewriteAssetLinks(body, 'from-archive'),
    },
  );

  const activePath = path.join(docsPath, 'tasks', found.fileName);
  const { contentHash } = await atomicWriteFile(activePath, patched.content);
  await fs.unlink(found.filePath);

  return {
    taskId: patched.data.id,
    filePath: activePath,
    fileName: found.fileName,
    archived: false,
    data: patched.data,
    contentHash,
    editState: getTaskEditState({ status: patched.data.status, archived: false }),
  };
}
