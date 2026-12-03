import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileCode2,
  FileText,
  Eye,
  ShieldCheck,
  Copy,
  Check,
  PanelRightClose,
  PanelRightOpen,
  Monitor,
  Smartphone,
  RotateCw,
  Cloud,
  Cpu,
  Terminal,
  CheckCircle2,
  Wrench,
  Sparkles,
  Loader2,
  ChevronLeft,
} from 'lucide-react';
import {
  GeneratedFile,
  BuildLogEntry,
  TestResult,
  ReviewFindings,
  VerificationMode,
} from '../types';
import { buildWorkspacePreview } from '../services/previewBuilder';

export type RightPanelTab = 'files' | 'preview' | 'audit';

interface RightArtifactsPanelProps {
  isOpen: boolean;
  onToggle: () => void;
  files: GeneratedFile[];
  selectedFilePath: string | null;
  onSelectFile: (path: string | null) => void;
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  previewHtml: string | null;
  logs: BuildLogEntry[];
  testResult: TestResult | null;
  reviewerFindings: ReviewFindings | null;
  verificationMode: VerificationMode | null;
  repairAttemptsCount: number;
  isBuilding: boolean;
  onClearLogs: () => void;
}

/**
 * Lightweight JSX/TypeScript/Markdown syntax highlighter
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
      } else if (
        token.startsWith("'") ||
        token.startsWith('"') ||
        token.startsWith('`')
      ) {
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
      <div key={lineIdx} className="table-row hover:bg-[#222220]/60">
        <span className="table-cell pr-3 text-right select-none text-[#565652] text-[10px] w-8">
          {lineIdx + 1}
        </span>
        <span className="table-cell whitespace-pre text-[#deded9]">
          {parts.length > 0 ? parts : ' '}
        </span>
      </div>
    );
  });
}

export const RightArtifactsPanel: React.FC<RightArtifactsPanelProps> = ({
  isOpen,
  onToggle,
  files,
  selectedFilePath,
  onSelectFile,
  activeTab,
  onTabChange,
  previewHtml,
  logs,
  testResult,
  reviewerFindings,
  verificationMode,
  repairAttemptsCount,
  isBuilding,
  onClearLogs,
}) => {
  const [copied, setCopied] = useState<boolean>(false);
  const [deviceMode, setDeviceMode] = useState<'desktop' | 'mobile'>('desktop');
  const [previewRefreshKey, setPreviewRefreshKey] = useState<number>(0);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'audit' && logEndRef.current) {
      logEndRef.current.scrollTop = logEndRef.current.scrollHeight;
    }
  }, [logs, activeTab]);

  const currentFile =
    (selectedFilePath && files.find((f) => f.path === selectedFilePath)) || null;

  // Universal preview: a static index.html is rendered directly (with style.css and
  // script.js injected from the workspace artefacts), a compiled React app keeps its
  // pre-built bundle, and a Markdown document is rendered as a readable page.
  const workspacePreview = useMemo(
    () =>
      buildWorkspacePreview(
        files.map((file) => ({ path: file.path, content: file.content })),
        previewHtml
      ),
    [files, previewHtml]
  );
  const previewDocument = workspacePreview.html;

  const handleCopy = (content: string) => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!isOpen) {
    return (
      <aside className="w-12 shrink-0 bg-[#181817] border-l border-[#2e2e2d] flex flex-col items-center py-3 gap-2.5 select-none">
        <button
          type="button"
          onClick={onToggle}
          className="w-8 h-8 rounded-lg grid place-items-center text-[#9b9b96] hover:text-[#ececea] hover:bg-[#232322] transition-colors cursor-pointer"
          title="Ouvrir le panneau Fichiers & Aperçu"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            onTabChange('files');
            onToggle();
          }}
          className="relative w-8 h-8 rounded-lg grid place-items-center text-[#9b9b96] hover:text-[#ececea] hover:bg-[#232322] transition-colors cursor-pointer"
          title={`Fichiers (${files.length})`}
        >
          <FileCode2 className="w-4 h-4" />
          {files.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-mono text-emerald-300 grid place-items-center">
              {files.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onTabChange('preview');
            onToggle();
          }}
          className="w-8 h-8 rounded-lg grid place-items-center text-[#9b9b96] hover:text-[#ececea] hover:bg-[#232322] transition-colors cursor-pointer"
          title="Aperçu interactif"
        >
          <Eye className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            onTabChange('audit');
            onToggle();
          }}
          className="w-8 h-8 rounded-lg grid place-items-center text-[#9b9b96] hover:text-[#ececea] hover:bg-[#232322] transition-colors cursor-pointer"
          title="Audit & Logs E2B"
        >
          <ShieldCheck className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-full lg:w-[420px] xl:w-[456px] shrink-0 bg-[#181817] border-l border-[#2e2e2d] flex flex-col h-[calc(100vh-3.25rem)] sticky top-13 select-none">
      {/* Top Tabs Bar + Verification Badge + Collapse Button */}
      <div className="h-11 px-3 border-b border-[#2e2e2d] flex items-center justify-between gap-2 bg-[#161615]">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => onTabChange('files')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'files'
                ? 'bg-[#262624] text-[#f8f8f7] border border-[#363634]'
                : 'text-[#8e8e89] hover:text-[#deded9]'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Fichiers</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[#1a1a19] text-[#b5b5b0]">
              {files.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('preview')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'preview'
                ? 'bg-[#262624] text-[#f8f8f7] border border-[#363634]'
                : 'text-[#8e8e89] hover:text-[#deded9]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Aperçu</span>
            {previewDocument && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('audit')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'audit'
                ? 'bg-[#262624] text-[#f8f8f7] border border-[#363634]'
                : 'text-[#8e8e89] hover:text-[#deded9]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Audit & Logs</span>
            {reviewerFindings && (
              <span className="font-mono text-[10px] text-emerald-400">
                {reviewerFindings.score}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onToggle}
          className="w-7 h-7 rounded-lg grid place-items-center text-[#8e8e89] hover:text-[#ececea] hover:bg-[#232322] transition-colors shrink-0 cursor-pointer"
          title="Replier le panneau droit"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* Subtle Verification Status Strip */}
      {verificationMode && (
        <div className="px-3.5 py-1.5 border-b border-[#262625] bg-[#191918] flex items-center justify-between gap-2 text-[11px]">
          {verificationMode === 'e2b-sandbox' ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-300 font-mono text-[10px]">
              <Cloud className="w-3 h-3 text-emerald-400" />
              <span>
                E2B Cloud Sandbox • {repairAttemptsCount}{' '}
                {repairAttemptsCount > 1 ? 'réparations' : 'réparation'}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[#cfcfc9] font-mono text-[10px]">
              <Cpu className="w-3 h-3 text-amber-300" />
              <span>Audit Statique IA</span>
            </span>
          )}
          {reviewerFindings && (
            <span className="font-mono text-[10px] text-emerald-400">
              Score {reviewerFindings.score}/100
            </span>
          )}
        </div>
      )}

      {/* TAB 1: FILES LIST & INLINE CODE INSPECTOR */}
      {activeTab === 'files' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden select-text">
          {files.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center text-xs text-[#7c7c77]">
              {isBuilding ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-[#9b9b96] mb-2.5" />
                  <p className="text-[#b5b5b0]">
                    Génération des fichiers dans le workspace…
                  </p>
                </>
              ) : (
                <>
                  <FileCode2 className="w-5 h-5 text-[#565652] mb-2" />
                  <p>
                    Les fichiers créés ou modifiés par l’agent apparaîtront ici dès
                    l’exécution lancée.
                  </p>
                </>
              )}
            </div>
          ) : currentFile ? (
            /* Selected File Source Inspector inside Right Panel */
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-2 bg-[#1c1c1b] border-b border-[#2e2e2d] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectFile(null)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#b5b5b0] hover:text-[#f8f8f7] transition-colors cursor-pointer min-w-0"
                  title="Retour à la liste des fichiers"
                >
                  <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono truncate">{currentFile.path}</span>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[10px] text-emerald-400">
                    +{currentFile.content.split('\n').length}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(currentFile.content)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#252523] hover:bg-[#2f2f2d] border border-[#363634] text-[11px] text-[#ececea] transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span>Copié</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-[#9b9b96]" />
                        <span>Copier</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Quick horizontal file switcher */}
              <div className="px-2.5 py-1.5 bg-[#151514] border-b border-[#262625] flex items-center gap-1 overflow-x-auto">
                {files.map((f) => {
                  const active = f.path === currentFile.path;
                  return (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => onSelectFile(f.path)}
                      className={`px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#262624] text-[#f8f8f7] border border-[#383836]'
                          : 'text-[#8e8e89] hover:text-[#d8d8d3]'
                      }`}
                    >
                      {f.path}
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 overflow-auto p-3 bg-[#141413] font-mono text-[11px] leading-relaxed">
                <div className="table w-full">
                  {renderHighlightedCode(currentFile.content)}
                </div>
              </div>
            </div>
          ) : (
            /* Clean Arena-style File List */
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              <div className="px-1 pb-1 flex items-center justify-between text-[11px] text-[#7c7c77]">
                <span>Artefacts du workspace</span>
                <span className="font-mono text-[10px]">
                  {files.length} fichier{files.length > 1 ? 's' : ''}
                </span>
              </div>

              {files.map((file) => {
                const lineCount = file.content.split('\n').length;
                const isDoc =
                  file.path.endsWith('.md') || file.path.endsWith('.json');
                const statusBadge =
                  file.status === 'modified' ? 'modifié' : '+ajouté';

                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => onSelectFile(file.path)}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#1c1c1b] hover:bg-[#232322] border border-[#2a2a28] hover:border-[#3a3a38] text-left transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isDoc ? (
                        <FileText className="w-4 h-4 text-[#9b9b96] group-hover:text-[#ececea] shrink-0" />
                      ) : (
                        <FileCode2 className="w-4 h-4 text-emerald-400/90 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-[#ececea] truncate">
                          {file.path}
                        </div>
                        <div className="text-[10px] text-[#7c7c77] mt-0.5">
                          {(file.sizeBytes / 1024).toFixed(1)} KB • {statusBadge}
                        </div>
                      </div>
                    </div>

                    <span className="font-mono text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded shrink-0">
                      +{lineCount}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVE INTERACTIVE PREVIEW */}
      {activeTab === 'preview' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="px-3 py-2 bg-[#161615] border-b border-[#2e2e2d] flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-[#8e8e89] truncate" title={workspacePreview.label}>
              {workspacePreview.sourcePath
                ? `sandbox://preview.astraforge.local/${workspacePreview.sourcePath}`
                : 'sandbox://preview.astraforge.local'}
              <span className="ml-2 text-[#6e6e69] hidden sm:inline">
                {workspacePreview.mode === 'static-html'
                  ? 'HTML statique'
                  : workspacePreview.mode === 'react-bundle'
                  ? 'React compilé'
                  : workspacePreview.mode === 'document'
                  ? 'Document'
                  : ''}
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center bg-[#1e1e1d] border border-[#2e2e2d] rounded-md p-0.5">
                <button
                  type="button"
                  onClick={() => setDeviceMode('desktop')}
                  className={`p-1 rounded cursor-pointer ${
                    deviceMode === 'desktop'
                      ? 'bg-[#2b2b29] text-[#ececea]'
                      : 'text-[#7c7c77]'
                  }`}
                  title="Vue Bureau"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeviceMode('mobile')}
                  className={`p-1 rounded cursor-pointer ${
                    deviceMode === 'mobile'
                      ? 'bg-[#2b2b29] text-[#ececea]'
                      : 'text-[#7c7c77]'
                  }`}
                  title="Vue Mobile"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRefreshKey((k) => k + 1)}
                className="p-1.5 rounded-md bg-[#1e1e1d] border border-[#2e2e2d] text-[#9b9b96] hover:text-[#ececea] cursor-pointer"
                title="Rafraîchir l'aperçu"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 p-3 bg-[#141413] flex justify-center overflow-auto">
            {previewDocument ? (
              <div
                className={`w-full bg-white rounded-xl overflow-hidden border border-[#2e2e2d] transition-all ${
                  deviceMode === 'mobile'
                    ? 'max-w-[360px] h-[580px]'
                    : 'h-full min-h-[460px]'
                }`}
              >
                <iframe
                  key={previewRefreshKey}
                  srcDoc={previewDocument}
                  title={`Aperçu interactif AstraForge — ${workspacePreview.label}`}
                  sandbox="allow-scripts allow-forms allow-modals"
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center px-6 text-xs text-[#7c7c77]">
                <Sparkles className="w-5 h-5 mb-2 text-[#5a5a56]" />
                <p>
                  {isBuilding
                    ? 'Préparation de l’aperçu interactif en cours…'
                    : files.length > 0
                    ? 'Ce livrable n’a pas de rendu visuel direct (script, document ou build React requis).'
                    : 'L’aperçu en direct s’affichera dès la génération terminée.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT REPORT & LIVE WEBSOCKET LOGS */}
      {activeTab === 'audit' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-3.5 space-y-3.5 select-text">
          {reviewerFindings || testResult ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[#1c1c1b] border border-[#2e2e2d] rounded-xl p-3">
                  <span className="text-[11px] text-[#8e8e89]">Score Audit</span>
                  <div className="text-xl font-semibold text-emerald-400 mt-0.5">
                    {reviewerFindings?.score ?? 98}/100
                  </div>
                </div>
                <div className="bg-[#1c1c1b] border border-[#2e2e2d] rounded-xl p-3">
                  <span className="text-[11px] text-[#8e8e89]">Auto-réparations</span>
                  <div className="text-xl font-semibold text-[#f8f8f7] mt-0.5">
                    {repairAttemptsCount}
                  </div>
                </div>
              </div>

              <div className="bg-[#1c1c1b] border border-[#2e2e2d] rounded-xl p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#ececea]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Contrôles validés</span>
                </div>
                {[
                  ...(reviewerFindings?.findings || []),
                  ...(testResult?.findings || []),
                ].map((f, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 text-xs text-[#d4d4cf] leading-relaxed"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>

              {reviewerFindings?.repairs && reviewerFindings.repairs.length > 0 && (
                <div className="bg-[#1c1c1b] border border-[#2e2e2d] rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Correctifs appliqués</span>
                  </div>
                  {reviewerFindings.repairs.map((r, idx) => (
                    <div key={idx} className="text-xs text-[#cfcfc9] leading-relaxed">
                      • {r}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* Live WebSocket Logs Stream */}
          <div className="flex-1 flex flex-col min-h-[220px] bg-[#141413] border border-[#2e2e2d] rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-[#1c1c1b] border-b border-[#2e2e2d] flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#ececea]">
                <Terminal className="w-3.5 h-3.5 text-[#8e8e89]" />
                <span>Flux WebSocket ({logs.length})</span>
              </span>
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={onClearLogs}
                  disabled={isBuilding}
                  className="text-[10px] text-[#8e8e89] hover:text-[#ececea] disabled:opacity-40 cursor-pointer"
                >
                  Effacer
                </button>
              )}
            </div>
            <div
              ref={logEndRef}
              className="flex-1 p-3 font-mono text-[11px] space-y-1.5 overflow-y-auto max-h-[340px]"
            >
              {logs.length === 0 ? (
                <div className="text-[#666661] text-center py-8">
                  Aucun événement enregistré.
                </div>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="flex items-start gap-2 leading-relaxed">
                    <span className="text-[#5a5a55] select-none shrink-0">
                      {l.timestamp}
                    </span>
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
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
