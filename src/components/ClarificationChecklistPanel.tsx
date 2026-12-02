import React, { useState } from 'react';
import {
  CheckSquare,
  Square,
  Sparkles,
  Rocket,
  SlidersHorizontal,
  MessageSquare,
  Wand2,
} from 'lucide-react';
import { ClarificationPlan, ClarificationOption, Skill } from '../types';

interface ClarificationChecklistPanelProps {
  plan: ClarificationPlan;
  skills: Skill[];
  selectedManualSkillIds: string[];
  onToggleManualSkill: (skillId: string) => void;
  onConfirmAndLaunch: (payload: {
    selectedOptions: string[];
    customNotes: string;
  }) => void;
  isSubmitting?: boolean;
}

export const ClarificationChecklistPanel: React.FC<ClarificationChecklistPanelProps> = ({
  plan,
  skills,
  selectedManualSkillIds,
  onToggleManualSkill,
  onConfirmAndLaunch,
  isSubmitting = false,
}) => {
  const [options, setOptions] = useState<ClarificationOption[]>(() =>
    plan.options.map((o) => ({ ...o }))
  );
  const [customNotes, setCustomNotes] = useState<string>(plan.customNotes || '');

  const toggleOption = (id: string) => {
    setOptions((prev) =>
      prev.map((o) => (o.id === id ? { ...o, checked: !o.checked } : o))
    );
  };

  const checkedCount = options.filter((o) => o.checked).length;

  const activeSkillsPreview = skills.filter(
    (s) =>
      s.enabled &&
      (s.activationMode === 'always' ||
        s.activationMode === 'auto' ||
        selectedManualSkillIds.includes(s.id))
  );

  const manualSkills = skills.filter((s) => s.enabled && s.activationMode === 'manual');

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = options.filter((o) => o.checked).map((o) => o.label);
    onConfirmAndLaunch({
      selectedOptions: chosen,
      customNotes: customNotes.trim(),
    });
  };

  return (
    <div className="max-w-4xl mx-auto my-2 bg-[#1c1c1b] border border-[#2e2e2d] rounded-2xl overflow-hidden shadow-[0_18px_45px_rgba(0,0,0,0.4)]">
      {/* Header */}
      <div className="px-6 py-5 border-b border-[#2e2e2d] bg-[#191918]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-medium text-emerald-300">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Plan de Cadrage Interactif • Cadrage avant exécution</span>
          </div>
          <span className="text-[11px] font-mono text-[#7c7c77]">
            {plan.generatedBy}
          </span>
        </div>
        <h2 className="font-editorial text-2xl text-[#f4f4f1] tracking-tight">
          Validez vos choix techniques & fonctionnels
        </h2>
        <p className="text-xs text-[#9b9b96] mt-1 leading-relaxed">{plan.summary}</p>
      </div>

      <form onSubmit={handleConfirm} className="p-6 space-y-5">
        {/* Options Checklist (4 to 6 items) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-[#8e8e89]">
            <span>
              Options proposées ({checkedCount}/{options.length} sélectionnées)
            </span>
            <span className="text-[11px] text-[#6e6e69]">
              Cochez ou décochez librement avant de lancer l’agent
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {options.map((opt) => (
              <div
                key={opt.id}
                onClick={() => toggleOption(opt.id)}
                className={`group flex items-start gap-3.5 p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                  opt.checked
                    ? 'bg-[#232321] border-emerald-500/35 text-[#ececea]'
                    : 'bg-[#171716] border-[#2a2a28] text-[#9b9b96] hover:border-[#3a3a38]'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {opt.checked ? (
                    <CheckSquare className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Square className="w-4 h-4 text-[#666661] group-hover:text-[#9b9b96]" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-[#f0f0ec]">
                      {opt.label}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#151514] border border-[#2e2e2d] text-[#8e8e89]">
                      {opt.category}
                    </span>
                    {opt.recommended && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
                        <Sparkles className="w-2.5 h-2.5" />
                        Recommandé
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#8e8e89] mt-1 leading-relaxed">
                    {opt.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Manual Skills selector if any manual skills exist + Active Skills indicator */}
        <div className="p-3.5 rounded-xl bg-[#161615] border border-[#2a2a28] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#d4d4cf]">
              <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Skills mobilisés pour cette session ({activeSkillsPreview.length})</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeSkillsPreview.map((sk) => (
              <span
                key={sk.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#222220] border border-[#323230] text-[11px] text-[#cfcfc9]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>{sk.name}</span>
              </span>
            ))}
            {manualSkills.map((sk) => {
              const chosen = selectedManualSkillIds.includes(sk.id);
              if (chosen) return null;
              return (
                <button
                  key={sk.id}
                  type="button"
                  onClick={() => onToggleManualSkill(sk.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1b1b1a] hover:bg-[#252523] border border-dashed border-[#383835] text-[11px] text-[#8e8e89] hover:text-[#ececea] cursor-pointer"
                >
                  <span>+ Activer {sk.name} (Manuel)</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Précisions libres */}
        <div>
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#cfcfc9] mb-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-[#8e8e89]" />
            <span>Précisions libres (contraintes métier, palette, données spécifiques…)</span>
          </label>
          <textarea
            rows={2}
            value={customNotes}
            onChange={(e) => setCustomNotes(e.target.value)}
            placeholder="Optionnel : ajoutez vos consignes particulières pour guider la délibération Gemini ⇄ Qwen et l'implémentation..."
            className="w-full resize-none bg-[#141413] border border-[#2e2e2d] focus:border-[#484845] rounded-xl px-3.5 py-2.5 text-xs text-[#ececea] placeholder-[#666661] leading-relaxed outline-none"
          />
        </div>

        {/* Submit CTA */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#2e2e2d]">
          <span className="text-[11px] text-[#7c7c77]">
            L’agent enchaînera délibération croisée, écriture multi-fichiers et vérification continue (jusqu’à 6 itérations).
          </span>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#ececea] hover:bg-white text-[#181817] font-semibold text-xs transition-all disabled:opacity-40 cursor-pointer shadow-sm"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>Valider et lancer l'agent</span>
          </button>
        </div>
      </form>
    </div>
  );
};
