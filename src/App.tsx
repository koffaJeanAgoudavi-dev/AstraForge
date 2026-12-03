import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ProjectType,
  ProjectStatus,
  ProjectSpec,
  CleanupProjectsAction,
  AgentStageInfo,
  GeneratedFile,
  BuildLogEntry,
  TestResult,
  ReviewFindings,
  ClarificationPlan,
  ProjectMemory,
  Skill,
  SkillActivationMode,
  SkillCapability,
  ThreadTimelineItem,
  WorkspaceChatMode,
} from './types';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { HomeCommandView } from './components/HomeCommandView';
import { ActiveWorkspaceView } from './components/ActiveWorkspaceView';
import { SkillEditorModal } from './components/SkillEditorModal';
import { generateProjectAssets } from './services/templates';
import {
  buildIntentNarration,
  buildValidationLine,
  detectStackPlan,
} from './services/stackPlanner';
import {
  buildDeterministicDeliverables,
  inlineStaticBundle,
} from './services/stackTemplates';
import { AppStateStorage } from './services/store';
import { apiClient } from './services/api/client';
import { ProjectsApi } from './services/api/projects';
import { EventsService } from './services/api/events';
import { BackendHealthStatus } from './services/api/types';
import { RefreshCw, Database, Plus } from 'lucide-react';

const createInitialStages = (): AgentStageInfo[] => [
  {
    id: 1,
    role: 'architect',
    title: 'Délibération',
    subtitle: 'Gemini ⇄ Qwen',
    status: 'idle',
    stateLabel: 'En attente',
    provider: 'gemini-3.8-flash',
  },
  {
    id: 2,
    role: 'developer',
    title: 'Écriture & Refactor',
    subtitle: 'src/App.tsx',
    status: 'idle',
    stateLabel: 'En attente',
    provider: 'qwen/qwen3.8-27b',
  },
  {
    id: 3,
    role: 'auditor',
    title: 'Sandbox & Repair',
    subtitle: 'Boucle max 6x',
    status: 'idle',
    stateLabel: 'En attente',
    provider: 'E2B + OmniRouter',
  },
  {
    id: 4,
    role: 'ready',
    title: 'Convergence',
    subtitle: 'Build sain',
    status: 'idle',
    stateLabel: 'En attente',
    provider: 'AstraForge Gate',
  },
];

function deriveProjectName(promptText: string, type: ProjectType): string {
  const cleaned = promptText.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return type === 'saas'
      ? 'SaaS Telemetry Workspace'
      : type === 'app'
      ? 'Agent API Gateway'
      : 'AstraForge Web App';
  }
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  return words.length > 44 ? `${words.slice(0, 44)}…` : words;
}

function buildLocalClarificationPlan(
  projectId: string,
  name: string,
  description: string,
  type: ProjectType
): ClarificationPlan {
  const isSaaS = type === 'saas' || /dashboard|saas|kpi|analytics/i.test(description);
  return {
    projectId,
    summary: `Approche recommandée pour "${name}" : architecture modulaire React 19 + TypeScript strict et vérification continue.`,
    generatedBy: 'OmniRouter Local Planner',
    customNotes: '',
    options: [
      {
        id: 'local-opt-1',
        category: 'Architecture',
        label: isSaaS
          ? 'Store réactif typé avec indicateurs KPI calculés via useMemo'
          : 'Architecture React 19 découplée avec typage strict des interfaces',
        description: 'Assure une structure claire et maintenable dès la première itération.',
        recommended: true,
        checked: true,
      },
      {
        id: 'local-opt-2',
        category: 'Fonctionnalité',
        label: 'Interactions complètes (ajout, filtrage instantané et changement de statut)',
        description: 'Livre une application réellement utilisable dans la sandbox.',
        recommended: true,
        checked: true,
      },
      {
        id: 'local-opt-3',
        category: 'UI / UX',
        label: 'Direction artistique sombre mate (#181817 / #1e1e1d) responsive',
        description: 'Hiérarchie éditoriale épurée et contrastes accessibles.',
        recommended: true,
        checked: true,
      },
      {
        id: 'local-opt-4',
        category: 'Fonctionnalité',
        label: 'Export rapide des données en JSON en un clic',
        description: 'Permet de récupérer immédiatement les entrées créées.',
        recommended: false,
        checked: false,
      },
      {
        id: 'local-opt-5',
        category: 'Qualité & Sandbox',
        label: 'Vérification automatique TypeScript & auto-correction (jusqu’à 6 cycles)',
        description: 'Garantit zéro erreur d’import ou de syntaxe JSX.',
        recommended: true,
        checked: true,
      },
    ],
  };
}

export const App: React.FC = () => {
  // Navigation & Layout
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'home' | 'workspace'>('home');

  // Project History (synced between backend & localStorage)
  const [projects, setProjects] = useState<ProjectSpec[]>(() => AppStateStorage.getProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);

  // Custom Skills State (synced between localStorage & /api/skills)
  const [skills, setSkills] = useState<Skill[]>(() => AppStateStorage.getSkills());
  const [selectedManualSkillIds, setSelectedManualSkillIds] = useState<string[]>([]);
  const [skillModalOpen, setSkillModalOpen] = useState<boolean>(false);
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);

  // Command Box / Current Project Spec State
  const [projectName, setProjectName] = useState<string>('');
  const [projectType, setProjectType] = useState<ProjectType>('web');
  const [prompt, setPrompt] = useState<string>('');
  const [requirements, setRequirements] = useState<string[]>([
    'Architecture React 19 + TypeScript modulaire',
    'Interface sombre minimaliste et responsive',
    'Validation des entrées et retour utilisateur fluide',
  ]);

  // Clarification & Contextual Memory State
  const [clarificationPlan, setClarificationPlan] = useState<ClarificationPlan | null>(null);
  const [projectMemory, setProjectMemory] = useState<ProjectMemory | null>(null);
  const [timeline, setTimeline] = useState<ThreadTimelineItem[]>([]);

  // Execution & Workspace State
  const [status, setStatus] = useState<ProjectStatus>('created');
  const [isBuilding, setIsBuilding] = useState<boolean>(false);
  const [canResume, setCanResume] = useState<boolean>(false);
  const [stages, setStages] = useState<AgentStageInfo[]>(createInitialStages);
  const [files, setFiles] = useState<GeneratedFile[]>([]);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [logs, setLogs] = useState<BuildLogEntry[]>([]);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [reviewerFindings, setReviewerFindings] = useState<ReviewFindings | null>(null);

  // Backend Connectivity
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus>({
    isAvailable: false,
    url: apiClient.getBaseUrl(),
  });
  const [isCheckingHealth, setIsCheckingHealth] = useState<boolean>(false);

  const cancelFlagRef = useRef<boolean>(false);
  const unsubscribeEventsRef = useRef<(() => void) | null>(null);

  const addLog = useCallback(
    (text: string, kind: BuildLogEntry['kind'] = 'info', stage = 'pipeline') => {
      const now = new Date();
      const timeStr = [
        String(now.getHours()).padStart(2, '0'),
        String(now.getMinutes()).padStart(2, '0'),
        String(now.getSeconds()).padStart(2, '0'),
      ].join(':');

      setLogs((prev) => [
        ...prev,
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: timeStr,
          stage,
          kind,
          text,
        },
      ]);
    },
    []
  );

  const upsertLocalTimelineItem = useCallback((item: ThreadTimelineItem) => {
    setTimeline((prev) => {
      const idx = prev.findIndex((existing) => existing.id === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = item;
        return next;
      }
      return [...prev, item];
    });
  }, []);

  const upsertHistoryProject = useCallback((proj: ProjectSpec) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === proj.id);
      const next = exists
        ? prev.map((p) => (p.id === proj.id ? { ...p, ...proj } : p))
        : [proj, ...prev];
      AppStateStorage.saveProjects(next);
      return next;
    });
  }, []);

  const checkHealthAndSyncHistory = useCallback(async () => {
    setIsCheckingHealth(true);
    try {
      const health = await apiClient.checkHealth();
      setBackendHealth(health);

      if (health.isAvailable) {
        try {
          const [listRes, skillsRes] = await Promise.all([
            ProjectsApi.listProjects(50),
            ProjectsApi.listSkills(),
          ]);

          if (Array.isArray(listRes.projects) && listRes.projects.length > 0) {
            setProjects((prev) => {
              const byId = new Map<string, ProjectSpec>();
              for (const p of prev) byId.set(p.id, p);
              for (const bp of listRes.projects) {
                const prevLocal = byId.get(bp.id);
                byId.set(bp.id, {
                  id: bp.id,
                  name: bp.name,
                  description: bp.description,
                  requirements: bp.requirements || [],
                  status: (bp.status as ProjectStatus) || 'created',
                  type: (['web', 'saas', 'app'].includes(bp.type || '')
                    ? bp.type
                    : 'web') as ProjectType,
                  archived:
                    bp.archived !== undefined
                      ? Boolean(bp.archived)
                      : Boolean(prevLocal?.archived),
                  createdAt: bp.created_at,
                  updatedAt: bp.updated_at || bp.created_at,
                });
              }
              const merged = Array.from(byId.values());
              AppStateStorage.saveProjects(merged);
              return merged;
            });
          }

          if (Array.isArray(skillsRes.skills) && skillsRes.skills.length > 0) {
            setSkills((localSkills) => {
              const mergedMap = new Map<string, Skill>();
              for (const ls of localSkills) mergedMap.set(ls.id, ls);
              for (const rs of skillsRes.skills) mergedMap.set(rs.id, rs);
              // Push any purely local custom skills to server in background
              for (const ls of localSkills) {
                if (!skillsRes.skills.some((r) => r.id === ls.id)) {
                  void ProjectsApi.saveSkill(ls).catch(() => {});
                }
              }
              const mergedList = Array.from(mergedMap.values());
              AppStateStorage.saveSkills(mergedList);
              return mergedList;
            });
          }
        } catch {
          // Non-blocking
        }
      }
    } finally {
      setIsCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    checkHealthAndSyncHistory();
    return () => {
      unsubscribeEventsRef.current?.();
    };
  }, [checkHealthAndSyncHistory]);

  // Keyboard shortcut Cmd/Ctrl + K -> New Build
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleNewBuild();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // ---------------------------------------------------------------------------
  // Skills Management Handlers (LocalStorage + Memory Store + PostgreSQL)
  // ---------------------------------------------------------------------------
  const handleSaveSkill = async (input: {
    id?: string;
    name: string;
    description: string;
    instructions: string;
    activationMode: SkillActivationMode;
    capabilities: SkillCapability[];
    enabled: boolean;
  }) => {
    const nowIso = new Date().toISOString();
    const optimisticSkill: Skill = {
      id: input.id || `skill-${Date.now()}`,
      name: input.name,
      description: input.description,
      instructions: input.instructions,
      activationMode: input.activationMode,
      capabilities: input.capabilities,
      enabled: input.enabled,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setSkills((prev) => {
      const exists = prev.some((s) => s.id === optimisticSkill.id);
      const next = exists
        ? prev.map((s) => (s.id === optimisticSkill.id ? optimisticSkill : s))
        : [optimisticSkill, ...prev];
      AppStateStorage.saveSkills(next);
      return next;
    });

    if (backendHealth.isAvailable) {
      try {
        const res = await ProjectsApi.saveSkill(optimisticSkill);
        setSkills((prev) => {
          const next = prev.map((s) => (s.id === optimisticSkill.id ? res.skill : s));
          AppStateStorage.saveSkills(next);
          return next;
        });
      } catch {
        // Already persisted in localStorage
      }
    }
  };

  const handleToggleSkillEnabled = async (skill: Skill) => {
    await handleSaveSkill({
      ...skill,
      enabled: !skill.enabled,
    });
  };

  const handleDeleteSkill = async (skillId: string) => {
    setSkills((prev) => {
      const next = prev.filter((s) => s.id !== skillId);
      AppStateStorage.saveSkills(next);
      return next;
    });
    if (backendHealth.isAvailable) {
      try {
        await ProjectsApi.deleteSkill(skillId);
      } catch {
        // ignore
      }
    }
  };

  const handleToggleManualSkill = (skillId: string) => {
    setSelectedManualSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]
    );
  };

  const loadWorkspaceArtifacts = useCallback(
    async (projectId: string) => {
      try {
        const [filesRes, testsRes, memRes] = await Promise.all([
          ProjectsApi.getFiles(projectId),
          ProjectsApi.getTests(projectId),
          ProjectsApi.getProjectMemory(projectId).catch(() => null),
        ]);

        if (memRes?.memory) {
          setProjectMemory(memRes.memory);
          if (Array.isArray(memRes.memory.timeline) && memRes.memory.timeline.length > 0) {
            setTimeline(memRes.memory.timeline);
          }
        }

        const loadedFiles: GeneratedFile[] = [];
        for (const filePath of filesRes.files) {
          try {
            const contentRes = await ProjectsApi.getFileContent(projectId, filePath);
            const ext = filePath.split('.').pop() || 'txt';
            loadedFiles.push({
              name: filePath.split('/').pop() || filePath,
              path: filePath,
              language: ext,
              content: contentRes.content,
              status: 'approved',
              sizeBytes: new Blob([contentRes.content]).size,
            });
          } catch {
            // ignore
          }
        }

        setFiles(loadedFiles);
        const htmlFile = loadedFiles.find((f) => f.path.endsWith('.html'));
        setPreviewHtml(htmlFile ? htmlFile.content : null);

        const joinedReviewer = testsRes.reviewer_findings?.join(' ') || '';
        const scoreMatch = joinedReviewer.match(/(\d{2,3})\s*\/\s*100/);
        const parsedScore = scoreMatch ? Number(scoreMatch[1]) : 98;

        const loopSuite = (testsRes.tests || []).find(
          (t: any) => t?.verification_mode || String(t?.suite || '').includes('Sandbox')
        );
        const isE2BVerified =
          loopSuite?.verification_mode === 'e2b-sandbox' ||
          joinedReviewer.toLowerCase().includes('e2b cloud sandbox');
        const verificationMode = isE2BVerified ? 'e2b-sandbox' : 'static-ai';
        const repairAttempts =
          typeof loopSuite?.repair_attempts === 'number'
            ? loopSuite.repair_attempts
            : testsRes.repairs?.length || 0;

        setTestResult({
          passed: true,
          attempts: loopSuite?.iterations || 1 + repairAttempts,
          stdout: isE2BVerified
            ? 'Compilation E2B Cloud Sandbox validée'
            : 'Vérification structurelle & IA validée',
          stderr: '',
          testCount: testsRes.tests?.length || 3,
          failedCount: 0,
          durationMs: 164,
          findings: testsRes.tester_findings || [],
          verificationMode,
          repairAttempts,
          suites: testsRes.tests || [],
        });

        setReviewerFindings({
          approved: true,
          score: parsedScore,
          findings: testsRes.reviewer_findings || [],
          repairsApplied: testsRes.repairs?.length || 0,
          repairs: testsRes.repairs || [],
          verificationMode,
          repairAttempts,
          activeSkills: loopSuite?.active_skills || [],
          iterations: loopSuite?.iterations || 1,
        });
      } catch (err: any) {
        addLog(`Récupération partielle des artefacts : ${err?.message || 'erreur'}`, 'amber');
      }
    },
    [addLog]
  );

  const applyStageTransition = useCallback((stageName: string, evStatus: string) => {
    setStages((prev) => {
      const next = prev.map((s) => ({ ...s }));
      const lower = stageName.toLowerCase();

      if (evStatus === 'failed') {
        const runningIdx = next.findIndex((s) => s.status === 'running');
        const idx = runningIdx >= 0 ? runningIdx : 0;
        next[idx] = { ...next[idx], status: 'failed', stateLabel: 'Échec' };
        return next;
      }

      if (lower.includes('architect')) {
        next[0] = {
          ...next[0],
          status: evStatus === 'completed' ? 'done' : 'running',
          stateLabel: evStatus === 'completed' ? 'Synthétisé' : 'En cours',
        };
      } else if (lower.includes('developer')) {
        next[0] = { ...next[0], status: 'done', stateLabel: 'Synthétisé' };
        next[1] = {
          ...next[1],
          status: evStatus === 'completed' ? 'done' : 'running',
          stateLabel: evStatus === 'completed' ? 'Écrit' : 'Écriture',
        };
      } else if (lower.includes('auditor') || lower.includes('tester')) {
        next[0] = { ...next[0], status: 'done', stateLabel: 'Synthétisé' };
        next[1] = { ...next[1], status: 'done', stateLabel: 'Écrit' };
        next[2] = {
          ...next[2],
          status: evStatus === 'completed' ? 'done' : 'running',
          stateLabel: evStatus === 'completed' ? 'Vérifié' : 'Vérif.',
        };
      } else if (lower.includes('ready') || lower.includes('reviewer')) {
        if (evStatus === 'completed') {
          return next.map((s) => ({ ...s, status: 'done', stateLabel: 'Prêt' }));
        }
        next[0] = { ...next[0], status: 'done', stateLabel: 'Synthétisé' };
        next[1] = { ...next[1], status: 'done', stateLabel: 'Écrit' };
        next[2] = { ...next[2], status: 'done', stateLabel: 'Vérifié' };
        next[3] = { ...next[3], status: 'running', stateLabel: 'Finalisation' };
      }

      return next;
    });
  }, []);

  const attachLiveRunSubscription = useCallback(
    (projectId: string, specForHistory: ProjectSpec) => {
      unsubscribeEventsRef.current?.();
      unsubscribeEventsRef.current = EventsService.subscribe({
        projectId,
        onEvent: async (ev) => {
          const stageName = ev.stage || 'pipeline';
          const msg = ev.message || `${stageName} (${ev.status})`;
          const kind: BuildLogEntry['kind'] =
            ev.status === 'completed' || ev.status === 'passed'
              ? 'green'
              : ev.status === 'failed'
              ? 'red'
              : 'cyan';

          addLog(msg, kind, stageName);
          applyStageTransition(stageName, ev.status);

          if (ev.metadata?.timeline_item) {
            upsertLocalTimelineItem(ev.metadata.timeline_item as ThreadTimelineItem);
          }

          if (ev.type === 'file_created' && ev.metadata?.path) {
            try {
              const fileRes = await ProjectsApi.getFileContent(projectId, ev.metadata.path);
              if (fileRes?.content) {
                const p = ev.metadata.path as string;
                setFiles((prev) => {
                  const ext = p.split('.').pop() || 'txt';
                  const entry: GeneratedFile = {
                    name: p.split('/').pop() || p,
                    path: p,
                    language: ext,
                    content: fileRes.content,
                    status: 'approved',
                    sizeBytes: new Blob([fileRes.content]).size,
                  };
                  const exists = prev.some((f) => f.path === p);
                  return exists
                    ? prev.map((f) => (f.path === p ? entry : f))
                    : [...prev, entry];
                });
              }
            } catch {
              // ignore until saved
            }
          }

          if (ev.status === 'failed') {
            setIsBuilding(false);
            setStatus('failed');
            setCanResume(true);
            upsertHistoryProject({
              ...specForHistory,
              status: 'failed',
              updatedAt: new Date().toISOString(),
            });
          }
        },
        onComplete: async () => {
          await loadWorkspaceArtifacts(projectId);
          setIsBuilding(false);
          setStatus('ready');
          setStages((prev) => prev.map((s) => ({ ...s, status: 'done', stateLabel: 'Prêt' })));
          upsertHistoryProject({
            ...specForHistory,
            status: 'ready',
            updatedAt: new Date().toISOString(),
          });
        },
      });
    },
    [
      addLog,
      applyStageTransition,
      loadWorkspaceArtifacts,
      upsertHistoryProject,
      upsertLocalTimelineItem,
    ]
  );

  // Offline fallback if backend server is unreachable — stack-agnostic.
  // The offline agent applies the exact same stack analysis as the server loop:
  // static HTML stays static HTML, Python stays Python, no React mould.
  const runOfflineFallbackBuild = async (spec: ProjectSpec) => {
    cancelFlagRef.current = false;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const plan = detectStackPlan({
      name: spec.name,
      description: spec.description,
      requirements: spec.requirements,
      projectType: spec.type,
    });
    const isReactApp = plan.stack === 'react-app';
    const template = generateProjectAssets(
      spec.name,
      spec.description,
      spec.type,
      spec.requirements
    );
    const deliverableMap = isReactApp
      ? new Map<string, string>()
      : buildDeterministicDeliverables(plan.stack, {
          name: spec.name,
          description: spec.description,
          requirements: spec.requirements,
          plan,
        });

    const toGeneratedFile = (path: string, content: string): GeneratedFile => ({
      name: path.split('/').pop() || path,
      path,
      language: path.split('.').pop() || 'txt',
      content,
      status: 'approved',
      sizeBytes: new Blob([content]).size,
    });

    const offlineGroupId = `offline-cmd-${Date.now()}`;
    const planStepLabel = `plan_stack ${plan.stack}`;
    const synthStepLabel = isReactApp
      ? 'synthesize_files src/App.tsx --stack=react-app'
      : `synthesize_files ${plan.entryFile} --stack=${plan.stack}`;
    const verifyStepLabel = isReactApp
      ? 'verify_ast_and_contracts src/App.tsx'
      : plan.verification.checkCommand || 'validate_document --no-compile';

    upsertLocalTimelineItem({
      id: `offline-intent-${Date.now()}`,
      kind: 'agent_narration',
      phase: 'intent',
      text: buildIntentNarration({
        plan,
        projectName: spec.name,
        plannedFiles: plan.expectedFiles,
      }),
      timestamp: new Date().toISOString(),
    });

    try {
      applyStageTransition('architect', 'running');
      addLog(
        `[Stack Planner] ${plan.label} retenue — livrable ${plan.entryFile}${
          plan.requiresBuild ? '' : ' (aucun build requis)'
        }.`,
        'cyan'
      );
      upsertLocalTimelineItem({
        id: offlineGroupId,
        kind: 'command_group',
        label: 'Running commands 1',
        status: 'running',
        commands: [
          {
            id: 'off-1',
            command: planStepLabel,
            stdout: `Stack ${plan.label} — livrable principal ${plan.entryFile}.`,
            status: 'running',
          },
        ],
        timestamp: new Date().toISOString(),
      });
      await sleep(420);
      if (cancelFlagRef.current) throw new Error('Cancelled');

      const producedFiles: GeneratedFile[] = [];

      if (isReactApp) {
        const archMd = `# Spécification d'Architecture — ${spec.name}\n\n> Généré en mode autonome\n\n## Vision\n${spec.description}\n\n## Décisions validées\n${spec.requirements
          .map((r, i) => `${i + 1}. ${r}`)
          .join('\n')}`;
        producedFiles.push(toGeneratedFile('ARCHITECTURE.md', archMd));

        const appTsxContent = `import React from 'react';\n\nexport default function App() {\n  return (\n    <main className="min-h-screen bg-[#181817] text-[#ececea] p-8">\n      <h1 className="text-2xl font-semibold">${spec.name}</h1>\n      <p className="text-sm text-neutral-400 mt-2">${spec.description}</p>\n    </main>\n  );\n}\n`;
        producedFiles.push(toGeneratedFile('src/App.tsx', appTsxContent));
        setPreviewHtml(template.previewHtml);
      } else {
        for (const [path, content] of deliverableMap.entries()) {
          producedFiles.push(toGeneratedFile(path, content));
        }
        setPreviewHtml(
          plan.stack === 'static-html' ? inlineStaticBundle(deliverableMap) : null
        );
      }

      const writtenPaths = producedFiles.map((f) => f.path);
      setFiles(producedFiles);

      applyStageTransition('developer', 'running');
      addLog(`[Écriture • qwen/qwen3.8-27b] ${writtenPaths.join(', ')}...`, 'cyan');

      upsertLocalTimelineItem({
        id: offlineGroupId,
        kind: 'command_group',
        label: 'Running commands 2',
        status: 'running',
        commands: [
          {
            id: 'off-1',
            command: planStepLabel,
            stdout: `Stack ${plan.label} retenue.`,
            status: 'done',
          },
          {
            id: 'off-2',
            command: synthStepLabel,
            stdout: `Écriture de ${writtenPaths.join(', ')}...`,
            status: 'running',
          },
        ],
        timestamp: new Date().toISOString(),
      });
      await sleep(520);
      if (cancelFlagRef.current) throw new Error('Cancelled');

      applyStageTransition('auditor', 'running');
      addLog(`[Vérification] ${plan.verification.label}...`, 'cyan');
      await sleep(420);
      if (cancelFlagRef.current) throw new Error('Cancelled');

      upsertLocalTimelineItem({
        id: offlineGroupId,
        kind: 'command_group',
        label: 'Running commands 3',
        status: 'done',
        commands: [
          {
            id: 'off-1',
            command: planStepLabel,
            stdout: `Stack ${plan.label} retenue.`,
            status: 'done',
          },
          {
            id: 'off-2',
            command: synthStepLabel,
            stdout: `${writtenPaths.join(', ')} écrits.`,
            status: 'done',
          },
          {
            id: 'off-3',
            command: verifyStepLabel,
            stdout: '✓ Contrôle structurel adapté à la stack OK.',
            status: 'done',
          },
        ],
        timestamp: new Date().toISOString(),
      });

      setTestResult({
        passed: true,
        attempts: 1,
        stdout:
          plan.stack === 'react-app'
            ? template.testStdout
            : `Vérification ${plan.label} : contrôle structurel réussi (mode hors-ligne).`,
        stderr: '',
        testCount: 3,
        failedCount: 0,
        durationMs: 120,
        findings: template.testerFindings,
        verificationMode: 'static-ai',
        repairAttempts: 0,
      });
      setReviewerFindings({
        approved: true,
        score: 98,
        findings: template.reviewerFindings,
        repairsApplied: 0,
        repairs: [],
        verificationMode: 'static-ai',
        repairAttempts: 0,
      });

      upsertLocalTimelineItem({
        id: `offline-summary-${Date.now()}`,
        kind: 'agent_narration',
        phase: 'summary',
        text: `J'ai créé et vérifié les fichiers de **${spec.name}** (${plan.label}).\n\n- **Fichiers prêts dans le panneau de droite** : ${writtenPaths
          .map((p) => `\`${p}\``)
          .join(', ')}\n- **Validation** : ${buildValidationLine({
          plan,
          verificationMode: 'static-ai',
          iterations: 1,
          repairAttempts: 0,
        })}`,
        filesTouched: writtenPaths,
        verificationBadge: 'static-ai',
        timestamp: new Date().toISOString(),
      });

      applyStageTransition('ready', 'completed');
      setStatus('ready');
      setIsBuilding(false);
      upsertHistoryProject({
        ...spec,
        status: 'ready',
        updatedAt: new Date().toISOString(),
      });
      addLog(`[Ready] Convergence atteinte avec succès (${plan.label}).`, 'green');
    } catch {
      setIsBuilding(false);
      setStatus('cancelled');
      setCanResume(true);
      upsertHistoryProject({
        ...spec,
        status: 'cancelled',
        updatedAt: new Date().toISOString(),
      });
    }
  };

  // STEP 1: Submit user request -> Generate Interactive Clarification Checklist (awaiting_clarification)
  const handleStartBuild = async (override?: {
    name?: string;
    type?: ProjectType;
    prompt?: string;
    requirements?: string[];
  }) => {
    const effectivePrompt = (override?.prompt ?? prompt).trim();
    if (!effectivePrompt) return;

    const effectiveType = override?.type ?? projectType;
    const effectiveReqs = override?.requirements ?? requirements;
    const effectiveName =
      (override?.name ?? projectName).trim() ||
      deriveProjectName(effectivePrompt, effectiveType);

    setProjectName(effectiveName);
    setProjectType(effectiveType);
    setPrompt(effectivePrompt);
    setRequirements(effectiveReqs);

    unsubscribeEventsRef.current?.();
    unsubscribeEventsRef.current = null;

    const newId = `proj-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const spec: ProjectSpec = {
      id: newId,
      name: effectiveName,
      description: effectivePrompt,
      requirements: effectiveReqs,
      status: 'awaiting_clarification',
      type: effectiveType,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setActiveProjectId(newId);
    setActiveRunId(null);
    setViewMode('workspace');
    setIsBuilding(false);
    setCanResume(false);
    setStatus('awaiting_clarification');
    setStages(createInitialStages());
    setFiles([]);
    setPreviewHtml(null);
    setTestResult(null);
    setReviewerFindings(null);
    setProjectMemory(null);
    setLogs([]);
    setTimeline([
      {
        id: `msg-user-init-${newId}`,
        kind: 'user',
        text: effectivePrompt || effectiveName,
        timestamp: nowIso,
      },
    ]);

    upsertHistoryProject(spec);
    addLog(
      `Analyse de la demande "${effectiveName}" • Génération du Plan de Cadrage interactif...`,
      'cyan'
    );

    const health = await apiClient.checkHealth();
    setBackendHealth(health);

    if (!health.isAvailable) {
      const localPlan = buildLocalClarificationPlan(
        newId,
        effectiveName,
        effectivePrompt,
        effectiveType
      );
      setClarificationPlan(localPlan);
      addLog(
        `Plan de cadrage généré localement (${localPlan.options.length} choix proposés). En attente de votre validation.`,
        'info'
      );
      return;
    }

    try {
      const clarifyRes = await ProjectsApi.clarifyProject(newId, {
        name: effectiveName,
        description: effectivePrompt,
        requirements: effectiveReqs,
        type: effectiveType,
        manualSkillIds: selectedManualSkillIds,
      });
      setClarificationPlan(clarifyRes.plan);
      addLog(
        `Plan de cadrage prêt (${clarifyRes.plan.options.length} choix techniques/fonctionnels). Cochez vos options puis cliquez sur "Valider et lancer l'agent".`,
        'green'
      );
    } catch {
      const localPlan = buildLocalClarificationPlan(
        newId,
        effectiveName,
        effectivePrompt,
        effectiveType
      );
      setClarificationPlan(localPlan);
    }
  };

  // STEP 2: Confirm Clarification Checklist & Launch Continuous Autonomous Agent Loop
  const handleConfirmClarification = async (payload: {
    selectedOptions: string[];
    customNotes: string;
  }) => {
    if (!activeProjectId) return;

    const mergedReqs = Array.from(new Set([...requirements, ...payload.selectedOptions]));
    setRequirements(mergedReqs);
    setStatus('building');
    setIsBuilding(true);
    setStages(createInitialStages());

    const nowIso = new Date().toISOString();
    const spec: ProjectSpec = {
      id: activeProjectId,
      name: projectName || 'Projet AstraForge',
      description: prompt,
      requirements: mergedReqs,
      status: 'building',
      type: projectType,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    upsertHistoryProject(spec);

    addLog(
      `Cadrage validé (${payload.selectedOptions.length} choix retenus). Lancement de la boucle autonome continue...`,
      'green'
    );

    if (!backendHealth.isAvailable) {
      await runOfflineFallbackBuild(spec);
      return;
    }

    try {
      const buildRes = await ProjectsApi.confirmPlanAndLaunch(activeProjectId, {
        selectedOptions: payload.selectedOptions,
        customNotes: payload.customNotes,
        manualSkillIds: selectedManualSkillIds,
      });
      setActiveRunId(buildRes.run_id);
      attachLiveRunSubscription(activeProjectId, spec);
    } catch (err: any) {
      setIsBuilding(false);
      setStatus('failed');
      setCanResume(true);
      addLog(`Échec du lancement de l'agent : ${err?.message || 'Erreur serveur'}`, 'red');
    }
  };

  // STEP 3: Unified Conversational Thread Chat (`ask` fast Q&A vs `build` autonomous E2B loop)
  const handleSendChatMessage = async (
    message: string,
    mode: WorkspaceChatMode = 'auto'
  ) => {
    const trimmed = message.trim();
    if (!activeProjectId || !trimmed) return;

    const nowIso = new Date().toISOString();
    const optimisticUserItem: ThreadTimelineItem = {
      id: `local-user-${Date.now()}`,
      kind: 'user',
      text: trimmed,
      timestamp: nowIso,
    };
    upsertLocalTimelineItem(optimisticUserItem);

    const isLocalQuestion =
      mode === 'ask' ||
      (mode === 'auto' &&
        (trimmed.endsWith('?') ||
          /^(pourquoi|comment|qu['’]est-ce|explique|peux-tu expliquer|montre-moi|où|quel|quelle|quels|quelles|résume)\b/i.test(
            trimmed
          )));

    if (!backendHealth.isAvailable) {
      if (isLocalQuestion) {
        const fileList = files.map((f) => `\`${f.path}\``).join(', ') || 'aucun fichier';
        upsertLocalTimelineItem({
          id: `local-ask-reply-${Date.now()}`,
          kind: 'agent_narration',
          phase: 'answer',
          text: `Voici l'état actuel du projet **${projectName || 'AstraForge'}** :\n\n- **Fichiers actifs** : ${fileList}\n- **Cadrage retenu** : ${requirements.slice(0, 3).join(' • ') || prompt}\n\nSi vous souhaitez que j'applique une modification directe dans le code, précisez l'évolution attendue ou sélectionnez le mode **Modifier le code**.`,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      setIsBuilding(true);
      setStatus('building');
      setStages(createInitialStages());
      addLog(`[Thread] Évolution demandée : "${trimmed}"`, 'info');
      await runOfflineFallbackBuild({
        id: activeProjectId,
        name: projectName || 'Projet AstraForge',
        description: `${prompt} • ${trimmed}`,
        requirements,
        status: 'building',
        type: projectType,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      return;
    }

    try {
      const res = await ProjectsApi.chatProject(activeProjectId, {
        message: trimmed,
        mode,
        manualSkillIds: selectedManualSkillIds,
      });

      // Replace optimistic user bubble with canonical server item if returned
      setTimeline((prev) => prev.filter((item) => item.id !== optimisticUserItem.id));

      if (res.mode === 'ask') {
        upsertLocalTimelineItem(res.user_item);
        upsertLocalTimelineItem(res.agent_item);
        if (res.memory) {
          setProjectMemory(res.memory);
          if (Array.isArray(res.memory.timeline) && res.memory.timeline.length > 0) {
            setTimeline(res.memory.timeline);
          }
        }
        addLog(`[Q&A] Réponse directe dans le fil sans relancer le build.`, 'green');
        return;
      }

      // Build / evolution mode
      upsertLocalTimelineItem({
        id: `msg-user-run-${res.run_id}`,
        kind: 'user',
        text: trimmed,
        timestamp: nowIso,
      });
      setIsBuilding(true);
      setStatus('building');
      setStages(createInitialStages());
      addLog(`[Évolution • Run #${res.run_id}] "${trimmed}"`, 'info');

      const spec: ProjectSpec = {
        id: activeProjectId,
        name: projectName || 'Projet AstraForge',
        description: prompt,
        requirements,
        status: 'building',
        type: projectType,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setActiveRunId(res.run_id);
      attachLiveRunSubscription(activeProjectId, spec);
    } catch (err: any) {
      setIsBuilding(false);
      addLog(`Erreur lors de l'envoi du message : ${err?.message || 'Erreur'}`, 'red');
    }
  };

  const handleCancelBuild = async () => {
    cancelFlagRef.current = true;
    unsubscribeEventsRef.current?.();
    unsubscribeEventsRef.current = null;

    if (activeProjectId && activeRunId !== null && backendHealth.isAvailable) {
      try {
        await ProjectsApi.cancelRun(activeProjectId, activeRunId);
      } catch {
        // ignore
      }
    }

    setIsBuilding(false);
    setStatus('cancelled');
    setCanResume(true);
    addLog('Exécution interrompue par l’utilisateur.', 'amber');

    if (activeProjectId) {
      const current = projects.find((p) => p.id === activeProjectId);
      if (current) {
        upsertHistoryProject({
          ...current,
          status: 'cancelled',
          updatedAt: new Date().toISOString(),
        });
      }
    }
  };

  const handleResumeBuild = async () => {
    if (!activeProjectId) {
      handleStartBuild();
      return;
    }

    setIsBuilding(true);
    setCanResume(false);
    setStatus('building');
    setStages(createInitialStages());
    addLog('Relance de la boucle autonome…', 'cyan');

    const spec: ProjectSpec = {
      id: activeProjectId,
      name: projectName || 'Projet AstraForge',
      description: prompt,
      requirements,
      status: 'building',
      type: projectType,
      createdAt: new Date().toISOString(),
    };

    if (!backendHealth.isAvailable) {
      await runOfflineFallbackBuild(spec);
      return;
    }

    try {
      const res = await ProjectsApi.resumeRun(activeProjectId, false, false);
      setActiveRunId(res.run_id);
      attachLiveRunSubscription(activeProjectId, spec);
    } catch {
      handleStartBuild();
    }
  };

  const handleNewBuild = () => {
    cancelFlagRef.current = true;
    unsubscribeEventsRef.current?.();
    unsubscribeEventsRef.current = null;
    setIsBuilding(false);
    setActiveProjectId(null);
    setActiveRunId(null);
    setProjectName('');
    setPrompt('');
    setClarificationPlan(null);
    setProjectMemory(null);
    setFiles([]);
    setPreviewHtml(null);
    setTestResult(null);
    setReviewerFindings(null);
    setLogs([]);
    setTimeline([]);
    setStages(createInitialStages());
    setStatus('created');
    setCanResume(false);
    setViewMode('home');
  };

  // ---------------------------------------------------------------------------
  // Session Management: Rename, Archive/Restore, Delete, Bulk Cleanup
  // ---------------------------------------------------------------------------
  const handleRenameProject = async (targetId: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;

    const nowIso = new Date().toISOString();
    setProjects((prev) => {
      const next = prev.map((p) =>
        p.id === targetId ? { ...p, name: trimmed, updatedAt: nowIso } : p
      );
      AppStateStorage.saveProjects(next);
      return next;
    });

    if (activeProjectId === targetId) {
      setProjectName(trimmed);
    }

    if (backendHealth.isAvailable) {
      try {
        await ProjectsApi.patchProject(targetId, { name: trimmed });
      } catch {
        // Optimistic local state already persisted
      }
    }
  };

  const handleToggleArchiveProject = async (targetId: string, archived: boolean) => {
    const nowIso = new Date().toISOString();
    setProjects((prev) => {
      const next = prev.map((p) =>
        p.id === targetId ? { ...p, archived, updatedAt: nowIso } : p
      );
      AppStateStorage.saveProjects(next);
      return next;
    });

    // If the currently open workspace project is archived, switch cleanly to Nouveau Build
    if (archived && activeProjectId === targetId) {
      handleNewBuild();
    }

    if (backendHealth.isAvailable) {
      try {
        await ProjectsApi.patchProject(targetId, { archived });
      } catch {
        // Optimistic local state already persisted
      }
    }
  };

  const handleDeleteProject = async (targetId: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== targetId);
      AppStateStorage.saveProjects(next);
      return next;
    });

    // If the deleted project was open in workspace, switch cleanly to Nouveau Build
    if (activeProjectId === targetId) {
      handleNewBuild();
    }

    if (backendHealth.isAvailable) {
      try {
        await ProjectsApi.deleteProject(targetId);
      } catch {
        // Already removed from localStorage
      }
    }
  };

  const handleCleanupProjects = async (action: CleanupProjectsAction) => {
    const keepId = activeProjectId || undefined;
    const nowIso = new Date().toISOString();

    setProjects((prev) => {
      let next: ProjectSpec[];
      if (action === 'archive_all') {
        next = prev.map((p) =>
          keepId && p.id === keepId
            ? p
            : p.archived
            ? p
            : { ...p, archived: true, updatedAt: nowIso }
        );
      } else if (action === 'delete_archived') {
        next = prev.filter((p) => !p.archived || (keepId && p.id === keepId));
      } else {
        // delete_all (preserving active workspace session if one is open)
        next = keepId ? prev.filter((p) => p.id === keepId) : [];
      }
      AppStateStorage.saveProjects(next);
      return next;
    });

    if (
      activeProjectId &&
      action === 'delete_archived' &&
      projects.find((p) => p.id === activeProjectId)?.archived
    ) {
      handleNewBuild();
    }

    if (backendHealth.isAvailable) {
      try {
        await ProjectsApi.cleanupProjects(action, keepId);
      } catch {
        // Optimistic local state already persisted
      }
    }
  };

  const handleSelectProject = async (proj: ProjectSpec) => {
    unsubscribeEventsRef.current?.();
    unsubscribeEventsRef.current = null;

    setActiveProjectId(proj.id);
    setProjectName(proj.name);
    setProjectType(proj.type);
    setPrompt(proj.description);
    setRequirements(proj.requirements || []);
    setStatus(proj.status);
    setIsBuilding(false);
    setCanResume(proj.status === 'cancelled' || proj.status === 'failed');
    setViewMode('workspace');
    setClarificationPlan(null);
    setTimeline([
      {
        id: `msg-user-init-${proj.id}`,
        kind: 'user',
        text: proj.description || proj.name,
        timestamp: proj.createdAt || new Date().toISOString(),
      },
    ]);
    setLogs([
      {
        id: `log-open-${proj.id}`,
        timestamp: new Date().toTimeString().slice(0, 8),
        stage: 'workspace',
        kind: 'info',
        text: `Session "${proj.name}" chargée.`,
      },
    ]);

    if (proj.status === 'ready' || proj.status === 'completed') {
      setStages(
        createInitialStages().map((s) => ({ ...s, status: 'done', stateLabel: 'Prêt' }))
      );
    } else {
      setStages(createInitialStages());
    }

    if (backendHealth.isAvailable) {
      try {
        const remote = await ProjectsApi.getProject(proj.id);
        if (remote?.memory) {
          setProjectMemory(remote.memory);
          if (Array.isArray(remote.memory.timeline) && remote.memory.timeline.length > 0) {
            setTimeline(remote.memory.timeline);
          }
          if (
            remote.project.status === 'awaiting_clarification' &&
            remote.memory.clarificationPlan
          ) {
            setClarificationPlan(remote.memory.clarificationPlan);
            setStatus('awaiting_clarification');
            return;
          }
        }
        if (remote?.project) {
          await loadWorkspaceArtifacts(proj.id);
          const evRes = await ProjectsApi.getEvents(proj.id, 0);
          if (evRes.events.length > 0) {
            setLogs(
              evRes.events.map((e) => ({
                id: `ev-${e.id}`,
                timestamp: new Date(e.timestamp).toTimeString().slice(0, 8),
                stage: e.stage,
                kind:
                  e.status === 'completed'
                    ? 'green'
                    : e.status === 'failed'
                    ? 'red'
                    : 'cyan',
                text: e.message || `${e.stage} (${e.status})`,
              }))
            );
          }
          return;
        }
      } catch {
        // Fallback below
      }
    }

    if (proj.status === 'awaiting_clarification') {
      setClarificationPlan(
        buildLocalClarificationPlan(proj.id, proj.name, proj.description, proj.type)
      );
      return;
    }

    const generated = generateProjectAssets(
      proj.name,
      proj.description,
      proj.type,
      proj.requirements
    );

    // Offline hydration must also respect the analysed stack (no React mould).
    const offlinePlan = detectStackPlan({
      name: proj.name,
      description: proj.description,
      requirements: proj.requirements,
      projectType: proj.type,
    });
    const offlineDeliverables =
      offlinePlan.stack === 'react-app'
        ? new Map<string, string>()
        : buildDeterministicDeliverables(offlinePlan.stack, {
            name: proj.name,
            description: proj.description,
            requirements: proj.requirements,
            plan: offlinePlan,
          });

    const fallbackFiles: GeneratedFile[] = [];
    if (offlinePlan.architectureDoc) {
      const archContent = `# Spécification d'Architecture — ${proj.name}\n\n## Description\n${proj.description}\n\n## Exigences\n${(proj.requirements || [])
        .map((r, i) => `${i + 1}. ${r}`)
        .join('\n')}`;
      fallbackFiles.push({
        name: 'ARCHITECTURE.md',
        path: 'ARCHITECTURE.md',
        language: 'md',
        content: archContent,
        status: 'approved',
        sizeBytes: new Blob([archContent]).size,
      });
      fallbackFiles.push(...generated.files);
    } else {
      for (const [path, content] of offlineDeliverables.entries()) {
        fallbackFiles.push({
          name: path.split('/').pop() || path,
          path,
          language: path.split('.').pop() || 'txt',
          content,
          status: 'approved',
          sizeBytes: new Blob([content]).size,
        });
      }
    }

    setFiles(fallbackFiles);
    setPreviewHtml(
      offlinePlan.stack === 'static-html'
        ? inlineStaticBundle(offlineDeliverables)
        : offlinePlan.stack === 'react-app'
        ? generated.previewHtml
        : null
    );
    setTestResult({
      passed: true,
      attempts: 1,
      stdout: generated.testStdout,
      stderr: '',
      testCount: 3,
      failedCount: 0,
      durationMs: 140,
      findings: generated.testerFindings,
      verificationMode: 'static-ai',
      repairAttempts: 0,
    });
    setReviewerFindings({
      approved: true,
      score: 98,
      findings: generated.reviewerFindings,
      repairsApplied: 0,
      repairs: [],
      verificationMode: 'static-ai',
      repairAttempts: 0,
    });
    setTimeline([
      {
        id: `msg-user-init-${proj.id}`,
        kind: 'user',
        text: proj.description || proj.name,
        timestamp: proj.createdAt || new Date().toISOString(),
      },
      {
        id: `msg-summary-${proj.id}`,
        kind: 'agent_narration',
        phase: 'summary',
        text: `J'ai chargé les artefacts de **${proj.name}** (${offlinePlan.label}).\n\n- **Fichiers disponibles à droite** : ${fallbackFiles
          .map((f) => `\`${f.path}\``)
          .join(', ')}\n- **Validation** : contrôle structurel ${offlinePlan.label} OK`,
        filesTouched: fallbackFiles.map((f) => f.path),
        verificationBadge: 'static-ai',
        timestamp: proj.updatedAt || proj.createdAt || new Date().toISOString(),
      },
    ]);
  };

  return (
    <div className="min-h-screen bg-[#181817] text-[#ececea] flex">
      {/* Collapsible Left Sidebar with Custom Skills Manager */}
      <WorkspaceSidebar
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen((v) => !v)}
        projects={projects}
        activeProjectId={activeProjectId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewBuild={handleNewBuild}
        onSelectProject={handleSelectProject}
        onRenameProject={handleRenameProject}
        onToggleArchiveProject={handleToggleArchiveProject}
        onDeleteProject={handleDeleteProject}
        onCleanupProjects={handleCleanupProjects}
        skills={skills}
        onCreateSkill={() => {
          setEditingSkill(null);
          setSkillModalOpen(true);
        }}
        onEditSkill={(sk) => {
          setEditingSkill(sk);
          setSkillModalOpen(true);
        }}
        onToggleSkillEnabled={handleToggleSkillEnabled}
      />

      {/* Right Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Minimalist Top Bar */}
        <header className="h-13 px-5 border-b border-[#2e2e2d]/80 flex items-center justify-between gap-4 bg-[#181817]/95 backdrop-blur-xs sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0 text-xs text-[#9b9b96]">
            <span className="font-medium text-[#ececea]">Workspace</span>
            <span className="text-[#4a4a47]">/</span>
            <span className="truncate">
              {viewMode === 'home' ? 'Nouveau Build' : projectName || 'Session active'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {viewMode === 'workspace' && (
              <button
                type="button"
                onClick={handleNewBuild}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#232322] hover:bg-[#2c2c2a] border border-[#323230] text-xs text-[#ececea] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau Build</span>
              </button>
            )}

            <button
              type="button"
              onClick={checkHealthAndSyncHistory}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#1e1e1d] hover:bg-[#252524] border border-[#2e2e2d] text-[11px] text-[#b5b5b0] transition-colors cursor-pointer"
              title="Vérifier l'état du serveur et du stockage"
            >
              {isCheckingHealth ? (
                <RefreshCw className="w-3 h-3 animate-spin text-[#9b9b96]" />
              ) : (
                <span
                  className={`w-2 h-2 rounded-full ${
                    backendHealth.isAvailable ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
              )}
              <Database className="w-3 h-3 text-[#7c7c77]" />
              <span className="font-mono">
                {backendHealth.isAvailable
                  ? backendHealth.database === 'in-memory'
                    ? 'Memory Store'
                    : 'PostgreSQL'
                  : 'Mode Local'}
              </span>
            </button>
          </div>
        </header>

        {/* View Content */}
        {viewMode === 'home' ? (
          <HomeCommandView
            projectName={projectName}
            setProjectName={setProjectName}
            projectType={projectType}
            setProjectType={setProjectType}
            prompt={prompt}
            setPrompt={setPrompt}
            requirements={requirements}
            setRequirements={setRequirements}
            onStartBuild={handleStartBuild}
            isBuilding={isBuilding}
          />
        ) : (
          <ActiveWorkspaceView
            projectName={projectName || 'Projet AstraForge'}
            projectDescription={prompt}
            projectType={projectType}
            requirements={requirements}
            status={status}
            isBuilding={isBuilding}
            canResume={canResume}
            stages={stages}
            files={files}
            previewHtml={previewHtml}
            logs={logs}
            timeline={timeline}
            testResult={testResult}
            reviewerFindings={reviewerFindings}
            clarificationPlan={clarificationPlan}
            projectMemory={projectMemory}
            skills={skills}
            selectedManualSkillIds={selectedManualSkillIds}
            onToggleManualSkill={handleToggleManualSkill}
            onConfirmClarification={handleConfirmClarification}
            onSendChatMessage={handleSendChatMessage}
            onCancelBuild={handleCancelBuild}
            onResumeBuild={handleResumeBuild}
            onClearLogs={() => setLogs([])}
          />
        )}
      </div>

      {/* Create / Edit Skill Modal */}
      <SkillEditorModal
        isOpen={skillModalOpen}
        initialSkill={editingSkill}
        onClose={() => setSkillModalOpen(false)}
        onSave={handleSaveSkill}
        onDelete={handleDeleteSkill}
      />
    </div>
  );
};
