import React, { useState } from 'react';
import {
  ArrowUp,
  Plus,
  X,
  SlidersHorizontal,
  Globe,
  BarChart3,
  Cpu,
  ArrowRight,
  Sparkles,
  Check,
} from 'lucide-react';
import { ProjectType } from '../types';

export interface ProjectSuggestion {
  id: string;
  label: string;
  name: string;
  type: ProjectType;
  prompt: string;
  requirements: string[];
}

export const PROJECT_SUGGESTIONS: ProjectSuggestion[] = [
  {
    id: 'sug-saas-telemetry',
    label: 'Dashboard SaaS Télémétrie IA',
    name: 'PulseCloud — Observabilité LLM',
    type: 'saas',
    prompt:
      'Construis un dashboard SaaS minimaliste de monitoring LLM avec suivi temps réel des coûts par modèle, latence P95, alertes de quotas et filtrage par environnement.',
    requirements: [
      'Cartes KPI temps réel (Latence P95, tokens/min, taux de succès)',
      'Histogramme interactif de consommation par modèle',
      'Table des traces récentes avec filtre de statut instantané',
      'Thème sombre mat haute densité sans surcharge visuelle',
    ],
  },
  {
    id: 'sug-web-studio',
    label: 'Landing Page Studio Produit IA',
    name: 'Atelier Nova — AI Product Studio',
    type: 'web',
    prompt:
      'Crée une application web vitrine éditoriale pour un studio d’ingénierie IA avec démonstrateur interactif de workflow, grille d’architecture et prise de brief.',
    requirements: [
      'Hero éditorial épuré avec proposition de valeur claire et CTA',
      'Simulateur interactif des livrables et estimation de vélocité',
      'Grille de 3 piliers techniques (Architecture, Code, Audit)',
      'Formulaire de contact validé côté client avec retour immédiat',
    ],
  },
  {
    id: 'sug-agent-console',
    label: 'Console d’Orchestration API / Agent',
    name: 'NexusRunner — Agent API Gateway',
    type: 'app',
    prompt:
      'Développe une console de pilotage d’agents autonomes et webhooks API permettant d’exécuter des tâches, inspecter les payloads JSON et gérer les clés de routage.',
    requirements: [
      'File d’exécution des tâches agents avec statut temps réel',
      'Création rapide de tâche et déclenchement en un clic',
      'Inspecteur structuré des entrées/sorties et latences',
      'Gestion des règles de fallback multi-fournisseurs',
    ],
  },
  {
    id: 'sug-kanban-linear',
    label: 'Workspace Produit & Roadmap',
    name: 'Krono — Issue & Sprint Tracker',
    type: 'saas',
    prompt:
      'Conçois un gestionnaire de tickets et roadmap inspiré de Linear avec filtrage clavier rapide, priorités visuelles discrètes et vue par cycle.',
    requirements: [
      'Création instantanée de tickets avec priorité et tag',
      'Filtrage combiné par état (Backlog, In Progress, Done) et recherche',
      'Compteurs d’avancement du sprint en en-tête',
      'Bascule rapide d’état en un clic sur chaque ticket',
    ],
  },
];

const TYPE_OPTIONS: Array<{ value: ProjectType; label: string; icon: React.FC<{ className?: string }> }> = [
  { value: 'web', label: 'Web App', icon: Globe },
  { value: 'saas', label: 'SaaS', icon: BarChart3 },
  { value: 'app', label: 'API / Agent', icon: Cpu },
];

interface HomeCommandViewProps {
  projectName: string;
  setProjectName: (v: string) => void;
  projectType: ProjectType;
  setProjectType: (t: ProjectType) => void;
  prompt: string;
  setPrompt: (v: string) => void;
  requirements: string[];
  setRequirements: (reqs: string[]) => void;
  onStartBuild: (override?: {
    name?: string;
    type?: ProjectType;
    prompt?: string;
    requirements?: string[];
  }) => void;
  isBuilding: boolean;
}

export const HomeCommandView: React.FC<HomeCommandViewProps> = ({
  projectName,
  setProjectName,
  projectType,
  setProjectType,
  prompt,
  setPrompt,
  requirements,
  setRequirements,
  onStartBuild,
  isBuilding,
}) => {
  const [showRequirements, setShowRequirements] = useState<boolean>(false);
  const [newReq, setNewReq] = useState<string>('');

  const handleAddReq = () => {
    const trimmed = newReq.trim();
    if (!trimmed) return;
    setRequirements([...requirements, trimmed]);
    setNewReq('');
  };

  const handleRemoveReq = (index: number) => {
    setRequirements(requirements.filter((_, i) => i !== index));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (prompt.trim() && !isBuilding) {
        onStartBuild();
      }
    }
  };

  const handleSelectSuggestion = (s: ProjectSuggestion) => {
    setProjectName(s.name);
    setProjectType(s.type);
    setPrompt(s.prompt);
    setRequirements([...s.requirements]);
    onStartBuild({
      name: s.name,
      type: s.type,
      prompt: s.prompt,
      requirements: [...s.requirements],
    });
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-12 min-h-[calc(100vh-3.5rem)]">
      <div className="w-full max-w-[760px] mx-auto">
        {/* Editorial Centered Heading */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1e1e1d] border border-[#2e2e2d] text-[11px] text-[#a6a6a0] mb-4">
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>Ingénierie logicielle autonome à vérification croisée</span>
          </div>
          <h1 className="font-editorial text-4xl sm:text-5xl md:text-[54px] font-normal tracking-tight text-[#f4f4f1] leading-[1.08]">
            Que voulez-vous construire ?
          </h1>
          <p className="text-sm text-[#8e8e89] mt-3 max-w-lg mx-auto">
            Décrivez votre produit. AstraForge orchestre l’architecture, la génération React/TypeScript et l’audit croisé en temps réel.
          </p>
        </div>

        {/* Unified Command Box */}
        <div className="bg-[#1e1e1d] border border-[#2e2e2d] focus-within:border-[#454542] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.45)] transition-colors overflow-hidden">
          {/* Top Project Name Subtle Row */}
          <div className="px-4 pt-3.5 pb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#2e2e2d]/60">
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Nom du projet (optionnel — généré automatiquement si vide)"
              className="flex-1 min-w-[220px] bg-transparent text-xs font-medium text-[#ececea] placeholder-[#6e6e69] outline-none"
            />

            {/* Project Type Selector Pills */}
            <div className="flex items-center gap-1 bg-[#161615] p-0.5 rounded-lg border border-[#2e2e2d]">
              {TYPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = projectType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setProjectType(opt.value)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2a2a28] text-[#ececea] shadow-xs'
                        : 'text-[#8e8e89] hover:text-[#d4d4cf]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Central Prompt Input */}
          <div className="px-4 py-3">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={4}
              placeholder="Ex : Construis un tableau de bord SaaS d'analytique IA avec suivi des tokens, alertes de latence et gestion des clés d'API..."
              className="w-full resize-none bg-transparent text-sm text-[#ececea] placeholder-[#6e6e69] leading-relaxed outline-none"
            />
          </div>

          {/* Key Requirements Collapsible Drawer inside Command Box */}
          {showRequirements && (
            <div className="px-4 py-3 bg-[#191918] border-t border-[#2e2e2d] space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#9b9b96]">
                <span className="font-medium">Exigences clés & critères d’audit ({requirements.length})</span>
                <span className="text-[10px] text-[#6e6e69]">Vérifiés par l’Auditeur</span>
              </div>

              {requirements.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {requirements.map((req, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 bg-[#232322] border border-[#323230] rounded-lg px-2.5 py-1 text-xs text-[#d8d8d3]"
                    >
                      <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="max-w-[300px] truncate">{req}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveReq(idx)}
                        className="text-[#7c7c77] hover:text-[#ececea] ml-0.5"
                        title="Retirer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newReq}
                  onChange={(e) => setNewReq(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddReq();
                    }
                  }}
                  placeholder="Ajouter une exigence technique ou fonctionnelle (Entrée)..."
                  className="flex-1 bg-[#141413] border border-[#2e2e2d] focus:border-[#454542] rounded-lg px-3 py-1.5 text-xs text-[#ececea] placeholder-[#6e6e69] outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddReq}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#262624] hover:bg-[#30302e] border border-[#343432] text-xs text-[#ececea] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </div>
            </div>
          )}

          {/* Command Box Footer: Active Pipeline Indicator + Controls */}
          <div className="px-4 py-2.5 bg-[#1a1a19] border-t border-[#2e2e2d] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRequirements((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                  showRequirements || requirements.length > 0
                    ? 'bg-[#252523] border-[#383835] text-[#ececea]'
                    : 'bg-transparent border-[#2e2e2d] text-[#9b9b96] hover:text-[#ececea]'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Exigences</span>
                {requirements.length > 0 && (
                  <span className="font-mono text-[10px] bg-[#161615] px-1.5 py-0.2 rounded text-[#b5b5b0]">
                    {requirements.length}
                  </span>
                )}
              </button>

              {/* Active Pipeline Indicator */}
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#8e8e89] bg-[#161615] border border-[#2a2a28] rounded-lg px-2.5 py-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span>
                  Architecte (<code className="font-mono text-[10px] text-[#cfcfc9]">gemini-3.8-flash</code>)
                </span>
                <ArrowRight className="w-3 h-3 text-[#5a5a56]" />
                <span>
                  Développeur (<code className="font-mono text-[10px] text-[#cfcfc9]">openai/gpt-oss-120b</code>)
                </span>
                <ArrowRight className="w-3 h-3 text-[#5a5a56]" />
                <span>
                  Auditeur (<code className="font-mono text-[10px] text-[#cfcfc9]">gemini-3.8-flash</code>)
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onStartBuild()}
              disabled={!prompt.trim() || isBuilding}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#ececea] hover:bg-white text-[#181817] font-medium text-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Lancer le build</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mobile Pipeline Indicator */}
          <div className="sm:hidden px-4 py-2 bg-[#161615] border-t border-[#2e2e2d] text-[10px] text-[#8e8e89] font-mono leading-relaxed">
            Architecte (gemini-3.8-flash) → Développeur (openai/gpt-oss-120b) → Auditeur (gemini-3.8-flash)
          </div>
        </div>

        {/* 4 One-Click Project Suggestions */}
        <div className="mt-6">
          <div className="text-[11px] text-[#7c7c77] mb-2.5 px-1 flex items-center justify-between">
            <span>Démarrer en un clic avec un modèle d’architecture :</span>
            <span className="font-mono text-[10px] text-[#666661]">⌘ + Entrée pour lancer</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PROJECT_SUGGESTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSelectSuggestion(s)}
                disabled={isBuilding}
                className="group text-left p-3.5 rounded-xl bg-[#1b1b1a] hover:bg-[#222221] border border-[#2e2e2d] hover:border-[#3d3d3b] transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#e4e4e0] group-hover:text-white truncate">
                    {s.label}
                  </span>
                  <span className="text-[10px] font-mono uppercase text-[#7c7c77] bg-[#151514] border border-[#2a2a28] px-1.5 py-0.5 rounded shrink-0">
                    {s.type === 'app' ? 'API / Agent' : s.type === 'saas' ? 'SaaS' : 'Web App'}
                  </span>
                </div>
                <p className="text-[11px] text-[#8a8a84] mt-1 line-clamp-2 leading-relaxed">
                  {s.prompt}
                </p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
