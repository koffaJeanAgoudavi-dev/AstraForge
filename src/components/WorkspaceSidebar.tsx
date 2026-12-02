import React from 'react';
import {
  Plus,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Clock,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Sparkles,
  Wand2,
  SlidersHorizontal,
  Edit3,
} from 'lucide-react';
import { ProjectSpec, Skill } from '../types';

interface WorkspaceSidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  projects: ProjectSpec[];
  activeProjectId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNewBuild: () => void;
  onSelectProject: (project: ProjectSpec) => void;
  skills: Skill[];
  onCreateSkill: () => void;
  onEditSkill: (skill: Skill) => void;
  onToggleSkillEnabled: (skill: Skill) => void;
}

function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (diffSec < 60) return "À l'instant";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Il y a ${diffMin} min`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `Il y a ${diffHour} h`;
    return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  } catch {
    return 'Récent';
  }
}

function StatusBadge({ status }: { status: ProjectSpec['status'] }) {
  if (status === 'awaiting_clarification') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-300/90 bg-sky-500/10 border border-sky-500/25 px-1.5 py-0.5 rounded">
        <SlidersHorizontal className="w-2.5 h-2.5" />
        Cadrage
      </span>
    );
  }
  if (
    status === 'building' ||
    status === 'planning' ||
    status === 'testing' ||
    status === 'reviewing'
  ) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-300/90 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded">
        <Loader2 className="w-2.5 h-2.5 animate-spin" />
        Run
      </span>
    );
  }
  if (status === 'ready' || status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400/90 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
        <CheckCircle2 className="w-2.5 h-2.5" />
        Ready
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-red-400/90 bg-red-500/10 border border-red-500/20 px-1.5 py-0.5 rounded">
        <AlertCircle className="w-2.5 h-2.5" />
        Failed
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#9b9b96] bg-[#262624] border border-[#343432] px-1.5 py-0.5 rounded">
        Stoppé
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#8e8e89] bg-[#242422] border border-[#2e2e2d] px-1.5 py-0.5 rounded">
      Draft
    </span>
  );
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  isOpen,
  onToggle,
  projects,
  activeProjectId,
  searchQuery,
  onSearchChange,
  onNewBuild,
  onSelectProject,
  skills,
  onCreateSkill,
  onEditSkill,
  onToggleSkillEnabled,
}) => {
  const filtered = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...projects].sort((a, b) => {
      const ta = new Date(a.updatedAt || a.createdAt).getTime();
      const tb = new Date(b.updatedAt || b.createdAt).getTime();
      return tb - ta;
    });
    if (!q) return sorted;
    return sorted.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.type.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  if (!isOpen) {
    return (
      <aside className="w-13 shrink-0 bg-[#181817] border-r border-[#2e2e2d] flex flex-col items-center py-3 gap-3 select-none">
        <button
          type="button"
          onClick={onToggle}
          className="w-8 h-8 rounded-lg grid place-items-center text-[#9b9b96] hover:text-[#ececea] hover:bg-[#232322] transition-colors"
          title="Ouvrir la barre latérale"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onNewBuild}
          className="w-8 h-8 rounded-lg grid place-items-center bg-[#252524] border border-[#343432] text-[#ececea] hover:bg-[#2f2f2d] transition-colors"
          title="+ Nouveau Build"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onCreateSkill}
          className="w-8 h-8 rounded-lg grid place-items-center bg-[#20201f] border border-[#2e2e2d] text-emerald-400 hover:bg-[#282826] transition-colors"
          title="+ Créer un Skill"
        >
          <Wand2 className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-[280px] shrink-0 bg-[#161615] border-r border-[#2e2e2d] flex flex-col h-screen sticky top-0 select-none">
      {/* Brand + Collapse */}
      <div className="h-13 px-3.5 flex items-center justify-between border-b border-[#2e2e2d]/70">
        <button
          type="button"
          onClick={onNewBuild}
          className="flex items-center gap-2.5 text-left group"
        >
          <div className="w-6 h-6 rounded-md bg-[#ececea] text-[#181817] grid place-items-center font-semibold text-xs tracking-tight">
            A
          </div>
          <span className="text-sm font-semibold text-[#ececea] tracking-tight">
            AstraForge
          </span>
          <span className="text-[10px] font-mono text-emerald-400/90 border border-emerald-500/25 bg-emerald-500/10 rounded px-1.5 py-0.2">
            Agent
          </span>
        </button>

        <button
          type="button"
          onClick={onToggle}
          className="w-7 h-7 rounded-md grid place-items-center text-[#8e8e89] hover:text-[#ececea] hover:bg-[#232322] transition-colors"
          title="Réduire la barre latérale"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* + Nouveau Build & Quick Search */}
      <div className="p-3 space-y-2">
        <button
          type="button"
          onClick={onNewBuild}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#232322] hover:bg-[#2b2b29] border border-[#323230] text-xs font-medium text-[#ececea] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Plus className="w-3.5 h-3.5 text-[#b5b5b0]" />
            <span>+ Nouveau Build</span>
          </span>
          <kbd className="text-[10px] font-mono text-[#7c7c77] bg-[#1a1a19] border border-[#2e2e2d] px-1.5 py-0.5 rounded">
            ⌘K
          </kbd>
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6e6e69] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Rechercher une session..."
            className="w-full bg-[#1c1c1b] border border-[#2e2e2d] focus:border-[#454542] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#ececea] placeholder-[#6e6e69] outline-none transition-colors"
          />
        </div>
      </div>

      {/* Chronological Project History */}
      <div className="px-3 pt-1 pb-1.5 flex items-center justify-between text-[11px] font-medium text-[#7c7c77]">
        <span className="flex items-center gap-1.5">
          <Clock className="w-3 h-3" />
          Historique des sessions
        </span>
        <span className="font-mono text-[10px]">{filtered.length}</span>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5 min-h-[140px]">
        {filtered.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-[#6e6e69]">
            <Sparkles className="w-4 h-4 mx-auto mb-2 text-[#52524e]" />
            Aucune session trouvée.
          </div>
        ) : (
          filtered.map((proj) => {
            const isActive = activeProjectId === proj.id;
            return (
              <button
                key={proj.id}
                type="button"
                onClick={() => onSelectProject(proj)}
                className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors group cursor-pointer border ${
                  isActive
                    ? 'bg-[#232322] border-[#343432] text-[#ececea]'
                    : 'bg-transparent border-transparent text-[#b8b8b3] hover:bg-[#1e1e1d] hover:text-[#ececea]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate flex-1">
                    {proj.name || 'Projet sans titre'}
                  </span>
                  <StatusBadge status={proj.status} />
                </div>
                <div className="flex items-center justify-between gap-2 mt-1 text-[10px] text-[#6e6e69]">
                  <span className="uppercase font-mono tracking-wider">
                    {proj.type === 'app' ? 'API / Agent' : proj.type === 'saas' ? 'SaaS' : 'Web App'}
                  </span>
                  <span>{formatRelativeDate(proj.updatedAt || proj.createdAt)}</span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Custom Skills Section (Claude / Manus / Gemini style) */}
      <div className="border-t border-[#2e2e2d] bg-[#151514] px-3 py-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#cfcfc9]">
            <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Skills</span>
            <span className="font-mono text-[10px] text-[#7c7c77]">
              ({skills.filter((s) => s.enabled).length}/{skills.length})
            </span>
          </span>
          <button
            type="button"
            onClick={onCreateSkill}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#232322] hover:bg-[#2c2c2a] border border-[#343432] text-[10px] font-medium text-[#ececea] transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3 text-emerald-400" />
            <span>+ Créer un Skill</span>
          </button>
        </div>

        <div className="max-h-[156px] overflow-y-auto space-y-1 pr-0.5">
          {skills.map((sk) => (
            <div
              key={sk.id}
              className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#1b1b1a] hover:bg-[#222220] border border-[#282826] text-xs"
            >
              <button
                type="button"
                onClick={() => onToggleSkillEnabled(sk)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                title={`${sk.name} — cliquer pour activer/désactiver`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    sk.enabled ? 'bg-emerald-400' : 'bg-[#52524e]'
                  }`}
                />
                <div className="min-w-0">
                  <div
                    className={`text-[11px] font-medium truncate ${
                      sk.enabled ? 'text-[#e4e4df]' : 'text-[#7c7c77]'
                    }`}
                  >
                    {sk.name}
                  </div>
                  <div className="text-[9px] font-mono text-[#6e6e69] truncate">
                    {sk.activationMode === 'always'
                      ? 'Toujours actif'
                      : sk.activationMode === 'auto'
                      ? 'Auto'
                      : 'Manuel'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onEditSkill(sk)}
                className="opacity-70 group-hover:opacity-100 p-1 rounded hover:bg-[#2e2e2c] text-[#8e8e89] hover:text-[#ececea] cursor-pointer"
                title="Modifier ce Skill"
              >
                <Edit3 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Subtle Footer */}
      <div className="p-3 border-t border-[#2e2e2d]/70 text-[11px] text-[#7c7c77] flex items-center justify-between">
        <span className="truncate">OmniRoute Autonomous Agent</span>
        <span className="font-mono text-[10px] text-[#9b9b96]">v2.6</span>
      </div>
    </aside>
  );
};
