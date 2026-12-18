import type {
  CommitPayload,
  Project,
  ProjectSummary,
  RepoInspect,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError('无法连接 ProgSlide 本地服务。请确认服务仍在运行后重试。', 0);
  }
  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `请求失败（HTTP ${response.status}）。`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

function jsonBody(body: unknown): RequestInit {
  return {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export const api = {
  async inspectRepo(path: string): Promise<RepoInspect> {
    return request<RepoInspect>('/api/git/inspect', { method: 'POST', ...jsonBody({ path }) });
  },

  async getCommit(repo: string, hash: string): Promise<CommitPayload> {
    return request<CommitPayload>('/api/git/commit', { method: 'POST', ...jsonBody({ repo, hash }) });
  },

  async listProjects(): Promise<ProjectSummary[]> {
    const data = await request<{ projects: ProjectSummary[] }>('/api/projects');
    return data.projects ?? [];
  },

  async getProject(id: string): Promise<Project> {
    return request<Project>(`/api/projects/${encodeURIComponent(id)}`);
  },

  async saveProject(project: Project): Promise<Project> {
    return request<Project>(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      ...jsonBody(project),
    });
  },

  async deleteProject(id: string): Promise<void> {
    await request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async getDemo(): Promise<Project> {
    return request<Project>('/api/demo');
  },
};

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return '操作失败，请稍后重试。';
}
