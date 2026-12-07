import type {
  CreateProgressEntryResponse,
  DocContentResponse,
  GitStatus,
  Priority,
  ProjectIndex,
  ProjectSummary,
  PutDocResponse,
  ReadmeResponse,
  SearchResponse,
  SearchResultType,
  StorageMode,
  TaskStatus,
  UnarchiveTaskResponse,
  UploadAssetResponse,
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

  if (!response.ok) {
    await parseErrorResponse(response);
  }

  return (await response.json()) as T;
}

function encodeDocPath(relativePath: string): string {
  return relativePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function parseErrorResponse(response: Response): Promise<never> {
  const payload = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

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
      depends_on?: string[] | null;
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

  async unarchiveTask(
    projectId: string,
    taskId: string,
    body: {
      expectedHash: string;
      status?: Exclude<TaskStatus, 'done'>;
    },
  ): Promise<UnarchiveTaskResponse> {
    return requestJson<UnarchiveTaskResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/unarchive`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  async addProgressEntry(
    projectId: string,
    body: {
      summary: string;
      taskId?: string;
      commit?: string;
      date?: string;
    },
  ): Promise<CreateProgressEntryResponse> {
    return requestJson<CreateProgressEntryResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/progress`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  async search(
    params: {
      q: string;
      types?: SearchResultType[];
      projectId?: string;
      limit?: number;
    },
    signal?: AbortSignal,
  ): Promise<SearchResponse> {
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.types && params.types.length > 0) {
      qs.set('type', params.types.join(','));
    }
    if (params.projectId) {
      qs.set('project', params.projectId);
    }
    if (params.limit !== undefined) {
      qs.set('limit', String(params.limit));
    }
    return requestJson<SearchResponse>(`/api/search?${qs.toString()}`, {
      signal,
    });
  },

  async getDoc(
    projectId: string,
    relativePath: string,
  ): Promise<DocContentResponse> {
    return requestJson<DocContentResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/docs/${encodeDocPath(relativePath)}`,
    );
  },

  async putDoc(
    projectId: string,
    relativePath: string,
    body: { content: string; expectedHash: string | null },
  ): Promise<PutDocResponse> {
    return requestJson<PutDocResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/docs/${encodeDocPath(relativePath)}`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      },
    );
  },

  async uploadAsset(
    projectId: string,
    file: File,
    docPath: string,
  ): Promise<UploadAssetResponse> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append('docPath', docPath);

    const response = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/assets`,
      {
        method: 'POST',
        body: formData,
      },
    );

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    return (await response.json()) as UploadAssetResponse;
  },

  async getReadme(projectId: string): Promise<ReadmeResponse> {
    return requestJson<ReadmeResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/readme`,
    );
  },
};
