import { apiClient } from './client';
import {
  BackendProjectSpec,
  BackendBuildResponse,
  BackendRun,
  BackendFilesResponse,
  BackendFileContentResponse,
  BackendTestsResponse,
  BackendEvent,
  BackendClarifyResponse,
  BackendProjectDetailResponse,
  BackendSkillsResponse,
  BackendCleanupResponse,
  BackendChatResponse,
} from './types';
import type {
  CleanupProjectsAction,
  ProjectMemory,
  Skill,
  WorkspaceChatMode,
} from '../../types';

export class ProjectsApi {
  static async listProjects(limit = 50): Promise<{ projects: BackendProjectSpec[] }> {
    return apiClient.request<{ projects: BackendProjectSpec[] }>(`/projects?limit=${limit}`);
  }

  static async createProject(project: BackendProjectSpec): Promise<{ project: BackendProjectSpec }> {
    return apiClient.request<{ project: BackendProjectSpec }>('/projects', {
      method: 'POST',
      body: JSON.stringify(project),
    });
  }

  /**
   * Partial update of project: rename (`name`) and/or archive/restore (`archived`)
   */
  static async patchProject(
    projectId: string,
    patch: { name?: string; archived?: boolean }
  ): Promise<{ project: BackendProjectSpec }> {
    return apiClient.request<{ project: BackendProjectSpec }>(
      `/projects/${encodeURIComponent(projectId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  }

  /**
   * Permanently delete a project and its workspace files, logs, and ProjectMemory
   */
  static async deleteProject(
    projectId: string
  ): Promise<{ deleted: boolean; id: string }> {
    return apiClient.request<{ deleted: boolean; id: string }>(
      `/projects/${encodeURIComponent(projectId)}`,
      {
        method: 'DELETE',
      }
    );
  }

  /**
   * Bulk session cleanup ('archive_all' | 'delete_all' | 'delete_archived')
   */
  static async cleanupProjects(
    action: CleanupProjectsAction,
    keepProjectId?: string
  ): Promise<BackendCleanupResponse> {
    return apiClient.request<BackendCleanupResponse>('/projects/cleanup', {
      method: 'POST',
      body: JSON.stringify({
        action,
        ...(keepProjectId ? { keepProjectId } : {}),
      }),
    });
  }

  /**
   * Generate an Arena-style interactive Clarification Checklist before starting code generation
   */
  static async clarifyProject(
    projectId: string,
    payload: {
      name: string;
      description: string;
      requirements: string[];
      type?: string;
      manualSkillIds?: string[];
    }
  ): Promise<BackendClarifyResponse> {
    return apiClient.request<BackendClarifyResponse>(
      `/projects/${encodeURIComponent(projectId)}/clarify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  /**
   * Confirm validated scoping choices and launch the continuous autonomous agent loop
   */
  static async confirmPlanAndLaunch(
    projectId: string,
    payload: {
      selectedOptions: string[];
      customNotes?: string;
      manualSkillIds?: string[];
      publish?: boolean;
      deploy?: boolean;
    }
  ): Promise<BackendBuildResponse> {
    return apiClient.request<BackendBuildResponse>(
      `/projects/${encodeURIComponent(projectId)}/confirm-plan`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  /**
   * Unified conversational message inside the workspace:
   * auto-detects or forces 'ask' (fast reply) vs 'build' (autonomous E2B loop)
   */
  static async chatProject(
    projectId: string,
    payload: {
      message: string;
      mode?: WorkspaceChatMode;
      manualSkillIds?: string[];
    }
  ): Promise<BackendChatResponse> {
    return apiClient.request<BackendChatResponse>(
      `/projects/${encodeURIComponent(projectId)}/chat`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  /**
   * Send a continuous follow-up modification instruction inside the active workspace
   */
  static async iterateProject(
    projectId: string,
    payload: {
      instruction: string;
      manualSkillIds?: string[];
    }
  ): Promise<BackendBuildResponse> {
    return apiClient.request<BackendBuildResponse>(
      `/projects/${encodeURIComponent(projectId)}/iterate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  static async getProjectMemory(
    projectId: string
  ): Promise<{ project_id: string; memory: ProjectMemory }> {
    return apiClient.request<{ project_id: string; memory: ProjectMemory }>(
      `/projects/${encodeURIComponent(projectId)}/memory`
    );
  }

  static async buildProject(
    project: BackendProjectSpec & { manualSkillIds?: string[] },
    publish = false,
    deploy = false
  ): Promise<BackendBuildResponse> {
    const params = new URLSearchParams({
      publish: String(publish),
      deploy: String(deploy),
    });
    return apiClient.request<BackendBuildResponse>(`/projects/build?${params.toString()}`, {
      method: 'POST',
      body: JSON.stringify(project),
    });
  }

  static async buildExistingProject(
    projectId: string,
    publish = false,
    deploy = false
  ): Promise<BackendBuildResponse> {
    const params = new URLSearchParams({
      publish: String(publish),
      deploy: String(deploy),
    });
    return apiClient.request<BackendBuildResponse>(
      `/projects/${encodeURIComponent(projectId)}/build?${params.toString()}`,
      {
        method: 'POST',
      }
    );
  }

  static async getProject(projectId: string): Promise<BackendProjectDetailResponse> {
    return apiClient.request<BackendProjectDetailResponse>(
      `/projects/${encodeURIComponent(projectId)}`
    );
  }

  static async listRuns(projectId: string, limit = 50): Promise<{ project_id: string; runs: BackendRun[] }> {
    return apiClient.request<{ project_id: string; runs: BackendRun[] }>(
      `/projects/${encodeURIComponent(projectId)}/runs?limit=${limit}`
    );
  }

  static async cancelRun(
    projectId: string,
    runId: number
  ): Promise<{ run_id: number; status: string }> {
    return apiClient.request<{ run_id: number; status: string }>(
      `/projects/${encodeURIComponent(projectId)}/runs/${runId}/cancel`,
      {
        method: 'POST',
      }
    );
  }

  static async resumeRun(
    projectId: string,
    publish = false,
    deploy = false
  ): Promise<BackendBuildResponse> {
    const params = new URLSearchParams({
      publish: String(publish),
      deploy: String(deploy),
    });
    return apiClient.request<BackendBuildResponse>(
      `/projects/${encodeURIComponent(projectId)}/resume?${params.toString()}`,
      {
        method: 'POST',
      }
    );
  }

  static async getFiles(projectId: string): Promise<BackendFilesResponse> {
    return apiClient.request<BackendFilesResponse>(
      `/projects/${encodeURIComponent(projectId)}/files`
    );
  }

  static async getFileContent(projectId: string, filePath: string): Promise<BackendFileContentResponse> {
    return apiClient.request<BackendFileContentResponse>(
      `/projects/${encodeURIComponent(projectId)}/files?path=${encodeURIComponent(filePath)}`
    );
  }

  static async getTests(projectId: string): Promise<BackendTestsResponse> {
    return apiClient.request<BackendTestsResponse>(
      `/projects/${encodeURIComponent(projectId)}/tests`
    );
  }

  static async getEvents(
    projectId: string,
    afterId = 0
  ): Promise<{ project_id: string; events: BackendEvent[] }> {
    return apiClient.request<{ project_id: string; events: BackendEvent[] }>(
      `/projects/${encodeURIComponent(projectId)}/events?after_id=${afterId}`
    );
  }

  // ---------------------------------------------------------------------------
  // Custom Skills CRUD API
  // ---------------------------------------------------------------------------
  static async listSkills(): Promise<BackendSkillsResponse> {
    return apiClient.request<BackendSkillsResponse>('/skills');
  }

  static async saveSkill(skill: Partial<Skill> & { name: string; instructions: string }): Promise<{ skill: Skill }> {
    if (skill.id) {
      return apiClient.request<{ skill: Skill }>(`/skills/${encodeURIComponent(skill.id)}`, {
        method: 'PUT',
        body: JSON.stringify(skill),
      });
    }
    return apiClient.request<{ skill: Skill }>('/skills', {
      method: 'POST',
      body: JSON.stringify(skill),
    });
  }

  static async deleteSkill(skillId: string): Promise<{ deleted: boolean; id: string }> {
    return apiClient.request<{ deleted: boolean; id: string }>(
      `/skills/${encodeURIComponent(skillId)}`,
      {
        method: 'DELETE',
      }
    );
  }
}
