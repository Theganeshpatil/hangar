export type StorageMode = 'in-repo' | 'shadow' | 'shadow-symlink';

export type ProjectStatus =
  | 'backlog'
  | 'planning'
  | 'active'
  | 'paused'
  | 'complete'
  | 'archived';

export type Priority = 'low' | 'medium' | 'high';

export type TaskStatus = 'not_started' | 'in_progress' | 'blocked' | 'done';

export type TaskEditState = 'editable' | 'soft_locked' | 'archived_readonly';

export type AdrStatus = 'proposed' | 'accepted' | 'superseded' | 'deprecated';

export interface GitStatus {
  isGitRepo: boolean;
  branch: string | null;
  dirty: boolean;
  changedCount: number;
  stagedCount: number;
  unstagedCount: number;
  untrackedCount: number;
  lastCommitTimestamp: number | null;
  lastCommitSubject: string | null;
  updatedAt: string;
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

export interface ReadmeMetadata {
  exists: boolean;
  sizeBytes: number;
  updatedAt: string | null;
  contentHash: string | null;
}

export interface ProjectSummary {
  id: string;
  name: string;
  repoPath: string;
  docsPath: string;
  mode: StorageMode;
  addedAt: string;
  projectStatus: ProjectStatus | null;
  projectPriority: Priority | null;
  stack: string[];
  metrics: ProjectMetrics;
  git: GitStatus | null;
  readme: ReadmeMetadata;
  parseErrorCount: number;
  indexedAt: string;
}

export interface TaskFrontmatter {
  id: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  milestone?: string;
  tags?: string[];
  depends_on?: string[];
  created: string;
  updated: string;
  completed?: string;
  commit?: string;
}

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

export interface TaskRefSummary {
  id: string;
  title: string;
  status: TaskStatus;
  archived: boolean;
}

export interface ProjectFrontmatter {
  id: string;
  name: string;
  status: ProjectStatus;
  priority: Priority;
  stack?: string[];
  repo?: string;
  created: string;
  updated: string;
}

export interface IndexedAdr {
  id: string;
  fileName: string;
  relativePath: string;
  contentHash: string;
  data: {
    id: string;
    title: string;
    status: AdrStatus;
    date: string;
  };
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

export interface ParseIssue {
  relativePath: string;
  message: string;
}

export interface ProjectEntry {
  id: string;
  name: string;
  repoPath: string;
  docsPath: string;
  mode: StorageMode;
  addedAt: string;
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

export interface DocContentResponse {
  relativePath: string;
  content: string;
  contentHash: string;
}

export interface PutDocResponse {
  relativePath: string;
  contentHash: string;
  created: boolean;
}

export interface UploadAssetResponse {
  fileName: string;
  url: string;
  markdownPath: string;
  relativePath: string;
  sizeBytes: number;
  mimeType: string;
  contentHash: string;
}

export interface ReadmeResponse {
  fileName: string;
  content: string;
  contentHash: string;
  readOnly: true;
}

export type WorkspaceTab =
  | 'board'
  | 'table'
  | 'overview'
  | 'docs'
  | 'archive'
  | 'progress';

export type EditorViewMode = 'block' | 'raw';

export interface HandoffProjectContext {
  mode: StorageMode;
  repoPath: string;
  docsPath: string;
  canonicalDocsPath: string;
}

export type SearchResultType =
  | 'task'
  | 'archived_task'
  | 'decision'
  | 'progress'
  | 'doc'
  | 'project';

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

export interface SearchResponse {
  query: string;
  total: number;
  elapsedMs: number;
  hits: SearchHit[];
}

export interface UnarchiveTaskResponse {
  task: {
    id: string;
    fileName: string;
    relativePath: string;
    archived: false;
    editState: TaskEditState;
    contentHash: string;
    data: TaskFrontmatter;
  };
}

export interface CreateProgressEntryResponse {
  line: string;
  entry: IndexedProgressEntry | null;
  progress: {
    contentHash: string | null;
    entries: IndexedProgressEntry[];
  };
}

export interface WorkspaceFocusTarget {
  projectId: string;
  kind: 'task' | 'archived_task' | 'doc' | 'progress';
  taskId?: string;
  docPath?: string;
  progressIndex?: number;
  token: number;
}
