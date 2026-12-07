import fs from 'node:fs/promises';
import path from 'node:path';
import { atomicWriteFile } from './atomic.js';
import {
  addProject,
  readConfig,
  resolveShadowRoot,
  type ConfigOptions,
} from './config.js';
import { NotFoundError, StorageError } from './errors.js';
import { readProjectDoc, serializeFrontmatter } from './frontmatter.js';
import { formatLocalIsoDate } from './progress.js';
import {
  SlugSchema,
  StorageModeSchema,
  type HangarConfig,
  type ProjectEntry,
  type StorageMode,
} from './schemas.js';
import { slugifyTitle } from './tasks.js';

export interface InitProjectOptions {
  mode?: StorageMode;
  id?: string;
  name?: string;
  configOptions?: ConfigOptions;
}

export interface InitProjectResult {
  project: ProjectEntry;
  created: {
    symlinkCreated: boolean;
    gitExcludeUpdated: boolean;
  };
}

export interface ImportProjectOptions {
  id?: string;
  name?: string;
  mode?: StorageMode;
  docsPath?: string;
  configOptions?: ConfigOptions;
}

function humanizeName(raw: string): string {
  const words = raw
    .split(/[-_\s]+/)
    .map((w) => w.trim())
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return words.length > 0 ? words.join(' ') : 'Project';
}

async function resolveCanonicalDirectory(targetDir: string): Promise<string> {
  let stat;
  try {
    stat = await fs.stat(targetDir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new StorageError(`Directory does not exist: ${targetDir}`, targetDir);
    }
    throw err;
  }
  if (!stat.isDirectory()) {
    throw new StorageError(`Path is not a directory: ${targetDir}`, targetDir);
  }
  return fs.realpath(targetDir);
}

async function resolveGitDir(repoPath: string): Promise<string | null> {
  const dotGitPath = path.join(repoPath, '.git');
  let stat;
  try {
    stat = await fs.lstat(dotGitPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  if (stat.isDirectory()) {
    return dotGitPath;
  }

  if (stat.isFile()) {
    const content = await fs.readFile(dotGitPath, 'utf8');
    const match = /^gitdir:\s*(.+)$/m.exec(content);
    if (match?.[1]) {
      return path.resolve(repoPath, match[1].trim());
    }
  }

  return null;
}

/**
 * Idempotently appends `entry` (default `.hangar`) to `<repoPath>/.git/info/exclude`
 * when `<repoPath>` is a Git repository or worktree.
 */
export async function ensureGitInfoExclude(
  repoPath: string,
  entry = '.hangar',
): Promise<boolean> {
  const gitDir = await resolveGitDir(repoPath);
  if (!gitDir) {
    return false;
  }

  const excludePath = path.join(gitDir, 'info', 'exclude');
  let existing = '';
  try {
    existing = await fs.readFile(excludePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }

  const lines = existing.split(/\r?\n/).map((line) => line.trim());
  if (lines.includes(entry) || lines.includes(`/${entry}`)) {
    return false;
  }

  const needsLeadingNewline = existing.length > 0 && !existing.endsWith('\n');
  const nextContent = `${existing}${needsLeadingNewline ? '\n' : ''}${entry}\n`;
  await atomicWriteFile(excludePath, nextContent);
  return true;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function scaffoldDocsLayout(
  docsPath: string,
  meta: { id: string; name: string; mode: StorageMode; today: string },
): Promise<void> {
  await Promise.all([
    fs.mkdir(path.join(docsPath, 'tasks', 'archive'), { recursive: true }),
    fs.mkdir(path.join(docsPath, 'decisions'), { recursive: true }),
    fs.mkdir(path.join(docsPath, 'assets'), { recursive: true }),
  ]);

  const projectMdPath = path.join(docsPath, 'project.md');
  if (!(await fileExists(projectMdPath))) {
    const projectContent = serializeFrontmatter(
      {
        id: meta.id,
        name: meta.name,
        status: 'active',
        priority: 'medium',
        created: meta.today,
        updated: meta.today,
      },
      `\n## Overview\n\nProject tracking initialized by Hangar (\`${meta.mode}\` mode).\n`,
    );
    await atomicWriteFile(projectMdPath, projectContent);
  }

  const progressMdPath = path.join(docsPath, 'progress.md');
  if (!(await fileExists(progressMdPath))) {
    const progressContent = `# Progress Log\n\n- **${meta.today}** — Initialized Hangar tracking (\`${meta.mode}\` mode).\n`;
    await atomicWriteFile(progressMdPath, progressContent);
  }
}

/**
 * Initializes Hangar storage in `targetDir` (`in-repo`, `shadow`, or `shadow-symlink`)
 * and registers the project in `config.json`.
 */
export async function initProject(
  targetDir: string,
  options?: InitProjectOptions,
): Promise<InitProjectResult> {
  const repoPath = await resolveCanonicalDirectory(path.resolve(targetDir));

  const modeParsed = StorageModeSchema.safeParse(options?.mode ?? 'in-repo');
  if (!modeParsed.success) {
    throw new StorageError(
      `Invalid storage mode "${String(options?.mode)}". Expected in-repo, shadow, or shadow-symlink.`,
      repoPath,
    );
  }
  const mode = modeParsed.data;

  const rawId = options?.id ?? slugifyTitle(path.basename(repoPath));
  const idParsed = SlugSchema.safeParse(rawId);
  if (!idParsed.success) {
    throw new StorageError(
      `Invalid project id "${rawId}". Must match ^[a-z0-9][a-z0-9-]*$.`,
      repoPath,
    );
  }
  const id = idParsed.data;
  const name = options?.name?.trim() || humanizeName(path.basename(repoPath));

  const config = await readConfig(options?.configOptions);
  if (config.projects.some((existing) => existing.id === id)) {
    throw new StorageError(
      `Project "${id}" is already registered in config.json.`,
      repoPath,
    );
  }

  const targetDocsPath =
    mode === 'in-repo'
      ? path.join(repoPath, 'docs')
      : path.join(resolveShadowRoot(config), id);

  const symlinkPath = path.join(repoPath, '.hangar');
  let symlinkAlreadyMatches = false;

  if (mode === 'shadow-symlink') {
    let existingLstat: Awaited<ReturnType<typeof fs.lstat>> | null = null;
    try {
      existingLstat = await fs.lstat(symlinkPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }

    if (existingLstat !== null) {
      if (!existingLstat.isSymbolicLink()) {
        throw new StorageError(
          `Cannot initialize shadow-symlink mode: ${symlinkPath} already exists as a real ${existingLstat.isDirectory() ? 'directory' : 'file'} (not a symlink). Move or remove it before retrying.`,
          symlinkPath,
        );
      }
      const rawTarget = await fs.readlink(symlinkPath);
      const resolvedExistingTarget = path.resolve(
        path.dirname(symlinkPath),
        rawTarget,
      );
      if (resolvedExistingTarget !== path.resolve(targetDocsPath)) {
        throw new StorageError(
          `Cannot initialize shadow-symlink mode: ${symlinkPath} is already a symlink pointing to ${resolvedExistingTarget} instead of ${targetDocsPath}.`,
          symlinkPath,
        );
      }
      symlinkAlreadyMatches = true;
    }
  }

  const today = formatLocalIsoDate();
  await scaffoldDocsLayout(targetDocsPath, { id, name, mode, today });
  const canonicalDocsPath = await fs.realpath(targetDocsPath);

  let symlinkCreated = false;
  let gitExcludeUpdated = false;

  if (mode === 'shadow-symlink') {
    if (!symlinkAlreadyMatches) {
      await fs.symlink(canonicalDocsPath, symlinkPath, 'dir');
      symlinkCreated = true;
    }
    gitExcludeUpdated = await ensureGitInfoExclude(repoPath, '.hangar');
  }

  const project: ProjectEntry = {
    id,
    name,
    repoPath,
    docsPath: canonicalDocsPath,
    mode,
    addedAt: new Date().toISOString(),
  };

  await addProject(project, options?.configOptions);

  return {
    project,
    created: {
      symlinkCreated,
      gitExcludeUpdated,
    },
  };
}

/**
 * Registers an existing `docs/` or `.hangar/` repository into `config.json`.
 */
export async function importProject(
  targetPath: string,
  options?: ImportProjectOptions,
): Promise<ProjectEntry> {
  const repoPath = await resolveCanonicalDirectory(path.resolve(targetPath));

  let mode: StorageMode;
  let docsPath: string;

  if (options?.docsPath) {
    docsPath = await resolveCanonicalDirectory(path.resolve(options.docsPath));
    if (options.mode) {
      const parsed = StorageModeSchema.safeParse(options.mode);
      if (!parsed.success) {
        throw new StorageError(
          `Invalid storage mode "${String(options.mode)}".`,
          docsPath,
        );
      }
      mode = parsed.data;
    } else {
      mode =
        docsPath === path.join(repoPath, 'docs') ? 'in-repo' : 'shadow';
    }
  } else {
    const dotHangarPath = path.join(repoPath, '.hangar');
    const inRepoDocsPath = path.join(repoPath, 'docs');

    let dotHangarStat: Awaited<ReturnType<typeof fs.lstat>> | null = null;
    try {
      dotHangarStat = await fs.lstat(dotHangarPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }

    if (dotHangarStat !== null) {
      docsPath = await resolveCanonicalDirectory(dotHangarPath);
      mode =
        options?.mode ??
        (dotHangarStat.isSymbolicLink() ? 'shadow-symlink' : 'in-repo');
    } else {
      try {
        docsPath = await resolveCanonicalDirectory(inRepoDocsPath);
        mode = options?.mode ?? 'in-repo';
      } catch {
        throw new StorageError(
          `No Hangar docs/ or .hangar found in ${repoPath}. Run "hangar init" to scaffold a new project.`,
          repoPath,
        );
      }
    }
  }

  let detectedId: string | undefined;
  let detectedName: string | undefined;
  try {
    const projectDoc = await readProjectDoc(path.join(docsPath, 'project.md'));
    detectedId = projectDoc.data.id;
    detectedName = projectDoc.data.name;
  } catch {
    // Fallback to directory-derived metadata if project.md is absent or incomplete.
  }

  const rawId = options?.id ?? detectedId ?? slugifyTitle(path.basename(repoPath));
  const idParsed = SlugSchema.safeParse(rawId);
  if (!idParsed.success) {
    throw new StorageError(
      `Invalid project id "${rawId}". Must match ^[a-z0-9][a-z0-9-]*$.`,
      repoPath,
    );
  }

  const name =
    options?.name?.trim() || detectedName || humanizeName(path.basename(repoPath));

  const project: ProjectEntry = {
    id: idParsed.data,
    name,
    repoPath,
    docsPath,
    mode,
    addedAt: new Date().toISOString(),
  };

  await addProject(project, options?.configOptions);
  return project;
}

function isWithinDirectory(candidate: string, root: string): boolean {
  return candidate === root || candidate.startsWith(`${root}${path.sep}`);
}

/**
 * Resolves the active project either by explicit `--project <id>` or by
 * matching `cwd` against registered `repoPath` / `docsPath` roots.
 */
export async function resolveActiveProject(options?: {
  cwd?: string;
  projectId?: string;
  configOptions?: ConfigOptions;
}): Promise<{ project: ProjectEntry; config: HangarConfig }> {
  const config = await readConfig(options?.configOptions);

  if (options?.projectId) {
    const found = config.projects.find((p) => p.id === options.projectId);
    if (!found) {
      throw new NotFoundError(
        `Project "${options.projectId}" is not registered in config.json.`,
        options.projectId,
      );
    }
    return { project: found, config };
  }

  const rawCwd = path.resolve(options?.cwd ?? process.cwd());
  let cwd: string;
  try {
    cwd = await fs.realpath(rawCwd);
  } catch {
    cwd = rawCwd;
  }

  let bestProject: ProjectEntry | undefined;
  let bestScore = -1;

  for (const project of config.projects) {
    for (const root of [project.repoPath, project.docsPath]) {
      let canonicalRoot = root;
      try {
        canonicalRoot = await fs.realpath(root);
      } catch {
        // Keep stored path when root is temporarily unavailable.
      }
      if (isWithinDirectory(cwd, canonicalRoot)) {
        if (canonicalRoot.length > bestScore) {
          bestScore = canonicalRoot.length;
          bestProject = project;
        }
      }
    }
  }

  if (!bestProject) {
    throw new NotFoundError(
      `No registered Hangar project found for ${cwd}. Run "hangar init" or "hangar import ." first, or pass --project <id>.`,
      cwd,
    );
  }

  return { project: bestProject, config };
}
