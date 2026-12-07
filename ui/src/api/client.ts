import type {
  DocContentResponse,
  GitStatus,
  Priority,
  ProjectIndex,
  ProjectSummary,
  ReadmeResponse,
  StorageMode,
  TaskStatus,
} from '../types/hub';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly expectedHash?: string;
  readonly actualHash?: string;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      expectedHash?: string;
      actualHash?: string;
    },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.expectedHash = options.expectedHash;
    this.actualHash = options.actualHash;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  const payload = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  if (!response.ok) {
    throw new ApiError(
      typeof payload.error === 'string'
        ? payload.error
        : `Request failed with status ${response.status}`,
      {
        status: response.status,
        code: typeof payload.code === 'string' ? payload.code : undefined,
        expectedHash:
          typeof payload.expectedHash === 'string'
            ? payload.expectedHash
            : undefined,
        actualHash:
          typeof payload.actualHash === 'string'
            ? payload.actualHash
            : undefined,
      },
    );
  }

  return payload as T;
}

function encodeDocPath(relativePath: string): string {
  return relativePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export const hubApi = {
  async listProjects(): Promise<ProjectSummary[]> {
    const data = await requestJson<{ projects: ProjectSummary[] }>(
      '/api/projects',
    );
    return data.projects;
  },

  async getProject(projectId: string): Promise<ProjectIndex> {
    const data = await requestJson<{ project: ProjectIndex }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
    );
    return data.project;
  },

  async importProject(body: {
    path: string;
    mode?: StorageMode;
    id?: string;
    name?: string;
    docsPath?: string;
  }): Promise<ProjectSummary> {
    const data = await requestJson<{ project: ProjectSummary }>(
      '/api/projects/import',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return data.project;
  },

  async initProject(body: {
    path: string;
    mode: StorageMode;
    id?: string;
    name?: string;
  }): Promise<ProjectSummary> {
    const data = await requestJson<{ project: ProjectSummary }>(
      '/api/projects/init',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return data.project;
  },

  async refreshGit(projectId: string): Promise<GitStatus> {
    const data = await requestJson<{ projectId: string; git: GitStatus }>(
      `/api/projects/${encodeURIComponent(projectId)}/git/refresh`,
      { method: 'POST' },
    );
    return data.git;
  },

  async createTask(
    projectId: string,
    body: {
      title: string;
      priority?: Priority;
      milestone?: string;
      tags?: string[];
      dependsOn?: string[];
      body?: string;
    },
  ) {
    return requestJson<{
      task: ProjectIndex['tasks'][number];
    }>(`/api/projects/${encodeURIComponent(projectId)}/tasks`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async patchTask(
    projectId: string,
    taskId: string,
    body: {
      expectedHash: string;
      title?: string;
      status?: TaskStatus;
      priority?: Priority;
      milestone?: string | null;
      tags?: string[] | null;
    },
  ) {
    return requestJson<{
      task: Omit<ProjectIndex['tasks'][number], 'body'>;
    }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
  },

  async archiveTask(
    projectId: string,
    taskId: string,
    body: {
      expectedHash: string;
      note?: string;
      commit?: string;
      archive?: boolean;
    },
  ) {
    return requestJson<{
      taskId: string;
      archived: boolean;
      relativePath: string;
      progressLine: string;
    }>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  async getDoc(
    projectId: string,
    relativePath: string,
  ): Promise<DocContentResponse> {
    return requestJson<DocContentResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/docs/${encodeDocPath(relativePath)}`,
    );
  },

  async getReadme(projectId: string): Promise<ReadmeResponse> {
    return requestJson<ReadmeResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/readme`,
    );
  },
};
