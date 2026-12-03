import type {
  ClarificationPlan,
  CleanupProjectsAction,
  ProjectMemory,
  Skill,
  ThreadTimelineItem,
} from '../../types';

export interface BackendProjectSpec {
  id: string;
  name: string;
  description: string;
  requirements: string[];
  status: string;
  type?: string;
  archived?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface BackendCleanupResponse {
  action: CleanupProjectsAction;
  affectedCount: number;
  affectedIds: string[];
}

export interface BackendRun {
  id: number;
  project_id: string;
  stage: string;
  status: string;
  attempts: number;
  error: string | null;
  updated_at: string;
  started_at: string | null;
  cancel_requested: boolean;
  publish: boolean;
  deploy: boolean;
}

export interface BackendEvent {
  id: number;
  type: string;
  project_id: string;
  run_id: number | null;
  timestamp: string;
  stage: string;
  status: string;
  message: string | null;
  metadata?: Record<string, any>;
}

export interface BackendFilesResponse {
  project_id: string;
  files: string[];
}

export interface BackendFileContentResponse {
  project_id: string;
  path: string;
  content: string;
}

export interface BackendTestsResponse {
  project_id: string;
  run_id: number | null;
  tests: any[];
  tester_findings: string[];
  reviewer_findings: string[];
  repairs: any[];
}

export interface BackendBuildResponse {
  project_id: string;
  run_id: number;
  status: string;
  message?: string;
}

export interface BackendClarifyResponse {
  project_id: string;
  status: 'awaiting_clarification';
  plan: ClarificationPlan;
}

export interface BackendChatAskResponse {
  project_id: string;
  mode: 'ask';
  status: string;
  reply: string;
  user_item: ThreadTimelineItem;
  agent_item: ThreadTimelineItem;
  memory: ProjectMemory;
}

export interface BackendChatBuildResponse {
  project_id: string;
  mode: 'build';
  run_id: number;
  status: string;
  message?: string;
}

export type BackendChatResponse = BackendChatAskResponse | BackendChatBuildResponse;

export interface BackendProjectDetailResponse {
  project: BackendProjectSpec;
  latest_run: BackendRun | null;
  memory?: ProjectMemory;
}

export interface BackendSkillsResponse {
  skills: Skill[];
}

export interface BackendHealthStatus {
  isAvailable: boolean;
  url: string;
  database?: string;
  error?: string;
  latencyMs?: number;
}
