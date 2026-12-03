import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Loader2,
  AlertCircle,
  Copy,
  Check,
  Terminal,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  Square,
  Sparkles,
  Cloud,
  Cpu,
  Wand2,
  ArrowUp,
  FileCode2,
  Eye,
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
  ThreadTimelineItem,
  ThreadCommandStep,
  WorkspaceChatMode,
} from '../types';
import { ClarificationChecklistPanel } from './ClarificationChecklistPanel';
import { RightArtifactsPanel, RightPanelTab } from './RightArtifactsPanel';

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
  timeline: ThreadTimelineItem[];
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
  onSendChatMessage: (message: string, mode?: WorkspaceChatMode) => void;
  onCancelBuild: () => void;
  onResumeBuild: () => void;
  onClearLogs: () => void;
}

/**
 * Lightweight inline formatted prose renderer (`**bold**`, `` `code` ``, bullet lists)
 */
function renderInlineTokens(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#f8f8f7]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="font-mono text-[11.5px] px-1.5 py-0.5 rounded bg-[#232322] border border-[#323230] text-emerald-300/95"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderProseText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={i} className="h-2" />;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      return (
        <div key={i} className="flex items-start gap-2.5 py-0.5 text-sm text-[#dcdcd7]">
          <span className="text-emerald-400 mt-1 text-xs">•</span>
          <span className="leading-relaxed">
            {renderInlineTokens(trimmed.replace(/^[-*]\s+/, ''))}
          </span>
        </div>
      );
    }
    return (
      <p key={i} className="text-sm text-[#e4e4df] leading-relaxed">
        {renderInlineTokens(line)}
      </p>
    );
  });
}

/**
 * Arena-style Collapsible Command Execution Block (`> >_ Running commands N`)
 * Auto-expanded while running, cleanly auto-collapsed once finished.
 */
const CollapsibleCommandBlock: React.FC<{
  group: Extract<ThreadTimelineItem, { kind: 'command_group' }>;
}> = ({ group }) => {
  const isRunning = group.status === 'running';
  const [expanded, setExpanded] = useState<boolean>(isRunning);
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);
  const prevStatusRef = useRef(group.status);

  useEffect(() => {
    if (prevStatusRef.current === 'running' && group.status !== 'running') {
      // Auto-collapse cleanly once all commands finish
      setExpanded(false);
    } else if (group.status === 'running') {
      setExpanded(true);
    }
    prevStatusRef.current = group.status;
  }, [group.status]);

  const handleCopyCommand = (step: ThreadCommandStep) => {
    navigator.clipboard.writeText(step.command);
    setCopiedStepId(step.id);
    setTimeout(() => setCopiedStepId(null), 1500);
  };

  return (
    <div className="my-2 rounded-xl bg-[#191918] border border-[#2b2b29] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#212120] transition-colors cursor-pointer select-none"
      >
        <div className="flex items-center gap-2 min-w-0 text-xs font-mono">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#8e8e89] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#8e8e89] shrink-0" />
          )}
          <Terminal className="w-3.5 h-3.5 text-[#9b9b96] shrink-0" />
          <span className="text-[#d8d8d3]">
            {isRunning
              ? `Running commands ${group.commands.length}`
              : `Ran ${group.commands.length} command${group.commands.length > 1 ? 's' : ''}`}
          </span>
          {isRunning ? (
            <Loader2 className="w-3 h-3 animate-spin text-amber-300 shrink-0" />
          ) : group.status === 'failed' ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400/90 shrink-0" />
          )}
        </div>

        <span className="text-[11px] font-mono text-[#7c7c77] shrink-0">
          {expanded ? 'Masquer' : 'Inspecter'}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-[#262624] divide-y divide-[#242422] bg-[#141413]">
          {group.commands.map((step) => (
            <div key={step.id} className="p-3 space-y-2 font-mono text-[11px]">
              {/* COMMAND row with copy button */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#222220] border border-[#323230] text-[#9b9b96] shrink-0">
                    COMMAND
                  </span>
                  <code className="text-[#f0f0ec] truncate">{step.command}</code>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {step.status === 'running' ? (
                    <Loader2 className="w-3 h-3 animate-spin text-amber-300" />
                  ) : step.status === 'failed' ? (
                    <span className="text-[10px] text-red-400">exit 1</span>
                  ) : (
                    <span className="text-[10px] text-emerald-400">exit 0</span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyCommand(step)}
                    className="p-1 rounded hover:bg-[#252523] text-[#8e8e89] hover:text-[#ececea] cursor-pointer"
                    title="Copier la commande"
                  >
                    {copiedStepId === step.id ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>

              {/* STDOUT / Trace */}
              {step.stdout && (
                <div className="space-y-1">
                  <div className="text-[9px] uppercase tracking-wider text-[#6e6e69]">
                    STDOUT
                  </div>
                  <pre className="p-2.5 rounded-lg bg-[#10100f] border border-[#242422] text-[#bfbfb9] whitespace-pre-wrap break-words max-h-44 overflow-y-auto leading-relaxed">
                    {step.stdout}
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ActiveWorkspaceView: React.FC<ActiveWorkspaceViewProps> = ({
  projectName,
  projectDescription,
  projectType,
  status,
  isBuilding,
  canResume,
  files,
  previewHtml,
  logs,
  timeline,
  testResult,
  reviewerFindings,
  clarificationPlan,
  projectMemory,
  skills,
  selectedManualSkillIds,
  onToggleManualSkill,
  onConfirmClarification,
  onSendChatMessage,
  onCancelBuild,
  onResumeBuild,
  onClearLogs,
}) => {
  const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(true);
  const [rightTab, setRightTab] = useState<RightPanelTab>('files');
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatMode, setChatMode] = useState<WorkspaceChatMode>('auto');

  const threadEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll central conversation thread as new messages/commands stream in
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [timeline, status, clarificationPlan]);

  // Reset selected file if deleted/switched session
  useEffect(() => {
    if (selectedFilePath && !files.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(null);
    }
  }, [files, selectedFilePath]);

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

  const e2bDetectedInLogs =
    logs.some(
      (l) =>
        l.text.includes('[E2B Sandbox]') || l.text.includes('E2B Cloud Sandbox')
    ) && !logs.some((l) => l.text.includes('indisponible'));

  const verificationMode =
    reviewerFindings?.verificationMode ||
    testResult?.verificationMode ||
    (e2bDetectedInLogs
      ? 'e2b-sandbox'
      : testResult || reviewerFindings
      ? 'static-ai'
      : null);

  const repairAttemptsCount =
    reviewerFindings?.repairAttempts ??
    testResult?.repairAttempts ??
    reviewerFindings?.repairs?.length ??
    reviewerFindings?.repairsApplied ??
    0;

  const handleOpenFileInRightPanel = (path: string) => {
    setRightPanelOpen(true);
    setRightTab('files');
    setSelectedFilePath(path);
  };

  const handleSubmitChat = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || isBuilding) return;
    onSendChatMessage(trimmed, chatMode);
    setChatInput('');
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmitChat();
    }
  };

  // Ensure initial user message is always visible at the top of the thread
  const effectiveTimeline: ThreadTimelineItem[] =
    timeline.length > 0
      ? timeline
      : projectDescription
      ? [
          {
            id: 'initial-prompt-fallback',
            kind: 'user',
            text: projectDescription,
            timestamp: new Date().toISOString(),
          },
        ]
      : [];

  return (
    <div className="flex-1 flex min-w-0 min-h-[calc(100vh-3.25rem)] bg-[#181817]">
      {/* =====================================================================
          CENTER COLUMN: CHRONOLOGICAL CONVERSATIONAL THREAD + PERMANENT CHAT BAR
         ===================================================================== */}
      <div className="flex-1 flex flex-col min-w-0 h-[calc(100vh-3.25rem)]">
        {/* Compact Session Sub-Header */}
        <div className="px-5 py-2.5 border-b border-[#2e2e2d]/80 bg-[#181817] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-[10px] uppercase font-mono tracking-wider px-1.5 py-0.5 rounded bg-[#222221] border border-[#2e2e2d] text-[#b5b5b0]">
              {projectType === 'app'
                ? 'API / Agent'
                : projectType === 'saas'
                ? 'SaaS'
                : 'Web App'}
            </span>
            <h1 className="text-sm font-semibold text-[#f8f8f7] truncate max-w-[320px]">
              {projectName}
            </h1>

            {mobilizedSkills.length > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1f1f1e] border border-[#2e2e2d] text-[10px] font-mono text-[#cfcfc9]">
                <Wand2 className="w-3 h-3 text-emerald-400" />
                <span>
                  {mobilizedSkills.length} Skill
                  {mobilizedSkills.length > 1 ? 's' : ''}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {canResume && !isBuilding && (
              <button
                type="button"
                onClick={onResumeBuild}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#252523] hover:bg-[#2f2f2d] border border-[#383835] text-xs text-[#ececea] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Relancer</span>
              </button>
            )}

            {files.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRightPanelOpen(true);
                  setRightTab('preview');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1e1e1d] hover:bg-[#272725] border border-[#2e2e2d] text-xs text-[#d8d8d3] transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                <span>Aperçu</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Chronological Conversation Thread */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {effectiveTimeline.map((item) => {
              if (item.kind === 'user') {
                return (
                  <div key={item.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#262625] border border-[#343433] px-4 py-3 text-sm text-[#f8f8f7] leading-relaxed shadow-xs">
                      {item.text}
                    </div>
                  </div>
                );
              }

              if (item.kind === 'command_group') {
                return <CollapsibleCommandBlock key={item.id} group={item} />;
              }

              // agent_narration
              return (
                <div key={item.id} className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-[#9b9b96]">
                    <span className="w-5 h-5 rounded-md bg-[#232322] border border-[#323230] grid place-items-center text-[10px] font-semibold text-emerald-400">
                      A
                    </span>
                    <span className="font-medium text-[#d8d8d3]">AstraForge Agent</span>
                    {item.verificationBadge === 'e2b-sandbox' && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono text-emerald-300">
                        <Cloud className="w-2.5 h-2.5" />
                        E2B OK
                      </span>
                    )}
                  </div>

                  <div className="pl-7 space-y-2">
                    <div className="space-y-1">{renderProseText(item.text)}</div>

                    {/* Clickable quick-chips to open created/modified files in Right Panel */}
                    {item.filesTouched && item.filesTouched.length > 0 && (
                      <div className="pt-1.5 flex flex-wrap gap-1.5">
                        {item.filesTouched.map((fp) => (
                          <button
                            key={fp}
                            type="button"
                            onClick={() => handleOpenFileInRightPanel(fp)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1e1e1d] hover:bg-[#282826] border border-[#2e2e2d] text-xs font-mono text-[#deded9] transition-colors cursor-pointer"
                          >
                            <FileCode2 className="w-3 h-3 text-emerald-400" />
                            <span>{fp}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Interactive Clarification Checklist inside the Thread when awaiting_clarification */}
            {status === 'awaiting_clarification' && clarificationPlan && (
              <div className="pt-1">
                <div className="flex items-center gap-2 text-xs text-[#9b9b96] mb-2.5">
                  <span className="w-5 h-5 rounded-md bg-[#232322] border border-[#323230] grid place-items-center text-[10px] font-semibold text-emerald-400">
                    A
                  </span>
                  <span className="font-medium text-[#d8d8d3]">AstraForge Agent</span>
                  <span className="text-[#7c7c77]">
                    — J’ai préparé ce plan de cadrage avant de générer le code :
                  </span>
                </div>
                <ClarificationChecklistPanel
                  plan={clarificationPlan}
                  skills={skills}
                  selectedManualSkillIds={selectedManualSkillIds}
                  onToggleManualSkill={onToggleManualSkill}
                  onConfirmAndLaunch={onConfirmClarification}
                  isSubmitting={isBuilding}
                />
              </div>
            )}

            {/* Live subtle activity pulse while agent is working */}
            {isBuilding && (
              <div className="flex items-center gap-2.5 pl-7 text-xs text-[#9b9b96]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>
                  L’agent travaille sur le workspace…
                  {logs.length > 0 ? ` (${logs[logs.length - 1].text.slice(0, 78)})` : ''}
                </span>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>
        </div>

        {/* Permanent Bottom Chat Bar */}
        <div className="px-4 sm:px-8 pb-4 pt-2 bg-[#181817] border-t border-[#2e2e2d]/60">
          <form
            onSubmit={handleSubmitChat}
            className="max-w-3xl mx-auto rounded-2xl bg-[#1e1e1d] border border-[#2e2e2d] focus-within:border-[#454542] transition-colors overflow-hidden shadow-[0_8px_28px_rgba(0,0,0,0.35)]"
          >
            <textarea
              rows={2}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              disabled={isBuilding}
              placeholder="Poser une question, demander un ajustement ou lancer une évolution..."
              className="w-full resize-none bg-transparent px-4 pt-3 pb-1.5 text-sm text-[#f8f8f7] placeholder-[#6e6e69] outline-none disabled:opacity-50 leading-relaxed"
            />

            <div className="px-3 pb-2.5 pt-1 flex flex-wrap items-center justify-between gap-2">
              {/* Mode selector pills: Auto / Discussion / Évolution Code */}
              <div className="flex items-center gap-1 text-[11px]">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'ask', label: 'Question / Conseil' },
                    { id: 'build', label: 'Modifier le code' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setChatMode(m.id)}
                    className={`px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                      chatMode === m.id
                        ? 'bg-[#2a2a28] border-[#3d3d3a] text-[#f8f8f7]'
                        : 'bg-transparent border-transparent text-[#8e8e89] hover:text-[#cfcfc9]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-[10px] font-mono text-[#6e6e69]">
                  Entrée ↵ • Shift+Entrée saut de ligne
                </span>

                {isBuilding ? (
                  <button
                    type="button"
                    onClick={onCancelBuild}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-medium text-red-300 transition-colors cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stopper</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#f8f8f7] hover:bg-white text-[#181817] text-xs font-medium transition-all disabled:opacity-35 cursor-pointer"
                  >
                    <span>Envoyer</span>
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* =====================================================================
          RIGHT COLUMN: CREATED FILES, CODE INSPECTOR, PREVIEW & E2B AUDIT
         ===================================================================== */}
      <RightArtifactsPanel
        isOpen={rightPanelOpen}
        onToggle={() => setRightPanelOpen((v) => !v)}
        files={files}
        selectedFilePath={selectedFilePath}
        onSelectFile={setSelectedFilePath}
        activeTab={rightTab}
        onTabChange={setRightTab}
        previewHtml={previewHtml}
        logs={logs}
        testResult={testResult}
        reviewerFindings={reviewerFindings}
        verificationMode={verificationMode}
        repairAttemptsCount={repairAttemptsCount}
        isBuilding={isBuilding}
        onClearLogs={onClearLogs}
      />
    </div>
  );
};
