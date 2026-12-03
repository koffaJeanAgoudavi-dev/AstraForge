import { ProjectSpec, ProviderProfile, Skill } from '../types';

const STORAGE_KEYS = {
  PROJECTS: 'astraforge_projects_v1',
  ACTIVE_PROJECT_ID: 'astraforge_active_project_id',
  PROFILES: 'astraforge_provider_profiles_v1',
  SKILLS: 'astraforge_skills_v1',
};

export const DEFAULT_SKILLS: Skill[] = [
  {
    id: 'skill-clean-react-arch',
    name: 'React 19 Clean Architecture',
    description:
      'Impose des composants modulaires typés strictement, des hooks mémoïsés et zéro dépendance non déclarée.',
    instructions:
      'Utilise exclusivement React 19 + TypeScript strict et lucide-react. Structure clairement les interfaces de domaine en haut du fichier, évite tout `any` implicite, et gère systématiquement les états vides et erreurs de saisie.',
    // Modes `auto` by default: a React skill must never pollute a static HTML,
    // Python or documentation request. It is resolved only when the task is React.
    activationMode: 'auto',
    capabilities: ['Architecture', 'Code & Refactoring'],
    enabled: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'skill-editorial-dark-ui',
    name: 'Minimalist Matte Dark UI',
    description:
      'Applique une direction artistique sombre mate haute lisibilité (#181817 / #1e1e1d) inspirée des workspaces d’ingénierie modernes.',
    instructions:
      'Privilégie une palette sombre mate (#181817, #1e1e1d, bordures #2e2e2d), des espacements respirants, des indicateurs de statut sobres (emerald/amber) et des contrôles accessibles au clavier.',
    activationMode: 'auto',
    capabilities: ['UI/UX Design', 'Code & Refactoring'],
    enabled: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'skill-zero-ts-errors-e2b',
    name: 'Zero-Error Sandbox Guard',
    description:
      'Garantit la compatibilité stricte `tsc --noEmit` et corrige chirurgicalement les diagnostics compilateur E2B.',
    instructions:
      'Lors du diagnostic d’erreurs TypeScript ou Vite, vérifie chaque icône importée depuis `lucide-react`, type explicitement tous les paramètres de callbacks `(e: React.FormEvent)` et assure un `export default function App()` valide.',
    activationMode: 'auto',
    capabilities: ['Debug & Sandbox E2B', 'Code & Refactoring'],
    enabled: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

export const DEFAULT_PROFILES: ProviderProfile[] = [
  {
    role: 'architect',
    preferredProviders: ['omniroute', 'gemini', 'groq', 'openai'],
    temperature: 0.1,
    model: 'gemini-3.8-flash ⇄ qwen/qwen3.8-27b',
  },
  {
    role: 'developer',
    preferredProviders: ['omniroute', 'groq', 'gemini', 'openai'],
    temperature: 0.2,
    model: 'qwen/qwen3.8-27b / gpt-oss-120b',
  },
  {
    role: 'tester',
    preferredProviders: ['omniroute', 'gemini', 'groq'],
    temperature: 0.0,
    model: 'E2B Sandbox + gemini-3.5-flash-lite',
  },
  {
    role: 'reviewer',
    preferredProviders: ['omniroute', 'gemini', 'groq'],
    temperature: 0.0,
    model: 'gemini-3.8-flash',
  },
];

export const INITIAL_PROJECT: ProjectSpec = {
  id: 'proj-ai-agency-landing',
  name: 'Landing page — AI Agency',
  description:
    'Crée une landing page moderne pour une agence IA avec une section hero, services, témoignages et formulaire de contact.',
  requirements: [
    'Section Hero percutante avec badge dynamique et bouton CTA',
    'Grille de 3 services d’ingénierie logicielle IA',
    'Boîte de contact avec validation côté client',
    'Design sombre cohérent et responsive',
  ],
  status: 'created',
  type: 'web',
  createdAt: new Date().toISOString(),
};

/**
 * Built-in skills used to be injected with `activationMode: 'always'`, which polluted
 * every request (including plain HTML/Python ones). Historically persisted skills are
 * migrated to `auto` so they are only mobilised when the task really matches.
 */
export const AUTO_MIGRATED_SKILL_IDS = new Set([
  'skill-clean-react-arch',
  'skill-editorial-dark-ui',
  'skill-zero-ts-errors-e2b',
]);

export function normalizeSkills(skills: Skill[]): Skill[] {
  return skills.map((skill) =>
    skill.activationMode === 'always' && AUTO_MIGRATED_SKILL_IDS.has(skill.id)
      ? { ...skill, activationMode: 'auto' as const }
      : skill
  );
}

export class AppStateStorage {
  static getProjects(): ProjectSpec[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PROJECTS);
      if (data) {
        return JSON.parse(data);
      }
    } catch {
      // fallback
    }
    return [INITIAL_PROJECT];
  }

  static saveProjects(projects: ProjectSpec[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(projects));
    } catch (e) {
      console.error('Failed to save projects to localStorage', e);
    }
  }

  static getProfiles(): ProviderProfile[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PROFILES);
      if (data) {
        return JSON.parse(data);
      }
    } catch {
      // fallback
    }
    return DEFAULT_PROFILES;
  }

  static saveProfiles(profiles: ProviderProfile[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(profiles));
    } catch (e) {
      console.error('Failed to save profiles to localStorage', e);
    }
  }

  static getSkills(): Skill[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SKILLS);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return normalizeSkills(parsed as Skill[]);
        }
      }
    } catch {
      // fallback
    }
    return DEFAULT_SKILLS;
  }

  static saveSkills(skills: Skill[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.SKILLS, JSON.stringify(skills));
    } catch (e) {
      console.error('Failed to save skills to localStorage', e);
    }
  }
}
