import React, { useState, useEffect } from 'react';
import { X, Wand2, Check, Trash2, Sparkles } from 'lucide-react';
import { Skill, SkillActivationMode, SkillCapability } from '../types';

interface SkillEditorModalProps {
  isOpen: boolean;
  initialSkill: Skill | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    description: string;
    instructions: string;
    activationMode: SkillActivationMode;
    capabilities: SkillCapability[];
    enabled: boolean;
  }) => void;
  onDelete?: (skillId: string) => void;
}

const ACTIVATION_MODES: Array<{
  value: SkillActivationMode;
  label: string;
  hint: string;
}> = [
  {
    value: 'always',
    label: 'Toujours actif',
    hint: 'Injecté systématiquement dans chaque exécution de l’agent.',
  },
  {
    value: 'auto',
    label: 'Automatique selon la tâche',
    hint: 'Mobilisé intelligemment selon le domaine et les capacités ciblées.',
  },
  {
    value: 'manual',
    label: 'Manuel',
    hint: 'Activé uniquement lorsque vous le sélectionnez explicitement.',
  },
];

const CAPABILITY_OPTIONS: SkillCapability[] = [
  'Architecture',
  'Code & Refactoring',
  'Debug & Sandbox E2B',
  'UI/UX Design',
];

export const SkillEditorModal: React.FC<SkillEditorModalProps> = ({
  isOpen,
  initialSkill,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [activationMode, setActivationMode] = useState<SkillActivationMode>('auto');
  const [capabilities, setCapabilities] = useState<SkillCapability[]>([
    'Code & Refactoring',
  ]);
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    if (initialSkill) {
      setName(initialSkill.name);
      setDescription(initialSkill.description);
      setInstructions(initialSkill.instructions);
      setActivationMode(initialSkill.activationMode);
      setCapabilities(
        initialSkill.capabilities.length > 0
          ? initialSkill.capabilities
          : ['Code & Refactoring']
      );
      setEnabled(initialSkill.enabled);
    } else {
      setName('');
      setDescription('');
      setInstructions('');
      setActivationMode('auto');
      setCapabilities(['Code & Refactoring']);
      setEnabled(true);
    }
  }, [initialSkill, isOpen]);

  if (!isOpen) return null;

  const toggleCapability = (cap: SkillCapability) => {
    setCapabilities((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !instructions.trim()) return;
    onSave({
      id: initialSkill?.id,
      name: name.trim(),
      description: description.trim(),
      instructions: instructions.trim(),
      activationMode,
      capabilities:
        capabilities.length > 0 ? capabilities : ['Code & Refactoring'],
      enabled,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="w-full max-w-xl bg-[#1a1a19] border border-[#2e2e2d] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#2e2e2d] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/25 grid place-items-center text-emerald-400">
              <Wand2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#f4f4f1]">
                {initialSkill ? 'Modifier le Skill' : 'Créer un Skill d’Ingénierie'}
              </h2>
              <p className="text-[11px] text-[#8e8e89]">
                Injecté automatiquement dans le contexte système de l’Agent Autonome
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg grid place-items-center text-[#8e8e89] hover:text-[#ececea] hover:bg-[#252523]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-medium text-[#cfcfc9] mb-1.5">
              Titre / Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex : Standards SaaS Haute Densité / Sécurité Formulaires"
              className="w-full bg-[#141413] border border-[#2e2e2d] focus:border-[#484845] rounded-xl px-3.5 py-2 text-xs text-[#ececea] placeholder-[#666661] outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#cfcfc9] mb-1.5">
              Description (rôle et cas d’usage)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex : Utilisé pour les tableaux de bord analytiques et la gestion d’états complexes"
              className="w-full bg-[#141413] border border-[#2e2e2d] focus:border-[#484845] rounded-xl px-3.5 py-2 text-xs text-[#ececea] placeholder-[#666661] outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#cfcfc9] mb-1.5">
              Instructions (prompt système détaillé et règles à respecter) *
            </label>
            <textarea
              required
              rows={5}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Décrivez les conventions de code, structures de composants, tokens de couleurs ou garde-fous TypeScript que l'agent doit impérativement appliquer..."
              className="w-full resize-none bg-[#141413] border border-[#2e2e2d] focus:border-[#484845] rounded-xl px-3.5 py-2.5 text-xs text-[#ececea] placeholder-[#666661] leading-relaxed outline-none font-mono"
            />
          </div>

          {/* Mode d'activation */}
          <div>
            <label className="block text-xs font-medium text-[#cfcfc9] mb-1.5">
              Mode d’activation
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {ACTIVATION_MODES.map((m) => {
                const selected = activationMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setActivationMode(m.value)}
                    className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#252523] border-emerald-500/45 text-[#ececea]'
                        : 'bg-[#151514] border-[#2e2e2d] text-[#9b9b96] hover:text-[#ececea]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium">{m.label}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </div>
                    <p className="text-[10px] text-[#7c7c77] mt-1 leading-snug">{m.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Capacités ciblées */}
          <div>
            <label className="block text-xs font-medium text-[#cfcfc9] mb-1.5">
              Capacités ciblées
            </label>
            <div className="flex flex-wrap gap-2">
              {CAPABILITY_OPTIONS.map((cap) => {
                const active = capabilities.includes(cap);
                return (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => toggleCapability(cap)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                        : 'bg-[#151514] border-[#2e2e2d] text-[#9b9b96] hover:text-[#ececea]'
                    }`}
                  >
                    {active ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Sparkles className="w-3 h-3 text-[#666661]" />
                    )}
                    <span>{cap}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer actions */}
          <div className="pt-3 border-t border-[#2e2e2d] flex items-center justify-between gap-3">
            <div>
              {initialSkill && onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(initialSkill.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs text-red-300 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#9b9b96] mr-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="accent-emerald-400 rounded"
                />
                <span>Skill activé</span>
              </label>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-[#232322] hover:bg-[#2c2c2a] border border-[#343432] text-xs text-[#cfcfc9] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#ececea] hover:bg-white text-[#181817] font-medium text-xs transition-colors cursor-pointer"
              >
                Enregistrer le Skill
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
