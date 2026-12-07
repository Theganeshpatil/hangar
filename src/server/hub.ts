import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z, ZodError } from 'zod';
import {
  atomicWriteFile,
  computeFileHash,
  sha256,
  writeMarkdownFile,
} from '../core/atomic.js';
import {
  readConfig,
  resolveConfigPath,
  type ConfigOptions,
} from '../core/config.js';
import {
  ArchivedReadOnlyError,
  ConfigError,
  ConflictError,
  FrontmatterError,
  NotFoundError,
  PathTraversalError,
  StorageError,
} from '../core/errors.js';
import { parseFrontmatter } from '../core/frontmatter.js';
import {
  completeTask,
  createTask,
  findTaskFile,
  normalizeTaskId,
  patchTask,
  unarchiveTask,
} from '../core/operations.js';
import { prependProgressEntry } from '../core/progress.js';
import {
  AdrFrontmatterSchema,
  IsoDateSchema,
  PrioritySchema,
  ProjectFrontmatterSchema,
  StorageModeSchema,
  TaskFrontmatterSchema,
  TaskStatusSchema,
  type ProjectEntry,
} from '../core/schemas.js';
import { importProject, initProject } from '../core/storage.js';
import { EventBus } from './events.js';
import { GitStatusReader, type GitStatus } from './git.js';
import { HubIndex, type ProjectIndex } from './indexer.js';
import { SEARCH_RESULT_TYPES, type SearchResultType } from './search.js';
import {
  hasRawTraversalSegment,
  normalizeRelativePath,
  resolveSafeAssetPath,
  resolveSafePath,
  resolveSafeRepoReadme,
} from './security.js';
import { HubWatcher } from './watcher.js';

const MAX_ASSET_BYTES = 10 * 1024 * 1024;
const ALLOWED_ASSET_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};

const EXT_BY_ALLOWED_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
};

const ImportProjectBodySchema = z.object({
  path: z.string().min(1),
  id: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  mode: StorageModeSchema.optional(),
  docsPath: z.string().min(1).optional(),
});

const InitProjectBodySchema = z.object({
  path: z.string().min(1),
  mode: StorageModeSchema.optional(),
  id: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
});

const CreateTaskBodySchema = z.object({
  title: z.string().min(1),
  priority: PrioritySchema.optional(),
  milestone: z.string().optional(),
  tags: z.array(z.string()).optional(),
  dependsOn: z.array(z.string()).optional(),
  body: z.string().optional(),
});

const PatchTaskBodySchema = z.object({
  expectedHash: z.string().min(1),
  title: z.string().min(1).optional(),
  status: TaskStatusSchema.optional(),
  priority: PrioritySchema.optional(),
  milestone: z.string().nullable().optional(),
  tags: z.array(z.string()).nullable().optional(),
  depends_on: z.array(z.string()).nullable().optional(),
  commit: z.string().nullable().optional(),
});

const ArchiveTaskBodySchema = z.object({
  expectedHash: z.string().min(1),
  note: z.string().optional(),
  commit: z.string().optional(),
  archive: z.boolean().optional(),
});

const UnarchiveTaskBodySchema = z.object({
  expectedHash: z.string().min(1),
  status: z.enum(['not_started', 'in_progress', 'blocked']).optional(),
});

const PutDocBodySchema = z.object({
  content: z.string(),
  expectedHash: z.string().min(1).nullable(),
});

const CreateProgressEntryBodySchema = z.object({
  summary: z.string().trim().min(1, 'Summary cannot be empty.'),
  taskId: z.string().trim().optional(),
  commit: z.string().trim().optional(),
  date: IsoDateSchema.optional(),
});

export interface HubServiceOptions {
  configOptions?: ConfigOptions;
  debounceMs?: number;
  gitPollIntervalMs?: number;
  maxGitConcurrency?: number;
}

export interface CreateHubAppOptions {
  uiDistDir?: string;
}

export interface StartHubServerOptions extends HubServiceOptions {
  port?: number;
  uiDistDir?: string;
}

export interface RunningHubServer {
  server: http.Server;
  hub: HubService;
  app: Hono;
  host: '127.0.0.1';
  port: number;
  url: string;
  close: () => Promise<void>;
}

function gitStatusChanged(a: GitStatus | null, b: GitStatus): boolean {
  if (!a) {
    return true;
  }
  return (
    a.isGitRepo !== b.isGitRepo ||
    a.branch !== b.branch ||
    a.dirty !== b.dirty ||
    a.changedCount !== b.changedCount ||
    a.stagedCount !== b.stagedCount ||
    a.unstagedCount !== b.unstagedCount ||
    a.untrackedCount !== b.untrackedCount ||
    a.lastCommitTimestamp !== b.lastCommitTimestamp ||
    a.lastCommitSubject !== b.lastCommitSubject
  );
}

function sameProjectEntry(a: ProjectEntry, b: ProjectEntry): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.repoPath === b.repoPath &&
    a.docsPath === b.docsPath &&
    a.mode === b.mode
  );
}

/**
 * Coordinates the in-memory `HubIndex`, `GitStatusReader`, `HubWatcher`,
 * and `EventBus` for the Hangar Central Hub.
 */
export class HubService {
  readonly configOptions?: ConfigOptions;
  readonly index = new HubIndex();
  readonly gitReader: GitStatusReader;
  readonly events = new EventBus();
  readonly watcher: HubWatcher;

  private readonly gitPollIntervalMs: number;
  private gitPollTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;
  private stopped = false;

  constructor(options?: HubServiceOptions) {
    this.configOptions = options?.configOptions;
    this.gitPollIntervalMs = options?.gitPollIntervalMs ?? 30_000;
    this.gitReader = new GitStatusReader({
      maxConcurrency: options?.maxGitConcurrency ?? 4,
    });
    const configPath = resolveConfigPath(this.configOptions);
    this.watcher = new HubWatcher({
      configPath,
      debounceMs: options?.debounceMs ?? 75,
      onFileChange: async (projectId, filePath) => {
        await this.syncProjectFile(projectId, filePath);
      },
      onConfigChange: async () => {
        await this.reloadConfig();
      },
    });
  }

  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;
    this.stopped = false;

    const config = await readConfig(this.configOptions);
    this.index.setOrder(config.projects.map((p) => p.id));
    await Promise.all(
      config.projects.map(async (project) => {
        await this.index.indexProject(project);
        const git = await this.gitReader.readStatus(project.repoPath);
        this.index.setGitStatus(project.id, git);
      }),
    );

    await this.watcher.startConfigWatcher();
    await this.watcher.syncProjects(config.projects);

    if (this.gitPollIntervalMs > 0) {
      this.gitPollTimer = setInterval(() => {
        void this.refreshAllGit();
      }, this.gitPollIntervalMs);
      this.gitPollTimer.unref();
    }
  }

  async stop(): Promise<void> {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    if (this.gitPollTimer) {
      clearInterval(this.gitPollTimer);
      this.gitPollTimer = null;
    }
    this.events.close();
    await this.watcher.close();
  }

  async reloadConfig(): Promise<ProjectEntry[]> {
    if (this.stopped) {
      return [];
    }
    const config = await readConfig(this.configOptions);
    this.index.setOrder(config.projects.map((p) => p.id));
    const desiredIds = new Set(config.projects.map((p) => p.id));

    for (const existing of this.index.listProjects()) {
      if (!desiredIds.has(existing.entry.id)) {
        this.index.removeProject(existing.entry.id);
      }
    }

    await Promise.all(
      config.projects.map(async (project) => {
        const existing = this.index.getProject(project.id);
        if (!existing || !sameProjectEntry(existing.entry, project)) {
          await this.index.indexProject(project, existing?.git ?? null);
          const git = await this.gitReader.readStatus(project.repoPath);
          this.index.setGitStatus(project.id, git);
        }
      }),
    );

    await this.watcher.syncProjects(config.projects);

    this.events.broadcast('projects:changed', {
      projectIds: config.projects.map((p) => p.id),
    });

    return config.projects;
  }

  async syncProjectFile(projectId: string, filePath: string): Promise<void> {
    if (this.stopped) {
      return;
    }
    const result = await this.index.reindexFile(projectId, filePath);
    if (!result) {
      return;
    }
    const summary = this.index.getSummary(projectId);
    this.events.broadcast('project:updated', {
      projectId,
      kind: result.kind,
      relativePath: result.relativePath,
      removed: result.removed,
      metrics: summary?.metrics ?? null,
    });
  }

  async refreshGit(projectId: string): Promise<GitStatus> {
    const project = this.index.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project "${projectId}" not found.`, projectId);
    }
    const git = await this.gitReader.readStatus(project.entry.repoPath);
    this.index.setGitStatus(projectId, git);
    this.events.broadcast('git:updated', { projectId, git });
    return git;
  }

  async refreshAllGit(): Promise<void> {
    if (this.stopped) {
      return;
    }
    const projects = this.index.listProjects();
    await Promise.all(
      projects.map(async (project) => {
        const prev = project.git;
        const next = await this.gitReader.readStatus(project.entry.repoPath);
        if (this.stopped) {
          return;
        }
        this.index.setGitStatus(project.entry.id, next);
        if (gitStatusChanged(prev, next)) {
          this.events.broadcast('git:updated', {
            projectId: project.entry.id,
            git: next,
          });
        }
      }),
    );
  }
}

function sanitizeAssetStem(originalName: string): string {
  const base = path.basename(originalName, path.extname(originalName));
  const stem = base
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return stem.length > 0 ? stem : 'asset';
}

function computeAssetMarkdownPath(
  fileName: string,
  rawDocPath?: string,
): string {
  if (!rawDocPath || !rawDocPath.trim()) {
    return `../assets/${fileName}`;
  }
  const normalizedDoc = normalizeRelativePath(rawDocPath.trim());
  const docDir = path.posix.dirname(normalizedDoc);
  return path.posix.relative(docDir, `assets/${fileName}`);
}

function extractWildcardDocPath(c: Context): string {
  const match = /^\/api\/projects\/[^/]+\/docs\/(.*)$/.exec(c.req.path);
  const rawTail = match?.[1] ?? '';
  if (!rawTail) {
    throw new PathTraversalError('Document path is required.', rawTail);
  }

  let decoded: string;
  try {
    decoded = rawTail
      .split('/')
      .map((seg) => decodeURIComponent(seg))
      .join('/');
  } catch (err) {
    throw new PathTraversalError('Malformed URL encoding in document path.', rawTail, {
      cause: err,
    });
  }

  const normalized = normalizeRelativePath(decoded);
  const segments = normalized.split('/');
  if (segments.some((seg) => seg.startsWith('.'))) {
    throw new PathTraversalError(
      `Hidden paths are not accessible: "${normalized}".`,
      normalized,
    );
  }
  return normalized;
}

function validateContractFrontmatter(relativePath: string, content: string): void {
  if (relativePath === 'project.md') {
    parseFrontmatter(content, ProjectFrontmatterSchema, relativePath);
    return;
  }
  if (/^tasks\/(?:archive\/)?[^/]+\.md$/.test(relativePath)) {
    parseFrontmatter(content, TaskFrontmatterSchema, relativePath);
    return;
  }
  if (/^decisions\/[^/]+\.md$/.test(relativePath)) {
    parseFrontmatter(content, AdrFrontmatterSchema, relativePath);
  }
}

function requireProject(hub: HubService, projectId: string): ProjectIndex {
  const project = hub.index.getProject(projectId);
  if (!project) {
    throw new NotFoundError(`Project "${projectId}" not found.`, projectId);
  }
  return project;
}

async function parseJsonBody<T>(
  c: Context,
  schema: z.ZodType<T>,
): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch (err) {
    throw new StorageError(
      `Invalid JSON request body: ${err instanceof Error ? err.message : String(err)}`,
      undefined,
      { cause: err },
    );
  }
  return schema.parse(raw);
}

const STATIC_MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveDefaultUiDistDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../ui'),
    path.resolve(currentDir, '../../dist/ui'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return candidates[0]!;
}

/**
 * Builds the Hono REST + SSE application for the Hangar Central Hub.
 */
export function createHubApp(
  hub: HubService,
  options?: CreateHubAppOptions,
): Hono {
  const app = new Hono();
  const uiDistDir = options?.uiDistDir
    ? path.resolve(options.uiDistDir)
    : resolveDefaultUiDistDir();

  app.use('*', async (c, next) => {
    if (
      hasRawTraversalSegment(c.req.raw.url) ||
      hasRawTraversalSegment(c.req.path)
    ) {
      throw new PathTraversalError(
        'Path traversal is not permitted.',
        c.req.path,
      );
    }
    await next();
  });

  app.onError((err, c) => {
    if (err instanceof PathTraversalError) {
      return c.json({ error: err.message, code: err.code }, 403);
    }
    if (err instanceof ConflictError) {
      return c.json(
        {
          error: err.message,
          code: err.code,
          expectedHash: err.expectedHash,
          actualHash: err.actualHash,
        },
        409,
      );
    }
    if (err instanceof ArchivedReadOnlyError) {
      return c.json({ error: err.message, code: err.code }, 409);
    }
    if (err instanceof NotFoundError) {
      return c.json({ error: err.message, code: err.code }, 404);
    }
    if (err instanceof FrontmatterError) {
      return c.json({ error: err.message, code: err.code }, 400);
    }
    if (err instanceof ConfigError || err instanceof StorageError) {
      const isDuplicate = /already registered/i.test(err.message);
      return c.json(
        { error: err.message, code: err.code },
        isDuplicate ? 409 : 400,
      );
    }
    if (err instanceof ZodError) {
      const message = err.issues
        .map((issue) =>
          issue.path.length > 0
            ? `${issue.path.join('.')}: ${issue.message}`
            : issue.message,
        )
        .join('; ');
      return c.json({ error: message, code: 'VALIDATION_ERROR' }, 400);
    }
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return c.json({ error: 'Resource not found.', code: 'NOT_FOUND' }, 404);
    }

    return c.json(
      {
        error: err instanceof Error ? err.message : 'Internal server error',
        code: 'INTERNAL_ERROR',
      },
      500,
    );
  });

  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      status: 'ok',
      projects: hub.index.listSummaries().length,
    });
  });

  app.get('/api/search', (c) => {
    const query = c.req.query('q') ?? '';
    const project = c.req.query('project')?.trim() || undefined;
    const rawLimit = c.req.query('limit');
    let limit: number | undefined;

    if (rawLimit !== undefined && rawLimit.trim() !== '') {
      if (!/^\d+$/.test(rawLimit.trim())) {
        throw new StorageError(
          `Invalid limit "${rawLimit}". Expected a positive integer.`,
        );
      }
      const parsedLimit = Number.parseInt(rawLimit.trim(), 10);
      if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
        throw new StorageError(
          `Invalid limit "${rawLimit}". Expected a positive integer.`,
        );
      }
      limit = Math.min(200, parsedLimit);
    }

    const rawTypes = (c.req.queries('type') ?? [])
      .flatMap((value) => value.split(','))
      .map((value) => value.trim())
      .filter(Boolean);

    const allowedTypeSet = new Set<string>(SEARCH_RESULT_TYPES);
    const types: SearchResultType[] = [];
    for (const rawType of rawTypes) {
      if (!allowedTypeSet.has(rawType)) {
        throw new StorageError(
          `Invalid search type "${rawType}". Expected one of: ${SEARCH_RESULT_TYPES.join(', ')}.`,
        );
      }
      types.push(rawType as SearchResultType);
    }

    return c.json(
      hub.index.search({
        query,
        types: types.length > 0 ? types : undefined,
        projectId: project,
        limit,
      }),
    );
  });

  app.get('/api/projects', (c) => {
    return c.json({ projects: hub.index.listSummaries() });
  });

  app.post('/api/projects/import', async (c) => {
    const body = await parseJsonBody(c, ImportProjectBodySchema);
    const imported = await importProject(body.path, {
      id: body.id,
      name: body.name,
      mode: body.mode,
      docsPath: body.docsPath,
      configOptions: hub.configOptions,
    });
    await hub.reloadConfig();
    const summary = hub.index.getSummary(imported.id);
    return c.json({ project: summary }, 201);
  });

  app.post('/api/projects/init', async (c) => {
    const body = await parseJsonBody(c, InitProjectBodySchema);
    const result = await initProject(body.path, {
      mode: body.mode,
      id: body.id,
      name: body.name,
      configOptions: hub.configOptions,
    });
    await hub.reloadConfig();
    const summary = hub.index.getSummary(result.project.id);
    return c.json({ project: summary, created: result.created }, 201);
  });

  app.get('/api/projects/:id', (c) => {
    const project = requireProject(hub, c.req.param('id'));
    return c.json({ project });
  });

  app.post('/api/projects/:id/git/refresh', async (c) => {
    const projectId = c.req.param('id');
    const git = await hub.refreshGit(projectId);
    return c.json({ projectId, git });
  });

  app.post('/api/projects/:id/tasks', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const body = await parseJsonBody(c, CreateTaskBodySchema);
    const created = await createTask(project.canonicalDocsPath, {
      title: body.title,
      priority: body.priority,
      milestone: body.milestone,
      tags: body.tags,
      dependsOn: body.dependsOn,
      body: body.body,
    });
    await hub.syncProjectFile(project.entry.id, created.filePath);
    const indexedTask = hub.index
      .getProject(project.entry.id)
      ?.tasks.find((t) => t.id === created.id);
    return c.json(
      {
        task: indexedTask ?? {
          id: created.id,
          fileName: created.fileName,
          relativePath: `tasks/${created.fileName}`,
          archived: false,
          editState: created.editState,
          contentHash: created.contentHash,
          data: created.data,
          body: body.body ?? '',
        },
      },
      201,
    );
  });

  app.get('/api/projects/:id/tasks/:taskId', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const found = await findTaskFile(
      project.canonicalDocsPath,
      c.req.param('taskId'),
    );
    const relativePath = found.archived
      ? `tasks/archive/${found.fileName}`
      : `tasks/${found.fileName}`;
    const safePath = await resolveSafePath(
      project.canonicalDocsPath,
      relativePath,
    );
    const bytes = await fs.readFile(safePath);
    const contentHash = sha256(bytes);
    const parsed = parseFrontmatter(
      bytes.toString('utf8'),
      TaskFrontmatterSchema,
      safePath,
    );

    return c.json({
      task: {
        id: parsed.data.id,
        fileName: found.fileName,
        relativePath,
        archived: found.archived,
        editState: found.archived
          ? 'archived_readonly'
          : parsed.data.status === 'in_progress'
            ? 'soft_locked'
            : parsed.data.status === 'done'
              ? 'archived_readonly'
              : 'editable',
        contentHash,
        data: parsed.data,
        body: parsed.body,
      },
    });
  });

  app.patch('/api/projects/:id/tasks/:taskId', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const body = await parseJsonBody(c, PatchTaskBodySchema);
    const { expectedHash, ...patch } = body;
    const updated = await patchTask(
      project.canonicalDocsPath,
      c.req.param('taskId'),
      patch,
      { expectedHash },
    );
    await hub.syncProjectFile(project.entry.id, updated.filePath);
    return c.json({
      task: {
        id: updated.id,
        fileName: updated.fileName,
        relativePath: `tasks/${updated.fileName}`,
        archived: false,
        editState: updated.editState,
        contentHash: updated.contentHash,
        data: updated.data,
      },
    });
  });

  app.post('/api/projects/:id/tasks/:taskId/archive', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const body = await parseJsonBody(c, ArchiveTaskBodySchema);
    const foundBefore = await findTaskFile(
      project.canonicalDocsPath,
      c.req.param('taskId'),
    );
    const completed = await completeTask(
      project.canonicalDocsPath,
      c.req.param('taskId'),
      {
        expectedHash: body.expectedHash,
        note: body.note,
        commit: body.commit,
        archive: body.archive ?? true,
      },
    );

    if (completed.archived) {
      await hub.syncProjectFile(project.entry.id, foundBefore.filePath);
    }
    await hub.syncProjectFile(project.entry.id, completed.filePath);
    await hub.syncProjectFile(
      project.entry.id,
      path.join(project.canonicalDocsPath, 'progress.md'),
    );

    const relativePath = completed.archived
      ? `tasks/archive/${completed.fileName}`
      : `tasks/${completed.fileName}`;

    return c.json({
      taskId: completed.taskId,
      fileName: completed.fileName,
      relativePath,
      archived: completed.archived,
      progressLine: completed.progressLine,
      contentHash: completed.contentHash,
      data: completed.data,
    });
  });

  app.post('/api/projects/:id/tasks/:taskId/unarchive', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const body = await parseJsonBody(c, UnarchiveTaskBodySchema);
    const foundBefore = await findTaskFile(
      project.canonicalDocsPath,
      c.req.param('taskId'),
    );
    const unarchived = await unarchiveTask(
      project.canonicalDocsPath,
      c.req.param('taskId'),
      {
        expectedHash: body.expectedHash,
        status: body.status,
      },
    );

    await hub.syncProjectFile(project.entry.id, foundBefore.filePath);
    await hub.syncProjectFile(project.entry.id, unarchived.filePath);

    return c.json({
      task: {
        id: unarchived.taskId,
        fileName: unarchived.fileName,
        relativePath: `tasks/${unarchived.fileName}`,
        archived: false,
        editState: unarchived.editState,
        contentHash: unarchived.contentHash,
        data: unarchived.data,
      },
    });
  });

  app.get('/api/projects/:id/docs', (c) => {
    const project = requireProject(hub, c.req.param('id'));
    return c.json({ docs: project.generalDocs });
  });

  app.post('/api/projects/:id/progress', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const body = await parseJsonBody(c, CreateProgressEntryBodySchema);
    const normalizedTaskId = body.taskId
      ? normalizeTaskId(body.taskId)
      : undefined;
    const cleanCommit = body.commit?.trim() || undefined;

    const result = await prependProgressEntry(project.canonicalDocsPath, {
      summary: body.summary,
      taskId: normalizedTaskId,
      commit: cleanCommit,
      date: body.date,
    });

    await hub.syncProjectFile(project.entry.id, result.filePath);

    const updatedProgress = hub.index.getProject(project.entry.id)?.progress ?? {
      contentHash: null,
      entries: [],
    };

    return c.json(
      {
        line: result.line,
        entry: updatedProgress.entries[0] ?? null,
        progress: updatedProgress,
      },
      201,
    );
  });

  app.get('/api/projects/:id/docs/*', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const relativePath = extractWildcardDocPath(c);
    if (!relativePath.endsWith('.md')) {
      throw new StorageError('Only Markdown (.md) documents are readable via /docs/*.');
    }

    const safePath = await resolveSafePath(
      project.canonicalDocsPath,
      relativePath,
    );
    const bytes = await fs.readFile(safePath);
    return c.json({
      relativePath,
      content: bytes.toString('utf8'),
      contentHash: sha256(bytes),
    });
  });

  app.put('/api/projects/:id/docs/*', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const relativePath = extractWildcardDocPath(c);
    if (!relativePath.endsWith('.md')) {
      throw new StorageError('Only Markdown (.md) documents can be written via /docs/*.');
    }
    if (relativePath.startsWith('assets/')) {
      throw new PathTraversalError(
        'Cannot write Markdown documents inside assets/.',
        relativePath,
      );
    }
    if (/^tasks\/archive\/[^/]+\.md$/.test(relativePath)) {
      throw new ArchivedReadOnlyError(
        'Archived tasks are read-only. Unarchive the task before editing.',
        relativePath,
      );
    }

    const body = await parseJsonBody(c, PutDocBodySchema);
    const safePath = await resolveSafePath(
      project.canonicalDocsPath,
      relativePath,
      { allowMissing: true },
    );

    const actualHash = await computeFileHash(safePath);
    if (body.expectedHash === null) {
      if (actualHash !== null) {
        throw new ConflictError(safePath, 'null', actualHash);
      }
    } else if (actualHash !== body.expectedHash) {
      throw new ConflictError(safePath, body.expectedHash, actualHash);
    }

    validateContractFrontmatter(relativePath, body.content);

    const written = await writeMarkdownFile(
      safePath,
      body.content,
      body.expectedHash === null ? undefined : { expectedHash: body.expectedHash },
    );
    await hub.syncProjectFile(project.entry.id, safePath);

    return c.json(
      {
        relativePath,
        contentHash: written.contentHash,
        created: actualHash === null,
      },
      actualHash === null ? 201 : 200,
    );
  });

  app.get('/api/projects/:id/readme', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const readmePath = await resolveSafeRepoReadme(project.entry.repoPath);
    if (!readmePath) {
      throw new NotFoundError(
        `README.md not found for project "${project.entry.id}".`,
        'README.md',
      );
    }
    const bytes = await fs.readFile(readmePath);
    return c.json({
      fileName: 'README.md',
      content: bytes.toString('utf8'),
      contentHash: sha256(bytes),
      readOnly: true,
    });
  });

  app.post('/api/projects/:id/assets', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const parsedBody = await c.req.parseBody();
    const uploaded = parsedBody.file;

    if (
      !uploaded ||
      typeof uploaded === 'string' ||
      typeof uploaded.arrayBuffer !== 'function'
    ) {
      throw new StorageError('Multipart field "file" is required.');
    }

    const rawExt = path.extname(uploaded.name || '').toLowerCase();
    const normalizedType =
      (uploaded.type || '').toLowerCase().split(';')[0]?.trim() ?? '';
    const ext = rawExt || EXT_BY_ALLOWED_MIME[normalizedType] || '';
    const mimeType = ALLOWED_ASSET_MIME_BY_EXT[ext];
    if (!mimeType) {
      throw new StorageError(
        `Unsupported asset type "${ext || normalizedType || '(none)'}". Allowed: ${Object.keys(ALLOWED_ASSET_MIME_BY_EXT).join(', ')}.`,
      );
    }

    if (uploaded.size > MAX_ASSET_BYTES) {
      return c.json(
        {
          error: `Asset exceeds maximum allowed size of ${MAX_ASSET_BYTES} bytes.`,
          code: 'PAYLOAD_TOO_LARGE',
        },
        413,
      );
    }

    const buffer = Buffer.from(await uploaded.arrayBuffer());
    if (buffer.byteLength > MAX_ASSET_BYTES) {
      return c.json(
        {
          error: `Asset exceeds maximum allowed size of ${MAX_ASSET_BYTES} bytes.`,
          code: 'PAYLOAD_TOO_LARGE',
        },
        413,
      );
    }

    const rawDocPath =
      typeof parsedBody.docPath === 'string' ? parsedBody.docPath : undefined;
    const stem = sanitizeAssetStem(uploaded.name || 'asset');
    const suffix = crypto.randomBytes(3).toString('hex');
    const fileName = `${stem}-${suffix}${ext}`;

    const markdownPath = computeAssetMarkdownPath(fileName, rawDocPath);
    const safeAssetPath = await resolveSafeAssetPath(
      project.canonicalDocsPath,
      fileName,
      { allowMissing: true },
    );

    const { contentHash } = await atomicWriteFile(safeAssetPath, buffer);

    return c.json(
      {
        fileName,
        url: `/api/projects/${project.entry.id}/assets/${fileName}`,
        markdownPath,
        relativePath: `assets/${fileName}`,
        sizeBytes: buffer.byteLength,
        mimeType,
        contentHash,
      },
      201,
    );
  });

  app.get('/api/projects/:id/assets/:file', async (c) => {
    const project = requireProject(hub, c.req.param('id'));
    const fileName = c.req.param('file');
    const safeAssetPath = await resolveSafeAssetPath(
      project.canonicalDocsPath,
      fileName,
    );

    const bytes = await fs.readFile(safeAssetPath);
    const ext = path.extname(safeAssetPath).toLowerCase();
    const mimeType =
      ALLOWED_ASSET_MIME_BY_EXT[ext] ?? 'application/octet-stream';

    const headers = new Headers({
      'Content-Type': mimeType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=60',
    });
    if (ext === '.svg') {
      headers.set(
        'Content-Security-Policy',
        "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      );
    }

    return new Response(bytes, { status: 200, headers });
  });

  app.get('/api/events', (c) => {
    return streamSSE(c, async (stream) => {
      let closed = false;
      let resolveClosed: (() => void) | null = null;
      const donePromise = new Promise<void>((resolve) => {
        resolveClosed = resolve;
      });

      const cleanup = () => {
        if (closed) {
          return;
        }
        closed = true;
        clearInterval(heartbeatTimer);
        unsubscribe();
        removeCloseHook();
        void stream.close().catch(() => {});
        resolveClosed?.();
      };

      const unsubscribe = hub.events.subscribe((payload) => {
        if (closed) {
          return;
        }
        void stream
          .writeSSE({
            id: payload.id,
            event: payload.event,
            data: JSON.stringify(payload.data),
          })
          .catch(() => {
            cleanup();
          });
      });

      const removeCloseHook = hub.events.onClose(() => {
        cleanup();
      });

      stream.onAbort(() => {
        cleanup();
      });

      const heartbeatTimer = setInterval(() => {
        if (closed) {
          return;
        }
        void stream
          .writeSSE({
            event: 'heartbeat',
            data: JSON.stringify({ timestamp: new Date().toISOString() }),
          })
          .catch(() => {
            cleanup();
          });
      }, 15_000);
      heartbeatTimer.unref();

      await stream.writeSSE({
        event: 'connected',
        data: JSON.stringify({
          projects: hub.index.listSummaries().map((p) => p.id),
          timestamp: new Date().toISOString(),
        }),
      });

      await donePromise;
    });
  });

  app.all('/api/*', (c) => {
    return c.json({ error: 'API route not found.', code: 'NOT_FOUND' }, 404);
  });

  app.on(['GET', 'HEAD'], '*', async (c) => {
    const isHead = c.req.method === 'HEAD';
    const indexFallbackHtml = (): Response => {
      const projectCount = hub.index.listSummaries().length;
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Hangar Hub</title></head><body><h1>Hangar Central Hub</h1><p>API running on 127.0.0.1 (${projectCount} project(s) indexed). Build the Web UI with <code>npm run build:ui</code>.</p></body></html>`;
      return new Response(isHead ? null : html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    };

    let hasUiBundle = false;
    try {
      const indexStat = await fs.stat(path.join(uiDistDir, 'index.html'));
      hasUiBundle = indexStat.isFile();
    } catch {
      hasUiBundle = false;
    }

    if (!hasUiBundle) {
      return indexFallbackHtml();
    }

    const rawRelative = c.req.path.replace(/^\/+/, '').replace(/\/+$/, '');
    if (rawRelative.length > 0) {
      const safeFilePath = await resolveSafePath(uiDistDir, rawRelative, {
        allowMissing: true,
      });
      try {
        const stat = await fs.stat(safeFilePath);
        if (stat.isFile()) {
          const ext = path.extname(safeFilePath).toLowerCase();
          const mimeType =
            STATIC_MIME_BY_EXT[ext] ?? 'application/octet-stream';
          const cacheControl = rawRelative.startsWith('assets/')
            ? 'public, max-age=31536000, immutable'
            : ext === '.html'
              ? 'no-cache'
              : 'private, max-age=300';
          const bytes = isHead ? null : await fs.readFile(safeFilePath);
          return new Response(bytes, {
            status: 200,
            headers: {
              'Content-Type': mimeType,
              'Cache-Control': cacheControl,
              'X-Content-Type-Options': 'nosniff',
            },
          });
        }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw err;
        }
      }

      if (rawRelative.startsWith('assets/')) {
        return c.json({ error: 'Asset not found.', code: 'NOT_FOUND' }, 404);
      }
    }

    const safeIndexPath = await resolveSafePath(uiDistDir, 'index.html');
    const htmlBytes = isHead ? null : await fs.readFile(safeIndexPath);
    return new Response(htmlBytes, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  return app;
}

/**
 * Starts the Hangar Central Hub HTTP server strictly bound to `127.0.0.1`.
 */
export async function startHubServer(
  options?: StartHubServerOptions,
): Promise<RunningHubServer> {
  const host = '127.0.0.1' as const;
  const config = await readConfig(options?.configOptions);
  const requestedPort = options?.port ?? config.defaults.port;

  const hub = new HubService(options);
  await hub.start();

  const app = createHubApp(hub, { uiDistDir: options?.uiDistDir });
  const requestListener = getRequestListener(app.fetch);

  const server = http.createServer((req, res) => {
    if (req.url && hasRawTraversalSegment(req.url)) {
      res.writeHead(403, {
        'content-type': 'application/json; charset=utf-8',
      });
      res.end(
        JSON.stringify({
          error: 'Path traversal is not permitted.',
          code: 'PATH_TRAVERSAL',
        }),
      );
      return;
    }
    void requestListener(req, res);
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(requestedPort, host);
  }).catch(async (err) => {
    await hub.stop();
    throw err;
  });

  const addr = server.address() as AddressInfo;
  const boundPort = addr.port;
  const url = `http://${host}:${boundPort}`;

  const close = async (): Promise<void> => {
    await hub.stop();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  };

  return {
    server,
    hub,
    app,
    host,
    port: boundPort,
    url,
    close,
  };
}
