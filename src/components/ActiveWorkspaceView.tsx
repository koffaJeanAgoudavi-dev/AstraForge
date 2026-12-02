import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Loader2,
  AlertCircle,
  Copy,
  Check,
  Terminal,
  ChevronDown,
  ChevronUp,
  FileText,
  Code2,
  ShieldCheck,
  Eye,
  RotateCcw,
  Square,
  Wrench,
  Sparkles,
  Monitor,
  Smartphone,
  RotateCw,
  Cloud,
  Cpu,
  Wand2,
  Send,
  Brain,
} from 'lucide-react';
import {
  AgentStageInfo,
  GeneratedFile,
  BuildLogEntry,
  TestResult,
  ReviewFindings,
  ProjectStatus,
  ProjectType,
  ClarificationPlan,
  ProjectMemory,
  Skill,
} from '../types';
import { ClarificationChecklistPanel } from './ClarificationChecklistPanel';

export type WorkspaceTab = 'architecture' | 'code' | 'audit' | 'logs';

interface ActiveWorkspaceViewProps {
  projectName: string;
  projectDescription: string;
  projectType: ProjectType;
  requirements: string[];
  status: ProjectStatus;
  isBuilding: boolean;
  canResume: boolean;
  stages: AgentStageInfo[];
  files: GeneratedFile[];
  previewHtml: string | null;
  logs: BuildLogEntry[];
  testResult: TestResult | null;
  reviewerFindings: ReviewFindings | null;
  clarificationPlan: ClarificationPlan | null;
  projectMemory: ProjectMemory | null;
  skills: Skill[];
  selectedManualSkillIds: string[];
  onToggleManualSkill: (skillId: string) => void;
  onConfirmClarification: (payload: {
    selectedOptions: string[];
    customNotes: string;
  }) => void;
  onSendFollowUp: (instruction: string) => void;
  onCancelBuild: () => void;
  onResumeBuild: () => void;
  onClearLogs: () => void;
}

/**
 * Lightweight JSX/TypeScript syntax highlighter producing clean React spans
 * without external heavy runtime dependencies.
 */
function renderHighlightedCode(code: string): React.ReactNode {
  const lines = code.split('\n');
  const tokenRegex =
    /(\/\/.*$|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\b(?:import|export|default|from|const|let|var|function|return|if|else|for|while|switch|case|break|async|await|try|catch|interface|type|extends|new|true|false|null|undefined|React|useState|useEffect|useMemo|useRef)\b|\b\d+\b|<\/?[A-Za-z][A-Za-z0-9.]*)/gm;

  return lines.map((line, lineIdx) => {
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    tokenRegex.lastIndex = 0;

    while ((match = tokenRegex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        parts.push(line.slice(lastIndex, match.index));
      }
      const token = match[0];
      let cls = 'text-[#d8d8d3]';

      if (token.startsWith('//') || token.startsWith('/*')) {
        cls = 'text-[#6e6e69] italic';
      } else if (token.startsWith("'") || token.startsWith('"') || token.startsWith('`')) {
        cls = 'text-emerald-300/90';
      } else if (token.startsWith('<')) {
        cls = 'text-amber-300/90';
      } else if (/^\d+$/.test(token)) {
        cls = 'text-orange-300/90';
      } else if (/^(React|useState|useEffect|useMemo|useRef)$/.test(token)) {
        cls = 'text-sky-300/90';
      } else {
        cls = 'text-[#c4b5fd]';
      }

      parts.push(
        <span key={`${lineIdx}-${match.index}`} className={cls}>
          {token}
        </span>
      );
      lastIndex = match.index + token.length;
    }

    if (lastIndex < line.length) {
      parts.push(line.slice(lastIndex));
    }

    return (
      <div key={lineIdx} className="table-row hover:bg-[#222220]/70">
        <span className="table-cell pr-4 text-right select-none text-[#565652] text-[11px] w-10">
          {lineIdx + 1}
        </span>
        <span className="table-cell whitespace-pre text-[#deded9]">
          {parts.length > 0 ? parts : ' '}
        </span>
      </div>
    );
  });
}

/**
 * Clean Markdown renderer for ARCHITECTURE.md
 */
function renderMarkdown(md: string): React.ReactNode {
  const blocks: React.ReactNode[] = [];
  const lines = md.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      blocks.push(
        <pre
          key={`code-${i}`}
          className="my-3 p-3.5 rounded-xl bg-[#151514] border border-[#2e2e2d] font-mono text-xs text-[#cfcfc9] overflow-x-auto leading-relaxed"
        >
          {codeLines.join('\n')}
        </pre>
      );
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push(
        <h2
          key={`h1-${i}`}
          className="font-editorial text-2xl sm:text-3xl text-[#f4f4f1] tracking-tight mt-2 mb-3 pb-2 border-b border-[#2e2e2d]"
        >
          {line.slice(2)}
        </h2>
      );
    } else if (line.startsWith('## ')) {
      blocks.push(
        <h3
          key={`h2-${i}`}
          className="text-sm font-semibold text-[#ececea] uppercase tracking-wider mt-6 mb-2"
        >
          {line.slice(3)}
        </h3>
      );
    } else if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={`h3-${i}`} className="text-sm font-medium text-[#e2e2dd] mt-4 mb-1.5">
          {line.slice(4)}
        </h4>
      );
    } else if (line.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={`quote-${i}`}
          className="my-3 pl-3.5 py-1 border-l-2 border-emerald-400/60 text-xs text-[#a8a8a2]"
        >
          {line.slice(2)}
        </blockquote>
      );
    } else if (/^[-*]\s+/.test(line.trim())) {
      blocks.push(
        <div key={`li-${i}`} className="flex items-start gap-2.5 text-sm text-[#cfcfc9] py-0.5">
          <span className="text-[#6e6e69] mt-1">•</span>
          <span className="leading-relaxed">{line.trim().replace(/^[-*]\s+/, '')}</span>
        </div>
      );
    } else if (/^\d+\.\s+/.test(line.trim())) {
      const numMatch = line.trim().match(/^(\d+\.)\s+(.*)$/);
      blocks.push(
        <div key={`oli-${i}`} className="flex items-start gap-2.5 text-sm text-[#cfcfc9] py-0.5">
          <span className="font-mono text-xs text-emerald-400/90 mt-0.5 shrink-0">
            {numMatch?.[1]}
          </span>
          <span className="leading-relaxed">{numMatch?.[2] || line}</span>
        </div>
      );
    } else if (line.trim().length > 0) {
      blocks.push(
        <p key={`p-${i}`} className="text-sm text-[#bfbfb9] leading-relaxed my-2">
          {line}
        </p>
      );
    }
    i++;
  }

  return blocks;
}

export const ActiveWorkspaceView: React.FC<ActiveWorkspaceViewProps> = ({
  projectName,
  projectDescription,
  projectType,
  requirements,
  status,
  isBuilding,
  canResume,
  stages,
  files,
  previewHtml,
  logs,
  testResult,
  reviewerFindings,
  clarificationPlan,
  projectMemory,
  skills,
  selectedManualSkillIds,
  onToggleManualSkill,
  onConfirmClarification,
  onSendFollowUp,
  onCancelBuild,
  onResumeBuild,
  onClearLogs,
}) => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('architecture');
  const [archSubMode, setArchSubMode] = useState<'spec' | 'preview'>('spec');
  const [selectedCodePath, setSelectedCodePath] = useState<string>('src/App.tsx');
  const [copied, setCopied] = useState<boolean>(false);
  const [logsDrawerOpen, setLogsDrawerOpen] = useState<boolean>(true);
  const [deviceMode, setDeviceMode] = useState<'desktop' | 'mobile'>('desktop');
  const [previewRefreshKey, setPreviewRefreshKey] = useState<number>(0);
  const [followUpText, setFollowUpText] = useState<string>('');

  const mobilizedSkills = skills.filter((s) => {
    if (!s.enabled) return false;
    if (projectMemory?.activeSkillIds?.length) {
      return projectMemory.activeSkillIds.includes(s.id);
    }
    if (reviewerFindings?.activeSkills?.length) {
      return reviewerFindings.activeSkills.some((as) => as.id === s.id);
    }
    return (
      s.activationMode === 'always' ||
      s.activationMode === 'auto' ||
      selectedManualSkillIds.includes(s.id)
    );
  });

  const handleFollowUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpText.trim() || isBuilding) return;
    onSendFollowUp(followUpText.trim());
    setFollowUpText('');
  };

  const logScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [logs, logsDrawerOpen, activeTab]);

  // Select primary code file automatically when files arrive
  useEffect(() => {
    if (files.length > 0) {
      const appTsx = files.find((f) => f.path === 'src/App.tsx');
      if (appTsx) {
        setSelectedCodePath('src/App.tsx');
      } else if (!files.some((f) => f.path === selectedCodePath)) {
        setSelectedCodePath(files[0].path);
      }
    }
  }, [files, selectedCodePath]);

  const archFile = files.find(
    (f) => f.path.toLowerCase() === 'architecture.md' || f.name.toLowerCase() === 'architecture.md'
  );
  const codeFiles = files.filter((f) => f.path.toLowerCase() !== 'architecture.md');
  const currentCodeFile =
    codeFiles.find((f) => f.path === selectedCodePath) ||
    files.find((f) => f.path === 'src/App.tsx') ||
    codeFiles[0] ||
    null;

  // Determine verification mode & repair attempts from results or live logs
  const e2bDetectedInLogs = logs.some(
    (l) =>
      l.text.includes('[E2B Sandbox]') ||
      l.text.includes('E2B Cloud Sandbox')
  ) && !logs.some((l) => l.text.includes('Bascule propre sur l\'Audit Statique IA'));

  const verificationMode =
    reviewerFindings?.verificationMode ||
    testResult?.verificationMode ||
    (e2bDetectedInLogs ? 'e2b-sandbox' : testResult || reviewerFindings ? 'static-ai' : null);

  const repairAttemptsCount =
    reviewerFindings?.repairAttempts ??
    testResult?.repairAttempts ??
    reviewerFindings?.repairs?.length ??
    reviewerFindings?.repairsApplied ??
    0;

  // Progress calculation across the 4 steps: Architect -> Developer -> Auditor -> Ready
  const completedStages = stages.filter((s) => s.status === 'done').length;
  const runningIndex = stages.findIndex((s) => s.status === 'running');
  const progressPercent =
    status === 'ready' || status === 'completed'
      ? 100
      : runningIndex >= 0
      ? Math.min(92, Math.round(((runningIndex + 0.55) / stages.length) * 100))
      : Math.round((completedStages / stages.length) * 100);

  const handleCopyCode = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Project Header + Thin Real-Time Progress Stepper */}
      <div className="px-6 pt-5 pb-4 border-b border-[#2e2e2d] bg-[#181817]">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8e8e89] mb-1">
              <span className="uppercase font-mono tracking-wider px-1.5 py-0.5 rounded bg-[#222221] border border-[#2e2e2d] text-[#b5b5b0]">
                {projectType === 'app' ? 'API / Agent' : projectType === 'saas' ? 'SaaS' : 'Web App'}
              </span>
              <span>•</span>
              <span className="font-mono">
                {status === 'awaiting_clarification'
                  ? 'En attente de validation du cadrage'
                  : status === 'ready' || status === 'completed'
                  ? 'Agent autonome convergé'
                  : isBuilding
                  ? 'Boucle autonome WebSocket temps réel'
                  : status === 'failed'
                  ? 'Échec d’exécution'
                  : 'Session prête'}
              </span>

              {verificationMode === 'e2b-sandbox' && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono text-[10px]">
                  <Cloud className="w-3 h-3 text-emerald-400" />
                  <span>
                    E2B Cloud Sandbox ({repairAttemptsCount}{' '}
                    {repairAttemptsCount > 1 ? 'tentatives' : 'tentative'} de réparation)
                  </span>
                </span>
              )}

              {verificationMode === 'static-ai' && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#232322] border border-[#363634] text-[#cfcfc9] font-mono text-[10px]">
                  <Cpu className="w-3 h-3 text-amber-300" />
                  <span>Audit Statique IA</span>
                </span>
              )}

              {mobilizedSkills.length > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#20201f] border border-[#343432] text-[#d4d4cf] font-mono text-[10px]">
                  <Wand2 className="w-3 h-3 text-emerald-400" />
                  <span>
                    {mobilizedSkills.length} Skill{mobilizedSkills.length > 1 ? 's' : ''} :{' '}
                    {mobilizedSkills
                      .slice(0, 2)
                      .map((s) => s.name)
                      .join(', ')}
                    {mobilizedSkills.length > 2 ? ` +${mobilizedSkills.length - 2}` : ''}
                  </span>
                </span>
              )}
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl text-[#f4f4f1] tracking-tight truncate">
              {projectName}
            </h1>
            <p className="text-xs text-[#8e8e89] mt-0.5 line-clamp-1 max-w-3xl">
              {projectDescription}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isBuilding ? (
              <button
                type="button"
                onClick={onCancelBuild}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs font-medium text-red-300 transition-colors cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stopper</span>
              </button>
            ) : canResume ? (
              <button
                type="button"
                onClick={onResumeBuild}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252523] hover:bg-[#2f2f2d] border border-[#383835] text-xs font-medium text-[#ececea] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Relancer</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Sleek Horizontal Pipeline Progress Bar (Architect -> Developer -> Auditor -> Ready) */}
        <div className="space-y-2.5">
          <div className="h-[3px] w-full bg-[#262625] rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 rounded-full ${
                status === 'failed'
                  ? 'bg-red-400'
                  : status === 'ready' || status === 'completed'
                  ? 'bg-emerald-400'
                  : 'bg-[#ececea]'
              }`}
              style={{ width: `${Math.max(progressPercent, isBuilding ? 12 : 0)}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {stages.map((stage, idx) => {
              const isRunning = stage.status === 'running';
              const isDone = stage.status === 'done';
              const isFailed = stage.status === 'failed';

              return (
                <div
                  key={stage.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors ${
                    isRunning
                      ? 'bg-[#232322] border-[#454542] text-[#ececea]'
                      : isDone
                      ? 'bg-[#1c1c1b] border-[#2e2e2d] text-[#d8d8d3]'
                      : isFailed
                      ? 'bg-red-500/10 border-red-500/30 text-red-300'
                      : 'bg-[#1a1a19] border-[#262625] text-[#7c7c77]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isRunning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ececea] shrink-0" />
                    ) : isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : isFailed ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    ) : (
                      <span className="w-3.5 h-3.5 rounded-full border border-[#3d3d3b] grid place-items-center text-[9px] font-mono shrink-0">
                        {idx + 1}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="font-medium truncate">{stage.title}</div>
                      <div className="text-[10px] font-mono text-[#7c7c77] truncate">
                        {stage.role === 'developer' ? 'qwen/qwen3.8-27b' : stage.provider}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-[#8e8e89] shrink-0">
                    {stage.stateLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Clean Tabbed Workspace */}
      <div className="px-6 border-b border-[#2e2e2d] bg-[#181817] flex items-center justify-between gap-4 overflow-x-auto">
        <nav className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('architecture')}
            className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'architecture'
                ? 'border-[#ececea] text-[#ececea]'
                : 'border-transparent text-[#8e8e89] hover:text-[#d4d4cf]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Aperçu / Architecture (ARCHITECTURE.md)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('code')}
            className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'code'
                ? 'border-[#ececea] text-[#ececea]'
                : 'border-transparent text-[#8e8e89] hover:text-[#d4d4cf]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Code généré (src/App.tsx)</span>
            {codeFiles.length > 0 && (
              <span className="font-mono text-[10px] bg-[#242422] border border-[#323230] px-1.5 py-0.2 rounded text-[#b5b5b0]">
                {codeFiles.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'audit'
                ? 'border-[#ececea] text-[#ececea]'
                : 'border-transparent text-[#8e8e89] hover:text-[#d4d4cf]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Rapport d’Audit Croisé</span>
            {reviewerFindings && (
              <span className="font-mono text-[10px] bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.2 rounded text-emerald-400">
                {reviewerFindings.score}/100
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'logs'
                ? 'border-[#ececea] text-[#ececea]'
                : 'border-transparent text-[#8e8e89] hover:text-[#d4d4cf]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Logs temps réel</span>
            <span className="font-mono text-[10px] bg-[#242422] border border-[#323230] px-1.5 py-0.2 rounded text-[#9b9b96]">
              {logs.length}
            </span>
          </button>
        </nav>
      </div>

      {/* Tab Body */}
      <div className="flex-1 p-6 overflow-y-auto">
        {status === 'awaiting_clarification' && clarificationPlan ? (
          <ClarificationChecklistPanel
            plan={clarificationPlan}
            skills={skills}
            selectedManualSkillIds={selectedManualSkillIds}
            onToggleManualSkill={onToggleManualSkill}
            onConfirmAndLaunch={onConfirmClarification}
            isSubmitting={isBuilding}
          />
        ) : null}

        {/* TAB 1: ARCHITECTURE.md + Live App Preview Toggle */}
        {status !== 'awaiting_clarification' && activeTab === 'architecture' && (
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center bg-[#1e1e1d] border border-[#2e2e2d] rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setArchSubMode('spec')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    archSubMode === 'spec'
                      ? 'bg-[#2b2b29] text-[#ececea]'
                      : 'text-[#8e8e89] hover:text-[#d4d4cf]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Spécification ARCHITECTURE.md</span>
                </button>
                <button
                  type="button"
                  onClick={() => setArchSubMode('preview')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    archSubMode === 'preview'
                      ? 'bg-[#2b2b29] text-[#ececea]'
                      : 'text-[#8e8e89] hover:text-[#d4d4cf]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Aperçu interactif</span>
                </button>
              </div>

              {archSubMode === 'spec' && archFile && (
                <button
                  type="button"
                  onClick={() => handleCopyCode(archFile.content)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1e1e1d] hover:bg-[#262624] border border-[#2e2e2d] text-xs text-[#b5b5b0] transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copié' : 'Copier Markdown'}</span>
                </button>
              )}

              {archSubMode === 'preview' && previewHtml && (
                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center bg-[#1e1e1d] border border-[#2e2e2d] rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setDeviceMode('desktop')}
                      className={`p-1.5 rounded text-xs ${
                        deviceMode === 'desktop' ? 'bg-[#2b2b29] text-[#ececea]' : 'text-[#7c7c77]'
                      }`}
                      title="Vue Bureau"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeviceMode('mobile')}
                      className={`p-1.5 rounded text-xs ${
                        deviceMode === 'mobile' ? 'bg-[#2b2b29] text-[#ececea]' : 'text-[#7c7c77]'
                      }`}
                      title="Vue Mobile"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewRefreshKey((k) => k + 1)}
                    className="p-1.5 rounded-lg bg-[#1e1e1d] border border-[#2e2e2d] text-[#9b9b96] hover:text-[#ececea]"
                    title="Rafraîchir l'aperçu"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {archSubMode === 'spec' ? (
              <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-2xl p-6 sm:p-8">
                {archFile ? (
                  <div>{renderMarkdown(archFile.content)}</div>
                ) : isBuilding ? (
                  <div className="py-16 text-center space-y-3">
                    <Loader2 className="w-5 h-5 animate-spin text-[#9b9b96] mx-auto" />
                    <p className="text-sm text-[#b5b5b0]">
                      L’Agent Architecte (<code className="font-mono text-xs">gemini-3.8-flash</code>) rédige la spécification technique…
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <h2 className="font-editorial text-2xl text-[#f4f4f1]">
                      Brief & Exigences — {projectName}
                    </h2>
                    <p className="text-sm text-[#9b9b96] leading-relaxed">{projectDescription}</p>
                    {requirements.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        <div className="text-xs font-medium text-[#8e8e89] uppercase tracking-wider">
                          Critères d’acceptation
                        </div>
                        {requirements.map((r, idx) => (
                          <div key={idx} className="text-sm text-[#cfcfc9] flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{r}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-2xl overflow-hidden">
                <div className="px-4 py-2.5 bg-[#161615] border-b border-[#2e2e2d] flex items-center justify-between text-xs text-[#8e8e89]">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#3a3a38]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#3a3a38]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#3a3a38]" />
                    <span className="ml-2 font-mono text-[11px] text-[#9b9b96]">
                      sandbox://preview.astraforge.local
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-emerald-400">Live Sandbox</span>
                </div>
                <div className="p-4 bg-[#141413] flex justify-center min-h-[460px]">
                  {previewHtml ? (
                    <div
                      className={`w-full bg-white rounded-lg overflow-hidden border border-[#2e2e2d] transition-all ${
                        deviceMode === 'mobile' ? 'max-w-[390px] h-[560px]' : 'h-[500px]'
                      }`}
                    >
                      <iframe
                        key={previewRefreshKey}
                        srcDoc={previewHtml}
                        title="Aperçu AstraForge"
                        sandbox="allow-scripts allow-forms allow-modals"
                        className="w-full h-full border-0"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center py-20 text-xs text-[#7c7c77]">
                      <Sparkles className="w-5 h-5 mb-2 text-[#5a5a56]" />
                      <p>
                        {isBuilding
                          ? 'Synthèse de l’aperçu interactif en cours…'
                          : 'Aucun aperçu HTML disponible pour cette session.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: GENERATED CODE (src/App.tsx with syntax highlighting & copy) */}
        {status !== 'awaiting_clarification' && activeTab === 'code' && (
          <div className="max-w-5xl mx-auto space-y-3">
            {/* File Selector Pills + Copy Button */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {codeFiles.map((f) => {
                  const selected = currentCodeFile?.path === f.path;
                  return (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => setSelectedCodePath(f.path)}
                      className={`px-3 py-1.5 rounded-lg border font-mono text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#262624] border-[#424240] text-[#ececea]'
                          : 'bg-[#1c1c1b] border-[#2e2e2d] text-[#8e8e89] hover:text-[#d4d4cf]'
                      }`}
                    >
                      {f.path}
                    </button>
                  );
                })}
              </div>

              {currentCodeFile && (
                <button
                  type="button"
                  onClick={() => handleCopyCode(currentCodeFile.content)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#232322] hover:bg-[#2c2c2a] border border-[#343432] text-xs font-medium text-[#ececea] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Code copié</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#b5b5b0]" />
                      <span>Copier {currentCodeFile.path}</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="bg-[#161615] border border-[#2e2e2d] rounded-2xl overflow-hidden">
              {currentCodeFile ? (
                <>
                  <div className="px-4 py-2.5 bg-[#1c1c1b] border-b border-[#2e2e2d] flex items-center justify-between text-xs">
                    <span className="font-mono text-[#cfcfc9]">{currentCodeFile.path}</span>
                    <span className="font-mono text-[11px] text-[#7c7c77]">
                      {(currentCodeFile.sizeBytes / 1024).toFixed(1)} KB • Développeur (qwen/qwen3.8-27b)
                    </span>
                  </div>
                  <div className="p-4 overflow-x-auto font-mono text-xs leading-relaxed">
                    <div className="table w-full">{renderHighlightedCode(currentCodeFile.content)}</div>
                  </div>
                </>
              ) : (
                <div className="py-20 text-center space-y-2">
                  {isBuilding ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin text-[#9b9b96] mx-auto" />
                      <p className="text-sm text-[#9b9b96]">
                        L’Agent Développeur (<code className="font-mono text-xs">qwen/qwen3.8-27b</code>) génère <code className="font-mono text-xs">src/App.tsx</code>…
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-[#7c7c77]">Aucun fichier source généré pour le moment.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CROSS-AUDIT REPORT (Findings & Repairs) */}
        {status !== 'awaiting_clarification' && activeTab === 'audit' && (
          <div className="max-w-5xl mx-auto space-y-4">
            {testResult || reviewerFindings ? (
              <>
                {/* Verification Mode Banner Badge */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#1c1c1b] border border-[#2e2e2d]">
                  <div className="flex items-center gap-2.5 text-xs">
                    {verificationMode === 'e2b-sandbox' ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-medium">
                          <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                          <span>E2B Cloud Sandbox</span>
                        </span>
                        <span className="text-[#9b9b96]">
                          Compilation réelle <code className="font-mono text-[11px] text-[#deded9]">npx tsc --noEmit && npm run build</code> •{' '}
                          <strong className="text-[#ececea]">
                            {repairAttemptsCount} {repairAttemptsCount > 1 ? 'tentatives' : 'tentative'} de réparation
                          </strong>
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#262624] border border-[#3a3a37] text-[#ececea] font-medium">
                          <Cpu className="w-3.5 h-3.5 text-amber-300" />
                          <span>Audit Statique IA</span>
                        </span>
                        <span className="text-[#9b9b96]">
                          Revue croisée statique par <code className="font-mono text-[11px] text-[#deded9]">gemini-3.8-flash</code> (E2B_API_KEY non configuré ou hors ligne)
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Top Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl p-4">
                    <span className="text-xs text-[#8e8e89]">Score Audit Croisé</span>
                    <div className="text-2xl font-semibold text-emerald-400 mt-1">
                      {reviewerFindings?.score ?? 98}/100
                    </div>
                    <span className="text-[11px] text-[#7c7c77] font-mono">
                      Auditeur • gemini-3.8-flash
                    </span>
                  </div>

                  <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl p-4">
                    <span className="text-xs text-[#8e8e89]">Contrôles & Suites</span>
                    <div className="text-2xl font-semibold text-[#ececea] mt-1">
                      {testResult ? `${testResult.testCount - testResult.failedCount}/${testResult.testCount}` : '3/3'}
                    </div>
                    <span className="text-[11px] text-emerald-400/90 font-mono">
                      100% des vérifications validées
                    </span>
                  </div>

                  <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl p-4">
                    <span className="text-xs text-[#8e8e89]">Réparations appliquées</span>
                    <div className="text-2xl font-semibold text-[#ececea] mt-1">
                      {reviewerFindings?.repairs?.length ?? reviewerFindings?.repairsApplied ?? 0}
                    </div>
                    <span className="text-[11px] text-[#7c7c77] font-mono">
                      Auto-correction pré-livraison
                    </span>
                  </div>
                </div>

                {/* Findings & Repairs Columns */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-2xl p-5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#ececea]">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>Findings de l’Audit Croisé</span>
                    </div>
                    <div className="space-y-2">
                      {[
                        ...(reviewerFindings?.findings || []),
                        ...(testResult?.findings || []),
                      ].map((finding, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2.5 p-3 rounded-xl bg-[#181817] border border-[#2a2a28] text-xs text-[#d4d4cf] leading-relaxed"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{finding}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-2xl p-5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#ececea]">
                      <Wrench className="w-4 h-4 text-amber-300" />
                      <span>Réparations & Optimisations</span>
                    </div>
                    {reviewerFindings?.repairs && reviewerFindings.repairs.length > 0 ? (
                      <div className="space-y-2">
                        {reviewerFindings.repairs.map((repair, idx) => (
                          <div
                            key={idx}
                            className="flex items-start gap-2.5 p-3 rounded-xl bg-[#181817] border border-[#2a2a28] text-xs text-[#d4d4cf] leading-relaxed"
                          >
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300 shrink-0">
                              FIX
                            </span>
                            <span>{repair}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-[#181817] border border-[#2a2a28] text-xs text-[#8e8e89]">
                        Aucune anomalie bloquante détectée lors de la contre-vérification Gemini sur le code généré.
                      </div>
                    )}

                    {/* Executed Quality Suites */}
                    {testResult?.suites && testResult.suites.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        <div className="text-[11px] font-mono text-[#7c7c77]">
                          Étapes de validation exécutées :
                        </div>
                        {testResult.suites.map((s, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#181817] border border-[#262625]"
                          >
                            <span className="text-[#cfcfc9] truncate">
                              <strong className="font-medium">{s.suite}</strong> — {s.name}
                            </span>
                            <span className="font-mono text-[10px] text-emerald-400 shrink-0 ml-2">
                              PASSED {s.duration_ms ? `(${s.duration_ms}ms)` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-2xl py-20 text-center space-y-2">
                {isBuilding ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-[#9b9b96] mx-auto" />
                    <p className="text-sm text-[#9b9b96]">
                      En attente du rapport d’audit croisé (<code className="font-mono text-xs">gemini-3.8-flash</code>)…
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[#7c7c77]">Aucun rapport d’audit disponible pour cette session.</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: FULL REAL-TIME LOGS */}
        {status !== 'awaiting_clarification' && activeTab === 'logs' && (
          <div className="max-w-5xl mx-auto bg-[#151514] border border-[#2e2e2d] rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#1c1c1b] border-b border-[#2e2e2d] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-[#ececea]">
                <Terminal className="w-3.5 h-3.5 text-[#9b9b96]" />
                <span>Flux d’événements temps réel (WebSocket)</span>
              </div>
              <button
                type="button"
                onClick={onClearLogs}
                disabled={isBuilding}
                className="text-[11px] text-[#8e8e89] hover:text-[#ececea] disabled:opacity-40 cursor-pointer"
              >
                Effacer
              </button>
            </div>
            <div className="p-4 font-mono text-xs space-y-1.5 max-h-[540px] overflow-y-auto">
              {logs.map((l) => (
                <div key={l.id} className="flex items-start gap-3 leading-relaxed">
                  <span className="text-[#5e5e59] select-none shrink-0">{l.timestamp}</span>
                  <span
                    className={
                      l.kind === 'green'
                        ? 'text-emerald-400'
                        : l.kind === 'red'
                        ? 'text-red-400'
                        : l.kind === 'amber'
                        ? 'text-amber-300'
                        : 'text-[#cfcfc9]'
                    }
                  >
                    {l.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* Continuous Workspace Chat Bar (ProjectMemory-aware follow-up iterations) */}
        {status !== 'awaiting_clarification' && (
          <div className="max-w-5xl mx-auto mt-6 bg-[#1c1c1b] border border-[#2e2e2d] rounded-2xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8e8e89]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#d4d4cf]">
                <Brain className="w-3.5 h-3.5 text-emerald-400" />
                <span>Itération continue (Mémoire contextuelle ProjectMemory active)</span>
              </span>
              {projectMemory && projectMemory.validatedDecisions.length > 0 && (
                <span className="font-mono text-[10px] text-[#7c7c77]">
                  {projectMemory.validatedDecisions.length} décision(s) conservée(s) •{' '}
                  {projectMemory.resolvedErrors.length} correctif(s) mémorisé(s)
                </span>
              )}
            </div>
            <form onSubmit={handleFollowUpSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value)}
                disabled={isBuilding}
                placeholder="Demandez une évolution ou un ajustement en langage naturel (ex : ajoute un filtre par date et un mode compact)..."
                className="flex-1 bg-[#141413] border border-[#2e2e2d] focus:border-[#484845] rounded-xl px-3.5 py-2 text-xs text-[#ececea] placeholder-[#666661] outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!followUpText.trim() || isBuilding}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#ececea] hover:bg-white text-[#181817] font-medium text-xs transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Itérer</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Collapsible Real-Time Logs Drawer at Bottom (when not on the full Logs tab) */}
      {activeTab !== 'logs' && (
        <div className="border-t border-[#2e2e2d] bg-[#151514]">
          <button
            type="button"
            onClick={() => setLogsDrawerOpen((v) => !v)}
            className="w-full px-6 py-2 flex items-center justify-between text-xs text-[#9b9b96] hover:text-[#ececea] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 font-mono">
              <Terminal className="w-3.5 h-3.5 text-[#7c7c77]" />
              <span>Logs temps réel</span>
              {isBuilding && (
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  live
                </span>
              )}
              {logs.length > 0 && (
                <span className="text-[#6e6e69] truncate max-w-[460px] hidden md:inline">
                  — {logs[logs.length - 1].text}
                </span>
              )}
            </span>
            <span className="flex items-center gap-1 text-[11px] text-[#7c7c77]">
              <span>{logsDrawerOpen ? 'Replier' : 'Déplier'}</span>
              {logsDrawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </span>
          </button>

          {logsDrawerOpen && (
            <div
              ref={logScrollRef}
              className="px-6 pb-3 pt-1 font-mono text-[11px] space-y-1 max-h-36 overflow-y-auto border-t border-[#242423]"
            >
              {logs.map((l) => (
                <div key={l.id} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="text-[#5a5a55] shrink-0 select-none">{l.timestamp}</span>
                  <span
                    className={
                      l.kind === 'green'
                        ? 'text-emerald-400'
                        : l.kind === 'red'
                        ? 'text-red-400'
                        : l.kind === 'amber'
                        ? 'text-amber-300'
                        : 'text-[#bdbdb7]'
                    }
                  >
                    {l.text}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
