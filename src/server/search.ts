import type { ProjectIndex } from './indexer.js';

export const SEARCH_RESULT_TYPES = [
  'task',
  'archived_task',
  'decision',
  'progress',
  'doc',
  'project',
] as const;

export type SearchResultType = (typeof SEARCH_RESULT_TYPES)[number];

export interface SearchHit {
  type: SearchResultType;
  projectId: string;
  projectName: string;
  id: string | null;
  title: string;
  relativePath: string;
  snippet: string;
  score: number;
  archived?: boolean;
  status?: string;
  priority?: string;
  milestone?: string;
  tags?: string[];
  date?: string;
  commit?: string | null;
  progressIndex?: number;
}

export interface SearchOptions {
  query: string;
  types?: SearchResultType[];
  projectId?: string;
  limit?: number;
}

export interface SearchResponse {
  query: string;
  total: number;
  elapsedMs: number;
  hits: SearchHit[];
}

export interface IndexedSearchDoc {
  type: SearchResultType;
  projectId: string;
  projectName: string;
  id: string | null;
  title: string;
  relativePath: string;
  body: string;
  archived?: boolean;
  status?: string;
  priority?: string;
  milestone?: string;
  tags?: string[];
  date?: string;
  commit?: string | null;
  progressIndex?: number;
  // Pre-lowercased fields for sub-50ms in-memory scanning
  idLower: string;
  titleLower: string;
  tagsLower: string;
  milestoneLower: string;
  commitLower: string;
  relativePathLower: string;
  projectNameLower: string;
  bodyLower: string;
  combinedLower: string;
}

const TYPE_TIEBREAK_BOOST: Record<SearchResultType, number> = {
  task: 3,
  decision: 2,
  doc: 2,
  project: 2,
  progress: 1,
  archived_task: 0,
};

function createIndexedSearchDoc(
  fields: Omit<
    IndexedSearchDoc,
    | 'idLower'
    | 'titleLower'
    | 'tagsLower'
    | 'milestoneLower'
    | 'commitLower'
    | 'relativePathLower'
    | 'projectNameLower'
    | 'bodyLower'
    | 'combinedLower'
  >,
): IndexedSearchDoc {
  const idLower = (fields.id ?? '').toLowerCase();
  const titleLower = fields.title.toLowerCase();
  const tagsLower = (fields.tags ?? []).join(' ').toLowerCase();
  const milestoneLower = (fields.milestone ?? '').toLowerCase();
  const commitLower = (fields.commit ?? '').toLowerCase();
  const relativePathLower = fields.relativePath.toLowerCase();
  const projectNameLower = fields.projectName.toLowerCase();
  const bodyLower = fields.body.toLowerCase();
  const combinedLower = [
    idLower,
    titleLower,
    tagsLower,
    milestoneLower,
    commitLower,
    relativePathLower,
    projectNameLower,
    bodyLower,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    ...fields,
    idLower,
    titleLower,
    tagsLower,
    milestoneLower,
    commitLower,
    relativePathLower,
    projectNameLower,
    bodyLower,
    combinedLower,
  };
}

function extractMarkdownTitle(markdown: string, fallback: string): string {
  const match = /^#\s+(.+?)\s*$/m.exec(markdown);
  if (match?.[1]) {
    const clean = match[1].replace(/\s+#+\s*$/, '').trim();
    if (clean.length > 0) {
      return clean;
    }
  }
  return fallback;
}

function cleanSnippetSource(raw: string): string {
  return raw
    .replace(/```[^\n]*\n?/g, ' ')
    .replace(/`+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSnippet(
  doc: IndexedSearchDoc,
  tokens: readonly string[],
  maxLength = 180,
): string {
  const cleaned = cleanSnippetSource(doc.body);
  if (!cleaned) {
    return doc.milestone
      ? `${doc.milestone}${doc.tags?.length ? ` · ${doc.tags.map((t) => `#${t}`).join(' ')}` : ''}`
      : doc.relativePath;
  }

  const cleanedLower = cleaned.toLowerCase();
  let firstMatchIdx = -1;
  for (const token of tokens) {
    const idx = cleanedLower.indexOf(token);
    if (idx !== -1 && (firstMatchIdx === -1 || idx < firstMatchIdx)) {
      firstMatchIdx = idx;
    }
  }

  if (firstMatchIdx === -1) {
    return cleaned.length <= maxLength
      ? cleaned
      : `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
  }

  const halfWindow = Math.floor(maxLength / 2);
  let start = Math.max(0, firstMatchIdx - Math.floor(halfWindow * 0.6));
  if (start > 0) {
    const nextSpace = cleaned.indexOf(' ', start);
    if (nextSpace !== -1 && nextSpace - start < 24 && nextSpace < firstMatchIdx) {
      start = nextSpace + 1;
    }
  }

  let end = Math.min(cleaned.length, start + maxLength);
  if (end < cleaned.length) {
    const lastSpace = cleaned.lastIndexOf(' ', end);
    if (lastSpace > start + Math.floor(maxLength * 0.5)) {
      end = lastSpace;
    }
  }

  const prefix = start > 0 ? '…' : '';
  const suffix = end < cleaned.length ? '…' : '';
  return `${prefix}${cleaned.slice(start, end).trim()}${suffix}`;
}

function scoreDoc(doc: IndexedSearchDoc, tokens: readonly string[]): number {
  for (const token of tokens) {
    if (!doc.combinedLower.includes(token)) {
      return 0;
    }
  }

  let score = 0;
  for (const token of tokens) {
    if (doc.idLower && doc.idLower === token) {
      score += 120;
    } else if (doc.idLower && doc.idLower.startsWith(token)) {
      score += 95;
    } else if (doc.idLower && doc.idLower.includes(token)) {
      score += 80;
    }

    if (doc.titleLower.startsWith(token)) {
      score += 85;
    } else if (doc.titleLower.includes(token)) {
      score += 65;
    }

    if (
      doc.tagsLower.includes(token) ||
      doc.milestoneLower.includes(token) ||
      doc.commitLower.includes(token)
    ) {
      score += 55;
    }

    if (
      doc.relativePathLower.includes(token) ||
      doc.projectNameLower.includes(token)
    ) {
      score += 40;
    }

    if (doc.bodyLower.includes(token)) {
      score += 25;
    }
  }

  return score + TYPE_TIEBREAK_BOOST[doc.type];
}

/**
 * Builds pre-normalized search documents for all searchable entities within a project.
 */
export function buildProjectSearchDocs(
  project: ProjectIndex,
  generalDocTexts: ReadonlyMap<string, string>,
): IndexedSearchDoc[] {
  const projectId = project.entry.id;
  const projectName = project.projectDoc?.data.name ?? project.entry.name;
  const docs: IndexedSearchDoc[] = [];

  for (const task of project.tasks) {
    docs.push(
      createIndexedSearchDoc({
        type: 'task',
        projectId,
        projectName,
        id: task.id,
        title: task.data.title,
        relativePath: task.relativePath,
        body: task.body,
        archived: false,
        status: task.data.status,
        priority: task.data.priority,
        milestone: task.data.milestone,
        tags: task.data.tags,
        date: task.data.updated,
        commit: task.data.commit ?? null,
      }),
    );
  }

  for (const task of project.archivedTasks) {
    docs.push(
      createIndexedSearchDoc({
        type: 'archived_task',
        projectId,
        projectName,
        id: task.id,
        title: task.data.title,
        relativePath: task.relativePath,
        body: task.body,
        archived: true,
        status: task.data.status,
        priority: task.data.priority,
        milestone: task.data.milestone,
        tags: task.data.tags,
        date: task.data.completed ?? task.data.updated,
        commit: task.data.commit ?? null,
      }),
    );
  }

  for (const adr of project.decisions) {
    docs.push(
      createIndexedSearchDoc({
        type: 'decision',
        projectId,
        projectName,
        id: adr.id,
        title: adr.data.title,
        relativePath: adr.relativePath,
        body: adr.body,
        status: adr.data.status,
        date: adr.data.date,
      }),
    );
  }

  project.progress.entries.forEach((entry, idx) => {
    docs.push(
      createIndexedSearchDoc({
        type: 'progress',
        projectId,
        projectName,
        id: entry.taskId,
        title: entry.summary,
        relativePath: 'progress.md',
        body: entry.rawLine,
        date: entry.date,
        commit: entry.commit,
        progressIndex: idx,
      }),
    );
  });

  for (const docMeta of project.generalDocs) {
    const body = generalDocTexts.get(docMeta.relativePath) ?? '';
    docs.push(
      createIndexedSearchDoc({
        type: 'doc',
        projectId,
        projectName,
        id: null,
        title: extractMarkdownTitle(body, docMeta.name),
        relativePath: docMeta.relativePath,
        body,
        date: docMeta.updatedAt.slice(0, 10),
      }),
    );
  }

  if (project.projectDoc) {
    docs.push(
      createIndexedSearchDoc({
        type: 'project',
        projectId,
        projectName,
        id: projectId,
        title: project.projectDoc.data.name,
        relativePath: 'project.md',
        body: project.projectDoc.body,
        status: project.projectDoc.data.status,
        priority: project.projectDoc.data.priority,
        tags: project.projectDoc.data.stack,
        date: project.projectDoc.data.updated,
      }),
    );
  }

  return docs;
}

/**
 * Executes a zero-I/O in-memory cross-repo search across pre-normalized project documents.
 */
export function executeSearch(
  docsByProject: ReadonlyMap<string, readonly IndexedSearchDoc[]>,
  projectOrder: readonly string[],
  options: SearchOptions,
): SearchResponse {
  const t0 = performance.now();
  const trimmedQuery = options.query.trim();
  const tokens = trimmedQuery.toLowerCase().split(/\s+/).filter(Boolean);

  if (tokens.length === 0) {
    return {
      query: trimmedQuery,
      total: 0,
      elapsedMs: Number((performance.now() - t0).toFixed(2)),
      hits: [],
    };
  }

  const typeFilter =
    options.types && options.types.length > 0 ? new Set(options.types) : null;
  const limit = Math.min(200, Math.max(1, options.limit ?? 40));

  const projectIds: string[] = [];
  if (options.projectId) {
    if (docsByProject.has(options.projectId)) {
      projectIds.push(options.projectId);
    }
  } else {
    const seen = new Set<string>();
    for (const id of projectOrder) {
      if (docsByProject.has(id) && !seen.has(id)) {
        seen.add(id);
        projectIds.push(id);
      }
    }
    for (const id of docsByProject.keys()) {
      if (!seen.has(id)) {
        projectIds.push(id);
      }
    }
  }

  const scored: Array<{ doc: IndexedSearchDoc; score: number }> = [];

  for (const projectId of projectIds) {
    const docs = docsByProject.get(projectId);
    if (!docs) {
      continue;
    }
    for (const doc of docs) {
      if (typeFilter && !typeFilter.has(doc.type)) {
        continue;
      }
      const score = scoreDoc(doc, tokens);
      if (score > 0) {
        scored.push({ doc, score });
      }
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    const dateA = a.doc.date ?? '';
    const dateB = b.doc.date ?? '';
    if (dateB !== dateA) {
      return dateB.localeCompare(dateA);
    }
    const keyA = a.doc.id ?? a.doc.title;
    const keyB = b.doc.id ?? b.doc.title;
    return keyA.localeCompare(keyB);
  });

  const hits: SearchHit[] = scored.slice(0, limit).map(({ doc, score }) => ({
    type: doc.type,
    projectId: doc.projectId,
    projectName: doc.projectName,
    id: doc.id,
    title: doc.title,
    relativePath: doc.relativePath,
    snippet: buildSnippet(doc, tokens),
    score,
    ...(doc.archived !== undefined ? { archived: doc.archived } : {}),
    ...(doc.status !== undefined ? { status: doc.status } : {}),
    ...(doc.priority !== undefined ? { priority: doc.priority } : {}),
    ...(doc.milestone !== undefined ? { milestone: doc.milestone } : {}),
    ...(doc.tags !== undefined ? { tags: doc.tags } : {}),
    ...(doc.date !== undefined ? { date: doc.date } : {}),
    ...(doc.commit !== undefined ? { commit: doc.commit } : {}),
    ...(doc.progressIndex !== undefined
      ? { progressIndex: doc.progressIndex }
      : {}),
  }));

  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  return {
    query: trimmedQuery,
    total: scored.length,
    elapsedMs,
    hits,
  };
}
