export type ProjectType = 'web' | 'saas' | 'app';

export type ProjectStatus =
  | 'created'
  | 'awaiting_clarification'
  | 'planning'
  | 'building'
  | 'testing'
  | 'reviewing'
  | 'ready'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ProjectSpec {
  id: string;
  name: string;
  description: string;
  requirements: string[];
  status: ProjectStatus;
  type: ProjectType;
  archived?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type CleanupProjectsAction = 'archive_all' | 'delete_all' | 'delete_archived';

export type AgentRole =
  | 'architect'
  | 'developer'
  | 'auditor'
  | 'tester'
  | 'reviewer'
  | 'ready';

export interface AgentStageInfo {
  id: number;
  role: AgentRole;
  title: string;
  subtitle: string;
  status: 'idle' | 'queued' | 'running' | 'done' | 'failed';
  stateLabel: string;
  provider: string;
  durationMs?: number;
  details?: string;
  findings?: string;
}

export interface GeneratedFile {
  name: string;
  path: string;
  language: string;
  content: string;
  status: 'generated' | 'modified' | 'tested' | 'approved';
  sizeBytes: number;
}

export interface BuildLogEntry {
  id: string;
  timestamp: string;
  stage: string;
  role?: AgentRole;
  kind: 'cyan' | 'green' | 'amber' | 'red' | 'info';
  text: string;
  details?: string;
}

export type VerificationMode = 'e2b-sandbox' | 'static-ai';

export interface TestResult {
  passed: boolean;
  attempts: number;
  stdout: string;
  stderr: string;
  testCount: number;
  failedCount: number;
  durationMs: number;
  findings: string[];
  verificationMode?: VerificationMode;
  repairAttempts?: number;
  suites?: Array<{
    suite: string;
    name: string;
    status: string;
    duration_ms?: number;
  }>;
}

export interface ReviewFindings {
  approved: boolean;
  score: number;
  findings: string[];
  repairsApplied: number;
  repairs?: string[];
  verificationMode?: VerificationMode;
  repairAttempts?: number;
  activeSkills?: Array<{ id: string; name: string }>;
  iterations?: number;
}

export interface DeploymentConfig {
  publishGithub: boolean;
  deployCloudflare: boolean;
  githubRepo?: string;
  cloudflareProject?: string;
  deploymentUrl?: string;
}

export interface ProviderProfile {
  role: AgentRole | 'general';
  preferredProviders: string[];
  temperature: number;
  model: string;
}

// -----------------------------------------------------------------------------
// Clarification Checklist (Arena-style interactive scoping before execution)
// -----------------------------------------------------------------------------
export interface ClarificationOption {
  id: string;
  category: 'Architecture' | 'Fonctionnalité' | 'UI / UX' | 'Qualité & Sandbox';
  label: string;
  description: string;
  recommended: boolean;
  checked: boolean;
}

export interface ClarificationPlan {
  projectId: string;
  summary: string;
  options: ClarificationOption[];
  customNotes: string;
  generatedBy: string;
  confirmedAt?: string;
}

// -----------------------------------------------------------------------------
// Contextual Project Memory (persisted across autonomous loop & follow-up chat)
// -----------------------------------------------------------------------------
export interface ResolvedIssueEntry {
  iteration: number;
  issue: string;
  resolution: string;
  timestamp: string;
}

export interface ConversationTurn {
  role: 'user' | 'agent';
  message: string;
  timestamp: string;
}

export type ThreadCommandStatus = 'running' | 'done' | 'failed';

export interface ThreadCommandStep {
  id: string;
  command: string;
  stdout: string;
  status: ThreadCommandStatus;
  durationMs?: number;
}

export type ThreadTimelineItem =
  | {
      id: string;
      kind: 'user';
      text: string;
      timestamp: string;
    }
  | {
      id: string;
      kind: 'agent_narration';
      phase?: 'intent' | 'summary' | 'answer';
      text: string;
      filesTouched?: string[];
      verificationBadge?: VerificationMode;
      timestamp: string;
    }
  | {
      id: string;
      kind: 'command_group';
      runId?: number | null;
      label: string;
      status: ThreadCommandStatus;
      commands: ThreadCommandStep[];
      timestamp: string;
    };

export type WorkspaceChatMode = 'auto' | 'ask' | 'build';

export interface ProjectMemory {
  projectId: string;
  contextSummary: string;
  validatedDecisions: string[];
  customNotes: string;
  resolvedErrors: ResolvedIssueEntry[];
  deliberationNotes: string[];
  conversationHistory: ConversationTurn[];
  timeline?: ThreadTimelineItem[];
  activeSkillIds: string[];
  clarificationPlan?: ClarificationPlan;
  updatedAt: string;
}

// -----------------------------------------------------------------------------
// Custom Skills System (Claude / Manus / Gemini style)
// -----------------------------------------------------------------------------
export type SkillActivationMode = 'always' | 'auto' | 'manual';

export type SkillCapability =
  | 'Architecture'
  | 'Code & Refactoring'
  | 'Debug & Sandbox E2B'
  | 'UI/UX Design';

export interface Skill {
  id: string;
  name: string;
  description: string;
  instructions: string;
  activationMode: SkillActivationMode;
  capabilities: SkillCapability[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}
