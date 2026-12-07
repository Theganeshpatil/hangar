import fs from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../core/atomic.js';
import { listGeneralDocs } from '../core/docs.js';
import {
  readAdrDoc,
  readProjectDoc,
  readTaskDoc,
} from '../core/frontmatter.js';
import type {
  AdrFrontmatter,
  ProjectEntry,
  ProjectFrontmatter,
  TaskFrontmatter,
} from '../core/schemas.js';
import { getTaskEditState, type TaskEditState } from '../core/tasks.js';
import type { GitStatus } from './git.js';
import {
  buildProjectSearchDocs,
  executeSearch,
  type IndexedSearchDoc,
  type SearchOptions,
  type SearchResponse,
} from './search.js';
import { resolveSafeRepoReadme } from './security.js';

export interface IndexedTask {
  id: string;
  fileName: string;
  relativePath: string;
  archived: boolean;
  editState: TaskEditState;
  contentHash: string;
  data: TaskFrontmatter;
  body: string;
}

export interface IndexedAdr {
  id: string;
  fileName: string;
  relativePath: string;
  contentHash: string;
  data: AdrFrontmatter;
  body: string;
}

export interface IndexedProgressEntry {
  date: string;
  taskId: string | null;
  summary: string;
  commit: string | null;
  rawLine: string;
}

export interface IndexedGeneralDoc {
  relativePath: string;
  name: string;
  contentHash: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface ReadmeMetadata {
  exists: boolean;
  sizeBytes: number;
  updatedAt: string | null;
  contentHash: string | null;
}

export interface ProjectMetrics {
  totalTasks: number;
  activeCount: number;
  openCount: number;
  notStartedCount: number;
  inProgressCount: number;
  blockedCount: number;
  doneActiveCount: number;
  archivedCount: number;
  completedCount: number;
  completionPercent: number;
}

export interface ParseIssue {
  relativePath: string;
  message: string;
}

export interface ProjectIndex {
  entry: ProjectEntry;
  canonicalDocsPath: string;
  projectDoc: {
    data: ProjectFrontmatter;
    body: string;
    contentHash: string;
  } | null;
  tasks: IndexedTask[];
  archivedTasks: IndexedTask[];
  decisions: IndexedAdr[];
  progress: {
    contentHash: string | null;
    entries: IndexedProgressEntry[];
  };
  generalDocs: IndexedGeneralDoc[];
  readme: ReadmeMetadata;
  git: GitStatus | null;
  metrics: ProjectMetrics;
  parseErrors: ParseIssue[];
  indexedAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  repoPath: string;
  docsPath: string;
  mode: ProjectEntry['mode'];
  addedAt: string;
  projectStatus: ProjectFrontmatter['status'] | null;
  projectPriority: ProjectFrontmatter['priority'] | null;
  stack: string[];
  metrics: ProjectMetrics;
  git: GitStatus | null;
  readme: ReadmeMetadata;
  parseErrorCount: number;
  indexedAt: string;
}

export interface ReindexResult {
  kind:
    | 'project'
    | 'task'
    | 'archived_task'
    | 'decision'
    | 'progress'
    | 'general_doc';
  relativePath: string;
  removed: boolean;
}

function parseNumericSuffix(id: string, prefix: string): number {
  const match = new RegExp(`^${prefix}-(\\d+)$`).exec(id);
  return match?.[1] ? Number.parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

function sortTasks(tasks: IndexedTask[]): IndexedTask[] {
  return [...tasks].sort((a, b) => {
    const diff = parseNumericSuffix(a.id, 'T') - parseNumericSuffix(b.id, 'T');
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}

function sortAdrs(adrs: IndexedAdr[]): IndexedAdr[] {
  return [...adrs].sort((a, b) => {
    const diff =
      parseNumericSuffix(a.id, 'ADR') - parseNumericSuffix(b.id, 'ADR');
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}

export function computeProjectMetrics(
  tasks: readonly IndexedTask[],
  archivedTasks: readonly IndexedTask[],
): ProjectMetrics {
  let notStartedCount = 0;
  let inProgressCount = 0;
  let blockedCount = 0;
  let doneActiveCount = 0;

  for (const task of tasks) {
    switch (task.data.status) {
      case 'not_started':
        notStartedCount += 1;
        break;
      case 'in_progress':
        inProgressCount += 1;
        break;
      case 'blocked':
        blockedCount += 1;
        break;
      case 'done':
        doneActiveCount += 1;
        break;
    }
  }

  const activeCount = tasks.length;
  const openCount = notStartedCount + inProgressCount + blockedCount;
  const archivedCount = archivedTasks.length;
  const completedCount = doneActiveCount + archivedCount;
  const totalTasks = activeCount + archivedCount;
  const completionPercent =
    totalTasks === 0 ? 0 : Math.round((completedCount / totalTasks) * 100);

  return {
    totalTasks,
    activeCount,
    openCount,
    notStartedCount,
    inProgressCount,
    blockedCount,
    doneActiveCount,
    archivedCount,
    completedCount,
    completionPercent,
  };
}

export function parseProgressEntries(raw: string): IndexedProgressEntry[] {
  const entries: IndexedProgressEntry[] = [];
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const match = /^- \*\*(\d{4}-\d{2}-\d{2})\*\*\s+[—–-]+\s+(.+)$/.exec(
      line.trim(),
    );
    if (!match?.[1] || !match[2]) {
      continue;
    }

    const date = match[1];
    let rest = match[2].trim();
    let taskId: string | null = null;
    let commit: string | null = null;

    const taskMatch = /^\(`?(T-\d{3,})`?\)\s+(.+)$/.exec(rest);
    if (taskMatch?.[1] && taskMatch[2]) {
      taskId = taskMatch[1];
      rest = taskMatch[2].trim();
    }

    const commitMatch = /^(.+?)\s+\(`?([0-9a-fA-F]{4,40})`?\)$/.exec(rest);
    if (commitMatch?.[1] && commitMatch[2]) {
      rest = commitMatch[1].trim();
      commit = commitMatch[2];
    }

    entries.push({
      date,
      taskId,
      summary: rest,
      commit,
      rawLine: line,
    });
  }

  return entries;
}

async function readReadmeMetadata(repoPath: string): Promise<ReadmeMetadata> {
  try {
    const readmePath = await resolveSafeRepoReadme(repoPath);
    if (!readmePath) {
      return {
        exists: false,
        sizeBytes: 0,
        updatedAt: null,
        contentHash: null,
      };
    }
    const [bytes, stat] = await Promise.all([
      fs.readFile(readmePath),
      fs.stat(readmePath),
    ]);
    return {
      exists: true,
      sizeBytes: bytes.byteLength,
      updatedAt: stat.mtime.toISOString(),
      contentHash: sha256(bytes),
    };
  } catch {
    return {
      exists: false,
      sizeBytes: 0,
      updatedAt: null,
      contentHash: null,
    };
  }
}

async function listMarkdownFiles(dirPath: string): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw err;
  }

  return entries
    .filter(
      (entry) =>
        !entry.name.startsWith('.') &&
        entry.isFile() &&
        entry.name.endsWith('.md'),
    )
    .map((entry) => entry.name)
    .sort();
}

function toPosixRelative(rootDir: string, targetPath: string): string | null {
  const rel = path.relative(rootDir, targetPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return rel.split(path.sep).join('/');
}

function hasHiddenOrTempSegment(relativePath: string): boolean {
  const segments = relativePath.split('/');
  return segments.some(
    (seg) => seg.startsWith('.') || seg.includes('.tmp.'),
  );
}

/**
 * In-memory index of all registered Hangar projects, supporting full indexing
 * and debounced per-file incremental re-indexing.
 */
export class HubIndex {
  private readonly projects = new Map<string, ProjectIndex>();
  private readonly generalDocTexts = new Map<string, Map<string, string>>();
  private readonly searchDocsByProject = new Map<string, IndexedSearchDoc[]>();
  private order: string[] = [];

  private rebuildSearchDocs(projectId: string): void {
    const project = this.projects.get(projectId);
    if (!project) {
      this.searchDocsByProject.delete(projectId);
      return;
    }
    const docTexts =
      this.generalDocTexts.get(projectId) ?? new Map<string, string>();
    this.searchDocsByProject.set(
      projectId,
      buildProjectSearchDocs(project, docTexts),
    );
  }

  search(options: SearchOptions): SearchResponse {
    return executeSearch(this.searchDocsByProject, this.order, options);
  }

  setOrder(projectIds: readonly string[]): void {
    this.order = [...projectIds];
  }

  getProject(projectId: string): ProjectIndex | undefined {
    return this.projects.get(projectId);
  }

  listProjects(): ProjectIndex[] {
    const ordered: ProjectIndex[] = [];
    const seen = new Set<string>();

    for (const id of this.order) {
      const project = this.projects.get(id);
      if (project && !seen.has(id)) {
        seen.add(id);
        ordered.push(project);
      }
    }

    const remaining = [...this.projects.keys()]
      .filter((id) => !seen.has(id))
      .sort();
    for (const id of remaining) {
      const project = this.projects.get(id);
      if (project) {
        ordered.push(project);
      }
    }

    return ordered;
  }

  removeProject(projectId: string): boolean {
    this.order = this.order.filter((id) => id !== projectId);
    this.generalDocTexts.delete(projectId);
    this.searchDocsByProject.delete(projectId);
    return this.projects.delete(projectId);
  }

  getSummary(projectId: string): ProjectSummary | undefined {
    const project = this.projects.get(projectId);
    return project ? this.toSummary(project) : undefined;
  }

  listSummaries(): ProjectSummary[] {
    return this.listProjects().map((project) => this.toSummary(project));
  }

  setGitStatus(projectId: string, git: GitStatus): boolean {
    const project = this.projects.get(projectId);
    if (!project) {
      return false;
    }
    project.git = git;
    return true;
  }

  private toSummary(project: ProjectIndex): ProjectSummary {
    return {
      id: project.entry.id,
      name: project.projectDoc?.data.name ?? project.entry.name,
      repoPath: project.entry.repoPath,
      docsPath: project.entry.docsPath,
      mode: project.entry.mode,
      addedAt: project.entry.addedAt,
      projectStatus: project.projectDoc?.data.status ?? null,
      projectPriority: project.projectDoc?.data.priority ?? null,
      stack: project.projectDoc?.data.stack ?? [],
      metrics: project.metrics,
      git: project.git,
      readme: project.readme,
      parseErrorCount: project.parseErrors.length,
      indexedAt: project.indexedAt,
    };
  }

  async indexProject(
    entry: ProjectEntry,
    existingGit?: GitStatus | null,
  ): Promise<ProjectIndex> {
    let canonicalDocsPath = entry.docsPath;
    try {
      canonicalDocsPath = await fs.realpath(entry.docsPath);
    } catch {
      canonicalDocsPath = path.resolve(entry.docsPath);
    }

    const parseErrors: ParseIssue[] = [];
    const recordError = (relativePath: string, err: unknown): void => {
      parseErrors.push({
        relativePath,
        message: err instanceof Error ? err.message : String(err),
      });
    };

    // 1. project.md
    let projectDoc: ProjectIndex['projectDoc'] = null;
    try {
      const parsed = await readProjectDoc(path.join(canonicalDocsPath, 'project.md'));
      projectDoc = {
        data: parsed.data,
        body: parsed.body,
        contentHash: parsed.contentHash,
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        recordError('project.md', err);
      }
    }

    // 2. tasks/*.md
    const activeFiles = await listMarkdownFiles(path.join(canonicalDocsPath, 'tasks'));
    const tasks: IndexedTask[] = [];
    for (const fileName of activeFiles) {
      const relativePath = `tasks/${fileName}`;
      try {
        const doc = await readTaskDoc(path.join(canonicalDocsPath, relativePath));
        tasks.push({
          id: doc.data.id,
          fileName,
          relativePath,
          archived: false,
          editState: getTaskEditState({ status: doc.data.status, archived: false }),
          contentHash: doc.contentHash,
          data: doc.data,
          body: doc.body,
        });
      } catch (err) {
        recordError(relativePath, err);
      }
    }

    // 3. tasks/archive/*.md
    const archiveFiles = await listMarkdownFiles(
      path.join(canonicalDocsPath, 'tasks', 'archive'),
    );
    const archivedTasks: IndexedTask[] = [];
    for (const fileName of archiveFiles) {
      const relativePath = `tasks/archive/${fileName}`;
      try {
        const doc = await readTaskDoc(path.join(canonicalDocsPath, relativePath));
        archivedTasks.push({
          id: doc.data.id,
          fileName,
          relativePath,
          archived: true,
          editState: getTaskEditState({ status: doc.data.status, archived: true }),
          contentHash: doc.contentHash,
          data: doc.data,
          body: doc.body,
        });
      } catch (err) {
        recordError(relativePath, err);
      }
    }

    // 4. decisions/*.md
    const decisionFiles = await listMarkdownFiles(
      path.join(canonicalDocsPath, 'decisions'),
    );
    const decisions: IndexedAdr[] = [];
    for (const fileName of decisionFiles) {
      const relativePath = `decisions/${fileName}`;
      try {
        const doc = await readAdrDoc(path.join(canonicalDocsPath, relativePath));
        decisions.push({
          id: doc.data.id,
          fileName,
          relativePath,
          contentHash: doc.contentHash,
          data: doc.data,
          body: doc.body,
        });
      } catch (err) {
        recordError(relativePath, err);
      }
    }

    // 5. progress.md
    let progress: ProjectIndex['progress'] = {
      contentHash: null,
      entries: [],
    };
    try {
      const bytes = await fs.readFile(path.join(canonicalDocsPath, 'progress.md'));
      progress = {
        contentHash: sha256(bytes),
        entries: parseProgressEntries(bytes.toString('utf8')),
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        recordError('progress.md', err);
      }
    }

    // 6. General non-task docs
    const generalEntries = await listGeneralDocs(canonicalDocsPath);
    const generalDocs: IndexedGeneralDoc[] = [];
    const docTexts = new Map<string, string>();
    for (const docEntry of generalEntries) {
      try {
        const [bytes, stat] = await Promise.all([
          fs.readFile(docEntry.absolutePath),
          fs.stat(docEntry.absolutePath),
        ]);
        docTexts.set(docEntry.relativePath, bytes.toString('utf8'));
        generalDocs.push({
          relativePath: docEntry.relativePath,
          name: docEntry.name,
          contentHash: sha256(bytes),
          sizeBytes: bytes.byteLength,
          updatedAt: stat.mtime.toISOString(),
        });
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          recordError(docEntry.relativePath, err);
        }
      }
    }

    // 7. Optional read-only README metadata
    const readme = await readReadmeMetadata(entry.repoPath);

    const sortedTasks = sortTasks(tasks);
    const sortedArchived = sortTasks(archivedTasks);
    const index: ProjectIndex = {
      entry,
      canonicalDocsPath,
      projectDoc,
      tasks: sortedTasks,
      archivedTasks: sortedArchived,
      decisions: sortAdrs(decisions),
      progress,
      generalDocs,
      readme,
      git: existingGit !== undefined ? existingGit : (this.projects.get(entry.id)?.git ?? null),
      metrics: computeProjectMetrics(sortedTasks, sortedArchived),
      parseErrors,
      indexedAt: new Date().toISOString(),
    };

    this.projects.set(entry.id, index);
    this.generalDocTexts.set(entry.id, docTexts);
    this.rebuildSearchDocs(entry.id);
    return index;
  }

  /**
   * Incrementally re-indexes a single `.md` file inside a registered project's `docsPath`.
   */
  async reindexFile(
    projectId: string,
    absoluteFilePath: string,
  ): Promise<ReindexResult | null> {
    const project = this.projects.get(projectId);
    if (!project) {
      return null;
    }

    let resolvedPath = path.resolve(absoluteFilePath);
    try {
      resolvedPath = await fs.realpath(resolvedPath);
    } catch {
      // File may have been deleted; keep resolvedPath for relative matching.
    }

    const relativePath = toPosixRelative(project.canonicalDocsPath, resolvedPath);
    if (
      !relativePath ||
      hasHiddenOrTempSegment(relativePath) ||
      !relativePath.endsWith('.md')
    ) {
      return null;
    }

    const clearIssue = () => {
      project.parseErrors = project.parseErrors.filter(
        (issue) => issue.relativePath !== relativePath,
      );
    };
    const setIssue = (err: unknown) => {
      clearIssue();
      project.parseErrors.push({
        relativePath,
        message: err instanceof Error ? err.message : String(err),
      });
    };

    const fullPath = path.join(project.canonicalDocsPath, relativePath);
    let removed = false;
    let kind: ReindexResult['kind'];

    if (relativePath === 'project.md') {
      kind = 'project';
      clearIssue();
      try {
        const parsed = await readProjectDoc(fullPath);
        project.projectDoc = {
          data: parsed.data,
          body: parsed.body,
          contentHash: parsed.contentHash,
        };
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          project.projectDoc = null;
          removed = true;
        } else {
          setIssue(err);
        }
      }
    } else if (relativePath === 'progress.md') {
      kind = 'progress';
      clearIssue();
      try {
        const bytes = await fs.readFile(fullPath);
        project.progress = {
          contentHash: sha256(bytes),
          entries: parseProgressEntries(bytes.toString('utf8')),
        };
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          project.progress = { contentHash: null, entries: [] };
          removed = true;
        } else {
          setIssue(err);
        }
      }
    } else if (/^tasks\/[^/]+\.md$/.test(relativePath)) {
      kind = 'task';
      clearIssue();
      const fileName = path.posix.basename(relativePath);
      project.tasks = project.tasks.filter(
        (t) => t.relativePath !== relativePath,
      );
      try {
        const doc = await readTaskDoc(fullPath);
        project.tasks = sortTasks([
          ...project.tasks,
          {
            id: doc.data.id,
            fileName,
            relativePath,
            archived: false,
            editState: getTaskEditState({ status: doc.data.status, archived: false }),
            contentHash: doc.contentHash,
            data: doc.data,
            body: doc.body,
          },
        ]);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          removed = true;
        } else {
          setIssue(err);
        }
      }
    } else if (/^tasks\/archive\/[^/]+\.md$/.test(relativePath)) {
      kind = 'archived_task';
      clearIssue();
      const fileName = path.posix.basename(relativePath);
      project.archivedTasks = project.archivedTasks.filter(
        (t) => t.relativePath !== relativePath,
      );
      try {
        const doc = await readTaskDoc(fullPath);
        project.archivedTasks = sortTasks([
          ...project.archivedTasks,
          {
            id: doc.data.id,
            fileName,
            relativePath,
            archived: true,
            editState: getTaskEditState({ status: doc.data.status, archived: true }),
            contentHash: doc.contentHash,
            data: doc.data,
            body: doc.body,
          },
        ]);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          removed = true;
        } else {
          setIssue(err);
        }
      }
    } else if (/^decisions\/[^/]+\.md$/.test(relativePath)) {
      kind = 'decision';
      clearIssue();
      const fileName = path.posix.basename(relativePath);
      project.decisions = project.decisions.filter(
        (d) => d.relativePath !== relativePath,
      );
      try {
        const doc = await readAdrDoc(fullPath);
        project.decisions = sortAdrs([
          ...project.decisions,
          {
            id: doc.data.id,
            fileName,
            relativePath,
            contentHash: doc.contentHash,
            data: doc.data,
            body: doc.body,
          },
        ]);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          removed = true;
        } else {
          setIssue(err);
        }
      }
    } else if (
      relativePath.startsWith('tasks/') ||
      relativePath.startsWith('decisions/') ||
      relativePath.startsWith('assets/')
    ) {
      return null;
    } else {
      kind = 'general_doc';
      clearIssue();
      project.generalDocs = project.generalDocs.filter(
        (d) => d.relativePath !== relativePath,
      );
      let docTexts = this.generalDocTexts.get(projectId);
      if (!docTexts) {
        docTexts = new Map<string, string>();
        this.generalDocTexts.set(projectId, docTexts);
      }
      docTexts.delete(relativePath);
      try {
        const lstat = await fs.lstat(fullPath);
        if (!lstat.isSymbolicLink() && lstat.isFile()) {
          const bytes = await fs.readFile(fullPath);
          docTexts.set(relativePath, bytes.toString('utf8'));
          project.generalDocs = [
            ...project.generalDocs,
            {
              relativePath,
              name: path.posix.basename(relativePath),
              contentHash: sha256(bytes),
              sizeBytes: bytes.byteLength,
              updatedAt: lstat.mtime.toISOString(),
            },
          ].sort((a, b) =>
            a.relativePath < b.relativePath
              ? -1
              : a.relativePath > b.relativePath
                ? 1
                : 0,
          );
        } else {
          removed = true;
        }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          removed = true;
        } else {
          setIssue(err);
        }
      }
    }

    project.metrics = computeProjectMetrics(project.tasks, project.archivedTasks);
    project.indexedAt = new Date().toISOString();
    this.rebuildSearchDocs(projectId);

    return { kind, relativePath, removed };
  }
}
