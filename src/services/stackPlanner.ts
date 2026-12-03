import { ProjectType } from '../types';

/**
 * ASTRAFORGE — STACK PLANNER
 * -----------------------------------------------------------------------------
 * AstraForge used to be welded to a single mould: `ARCHITECTURE.md` + `src/App.tsx`
 * (React 19 + TypeScript + Vite). This module removes that mould.
 *
 * It analyses the *actual* user request (name, description, requirements, follow-up
 * instruction, existing workspace files) and freely decides which stack & file tree
 * is the right answer:
 *
 *   - `static-html`   → index.html (+ style.css / script.js), zero build step
 *   - `react-app`     → package.json, index.html, src/main.tsx, src/App.tsx
 *   - `node-script`   → index.js (native Node.js, no bundler)
 *   - `python-script` → main.py (py_compile verified)
 *   - `document`      → Markdown / text / prompt, no compilation at all
 *
 * Everything here is pure (no I/O, no React, no database) so it can be reused by
 * the orchestrator (server), the offline fallback (client) and the unit tests.
 */

export type TargetStack =
  | 'static-html'
  | 'react-app'
  | 'node-script'
  | 'python-script'
  | 'document';

export type StackVerificationMode =
  | 'static-html'
  | 'node-build'
  | 'node-script'
  | 'python'
  | 'document';

export interface StackVerificationPlan {
  mode: StackVerificationMode;
  /** Dependency installation command, `null` when the stack needs none (static HTML, Python…). */
  installCommand: string | null;
  /** Fast validation command executed inside E2B (or reported when offline). */
  checkCommand: string | null;
  /** E2B log label, e.g. `Contrôle HTML/JS (< 2 s)`. */
  label: string;
  timeoutMs: number;
}

export interface StackPlan {
  stack: TargetStack;
  /** Human readable French stack label, e.g. `HTML / CSS / JS statique`. */
  label: string;
  /** Primary deliverable file the agent must always produce. */
  entryFile: string;
  /** Files the agent is expected to generate for this stack. */
  expectedFiles: string[];
  /** Secondary deliverables (optional but typical). */
  optionalFiles: string[];
  /** `true` only when the stack truly requires a package manager / build step. */
  requiresBuild: boolean;
  /** Whether an `ARCHITECTURE.md` spec is relevant for this stack. */
  architectureDoc: boolean;
  verification: StackVerificationPlan;
  /** Short French sentence describing the delivered artefact (used in narration). */
  deliverableLabel: string;
}

export interface StackDetectionInput {
  name?: string;
  description?: string;
  requirements?: string[];
  followUpInstruction?: string;
  projectType?: ProjectType | string;
  /** Relative paths already present in the workspace (project continuity). */
  existingFiles?: string[];
}

const normalize = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const STATIC_HTML_PLAN: StackPlan = {
  stack: 'static-html',
  label: 'HTML / CSS / JS statique',
  entryFile: 'index.html',
  expectedFiles: ['index.html', 'style.css', 'script.js'],
  optionalFiles: ['style.css', 'script.js'],
  requiresBuild: false,
  architectureDoc: false,
  verification: {
    mode: 'static-html',
    installCommand: null,
    checkCommand: 'node astraforge-check-static.cjs',
    label: 'Contrôle HTML/JS (< 2 s, sans npm install)',
    timeoutMs: 15_000,
  },
  deliverableLabel: 'une page statique complète (HTML + CSS + JS natif, sans framework)',
};

const REACT_PLAN: StackPlan = {
  stack: 'react-app',
  label: 'Application React 19 + TypeScript (Vite)',
  entryFile: 'src/App.tsx',
  expectedFiles: ['package.json', 'index.html', 'src/main.tsx', 'src/App.tsx'],
  optionalFiles: ['tsconfig.json', 'vite.config.ts'],
  requiresBuild: true,
  architectureDoc: true,
  verification: {
    mode: 'node-build',
    installCommand: 'npm install --no-audit --no-fund',
    checkCommand: 'npx tsc --noEmit && npm run build',
    label: 'npm install + tsc --noEmit && vite build',
    timeoutMs: 150_000,
  },
  deliverableLabel: 'une application React 19 + TypeScript compilée par Vite',
};

const NODE_PLAN: StackPlan = {
  stack: 'node-script',
  label: 'Script Node.js natif',
  entryFile: 'index.js',
  expectedFiles: ['index.js'],
  optionalFiles: ['package.json', 'README.md'],
  requiresBuild: false,
  architectureDoc: false,
  verification: {
    mode: 'node-script',
    installCommand: null,
    checkCommand: 'node --check index.js',
    label: 'Contrôle syntaxique Node.js (node --check)',
    timeoutMs: 15_000,
  },
  deliverableLabel: 'un script Node.js autonome et exécutable',
};

const PYTHON_PLAN: StackPlan = {
  stack: 'python-script',
  label: 'Script Python 3',
  entryFile: 'main.py',
  expectedFiles: ['main.py'],
  optionalFiles: ['requirements.txt', 'README.md'],
  requiresBuild: false,
  architectureDoc: false,
  verification: {
    mode: 'python',
    installCommand: null,
    checkCommand: 'python3 -m py_compile main.py',
    label: 'Compilation Python (python3 -m py_compile)',
    timeoutMs: 20_000,
  },
  deliverableLabel: 'un script Python 3 propre et exécutable',
};

const DOCUMENT_PLAN: StackPlan = {
  stack: 'document',
  label: 'Document Markdown / texte',
  entryFile: 'README.md',
  expectedFiles: ['README.md'],
  optionalFiles: [],
  requiresBuild: false,
  architectureDoc: false,
  verification: {
    mode: 'document',
    installCommand: null,
    checkCommand: null,
    label: 'Contrôle rédactionnel (aucune compilation)',
    timeoutMs: 0,
  },
  deliverableLabel: 'le document rédigé demandé, sans code ni compilation',
};

const PLANS: Record<TargetStack, StackPlan> = {
  'static-html': STATIC_HTML_PLAN,
  'react-app': REACT_PLAN,
  'node-script': NODE_PLAN,
  'python-script': PYTHON_PLAN,
  document: DOCUMENT_PLAN,
};

export function getStackPlan(stack: TargetStack): StackPlan {
  return PLANS[stack];
}

export const ALL_TARGET_STACKS: TargetStack[] = [
  'static-html',
  'react-app',
  'node-script',
  'python-script',
  'document',
];

interface KeywordRule {
  stack: TargetStack;
  weight: number;
  pattern: RegExp;
}

/**
 * Weighted keyword rules. Highest signal wins, so an explicit
 * « page HTML statique » request always beats a generic « page » one.
 */
const KEYWORD_RULES: KeywordRule[] = [
  // ---- Static HTML / CSS / JS ------------------------------------------------
  {
    stack: 'static-html',
    weight: 12,
    pattern:
      /html\s*(statique|simple|brut|pur)|statique\s*html|page\s*html|fichier\s*html|site\s*(web\s*)?(statique|vitrine)|landing\s*page\s*(statique|simple|sans)|sans\s*framework|sans\s*react|vanilla\s*(js|javascript)?|html\s*\/\s*css|css\s*\/\s*js|index\.html/,
  },
  { stack: 'static-html', weight: 5, pattern: /\bhtml\b/ },
  { stack: 'static-html', weight: 2, pattern: /\bcss\b/ },
  { stack: 'static-html', weight: 1, pattern: /\blanding\s*page\b|\bsite\s*vitrine\b/ },

  // ---- React / Vite ----------------------------------------------------------
  { stack: 'react-app', weight: 10, pattern: /\breact\b|\bnext\.?js\b/ },
  { stack: 'react-app', weight: 6, pattern: /\btsx\b|\bjsx\b|src\/app\.tsx|\bvite\b/ },
  { stack: 'react-app', weight: 3, pattern: /\bcomposants?\b|\bhooks?\b/ },
  { stack: 'react-app', weight: 2, pattern: /\btypescript\b|\bspa\b/ },
  { stack: 'react-app', weight: 2, pattern: /\bapplication\s*(web|react|front)|interface\s*(interactive|web)\b/ },

  // ---- Python ----------------------------------------------------------------
  {
    stack: 'python-script',
    weight: 12,
    pattern: /\bpython\b|\bpy_compile\b|\bdjango\b|\bflask\b|\bfastapi\b|\bpandas\b/,
  },
  { stack: 'python-script', weight: 6, pattern: /\.py\b|main\.py/ },

  // ---- Node.js ---------------------------------------------------------------
  { stack: 'node-script', weight: 10, pattern: /\bnode\.?js\b|\bexpress\b|\bscript\s*node\b/ },
  { stack: 'node-script', weight: 4, pattern: /\bscript\b|\bcli\b|\bbackend\b|\bapi\s*rest\b/ },
  { stack: 'node-script', weight: 2, pattern: /\bjavascript\b|\bindex\.js\b/ },

  // ---- Document / texte / prompt ---------------------------------------------
  {
    stack: 'document',
    weight: 9,
    pattern:
      /\bmarkdown\b|\.md\b|\bprompt\b|\brédige|\bredige|\bdocument\s*(markdown|texte|technique)?\b|\bdocumentation\b|\barticle\b|\bessai\b|\bguide\b|\bcahier\s*des\s*charges\b|\bnote\s*de\s*synthese\b|\bpost\s*linkedin\b|\btexte\b/,
  },
  { stack: 'document', weight: 4, pattern: /\bprompt\s*(systeme|system|ia|llm)\b|\bspecification\b/ },
];

function scoreStacks(haystack: string): Record<TargetStack, number> {
  const scores: Record<TargetStack, number> = {
    'static-html': 0,
    'react-app': 0,
    'node-script': 0,
    'python-script': 0,
    document: 0,
  };

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(haystack)) {
      scores[rule.stack] += rule.weight;
    }
  }

  // "sans framework / vanilla / zéro dépendance" : React is explicitly excluded.
  if (/sans\s*(framework|react|build|npm)|vanilla|zero\s*framework|no\s*react/.test(haystack)) {
    scores['react-app'] -= 10;
    scores['static-html'] += 6;
  }

  return scores;
}

function defaultStackForProjectType(projectType?: string, haystack = ''): TargetStack {
  const type = (projectType || 'web').toLowerCase();
  if (type === 'app' || type === 'api' || type === 'backend') return 'node-script';
  if (type === 'saas' || type === 'dashboard') return 'react-app';
  if (type === 'doc' || type === 'document') return 'document';
  // `web` : a simple landing page / site vitrine does not need a build step.
  if (/\blanding\s*page\b|\bpage\b|\bsite\b|\bportfolio\b|\bvitrine\b/.test(haystack)) {
    return 'static-html';
  }
  return 'react-app';
}

/**
 * Analyse the user request and choose the target stack + file tree.
 */
export function detectStackPlan(input: StackDetectionInput): StackPlan {
  const existingFiles = input.existingFiles || [];

  // 1. Project continuity: an existing project keeps its stack on follow-up edits.
  if (existingFiles.length > 0) {
    const continuity = planFromPaths(existingFiles);
    if (continuity) {
      // ...unless the user explicitly asks to switch stack in a follow-up instruction.
      const followUp = normalize(input.followUpInstruction || '');
      if (followUp) {
        const explicitSwitch = KEYWORD_RULES.filter(
          (r) => r.weight >= 10 && r.pattern.test(followUp) && r.stack !== continuity.stack
        );
        const strongSwitch = explicitSwitch[0];
        if (strongSwitch && /(refais|recommence|regenere|reécris|reecris|convertis|convertir|transforme|migre|passer? (a|en)|switch)/.test(followUp)) {
          return getStackPlan(strongSwitch.stack);
        }
      }
      return continuity;
    }
  }

  const haystack = normalize(
    [
      input.name || '',
      input.description || '',
      ...(input.requirements || []),
      input.followUpInstruction || '',
    ]
      .join(' \n ')
      .trim()
  );

  const scores = scoreStacks(haystack);
  const ranked = (Object.entries(scores) as Array<[TargetStack, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  const [bestStack, bestScore] = ranked[0];

  if (bestScore >= 5) {
    return getStackPlan(bestStack);
  }

  // 2. Weak signals → sensible default derived from the declared project type.
  return getStackPlan(defaultStackForProjectType(input.projectType, haystack));
}

/**
 * Derive a plan from the files that actually exist in the workspace.
 * Returns `null` when the workspace is empty.
 */
export function planFromPaths(paths: string[]): StackPlan | null {
  const normalized = paths.map((p) => p.replace(/^\.?\//, '').trim());
  if (normalized.length === 0) return null;

  const has = (suffix: string) => normalized.some((p) => p === suffix || p.endsWith(`/${suffix}`));
  const hasExt = (ext: string) => normalized.some((p) => p.endsWith(ext));

  if (has('src/App.tsx') || hasExt('.tsx') || hasExt('.jsx')) {
    return REACT_PLAN;
  }
  if (has('package.json')) {
    // Node project with a build step but no TSX: keep a package-aware verification.
    return {
      ...NODE_PLAN,
      verification: {
        ...NODE_PLAN.verification,
        mode: 'node-build',
        installCommand: REACT_PLAN.verification.installCommand,
        checkCommand: 'npm run build',
        label: 'npm install + npm run build',
      },
    };
  }
  if (has('index.html')) {
    return STATIC_HTML_PLAN;
  }
  if (hasExt('.py')) {
    return PYTHON_PLAN;
  }
  if (hasExt('.js') || hasExt('.mjs') || hasExt('.cjs')) {
    return NODE_PLAN;
  }
  if (hasExt('.md') || hasExt('.txt') || hasExt('.mdx')) {
    return DOCUMENT_PLAN;
  }
  return null;
}

/**
 * Plan used by the adaptive verifier: derived from the files generated so far,
 * falling back to the plan chosen by the planner.
 */
export function resolveWorkspacePlan(
  paths: string[],
  fallback?: StackPlan
): StackPlan {
  return planFromPaths(paths) || fallback || REACT_PLAN;
}

// -----------------------------------------------------------------------------
// OUTPUT PARSING (multi-file deliverables)
// -----------------------------------------------------------------------------

export const FILE_BLOCK_START = '<<<FILE:';
export const FILE_BLOCK_END = '<<<END_FILE>>>';

/** Remove markdown code fences (` ```tsx ` … ` ``` `) without touching inner code. */
export function stripCodeFences(raw: string): string {
  let out = raw.trim();
  const fence = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/;
  const match = out.match(fence);
  if (match) {
    out = match[1];
  }
  return out
    .replace(/^```[a-zA-Z0-9_-]*\s*$/gm, '')
    .replace(/^```\s*$/gm, '')
    .trim();
}

/** Prevent path traversal / absolute paths in LLM-generated file names. */
export function sanitizeFilePath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
}

/**
 * Parse the strict multi-file answer format:
 *
 *   <<<FILE:index.html>>>
 *   …content…
 *   <<<END_FILE>>>
 */
export function parseFileBlocks(raw: string): Map<string, string> {
  const files = new Map<string, string>();
  if (!raw || !raw.includes(FILE_BLOCK_START)) return files;

  const regex = new RegExp(
    `${FILE_BLOCK_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^>]+)>>>([\\s\\S]*?)${FILE_BLOCK_END.replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&'
    )}`,
    'g'
  );

  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    const path = sanitizeFilePath(match[1]);
    const content = stripCodeFences(match[2]);
    if (!path || content.trim().length === 0) continue;
    files.set(path, content.endsWith('\n') ? content : `${content}\n`);
    if (files.size >= 24) break;
  }

  return files;
}

// -----------------------------------------------------------------------------
// CONTEXTUAL FRENCH NARRATION
// -----------------------------------------------------------------------------

const occurrence = (count: number, singular: string, plural: string): string =>
  `${count} ${count > 1 ? plural : singular}`;

export function describeFiles(files: string[]): string {
  return files.map((f) => `\`${f}\``).join(', ');
}

/**
 * Natural, contextual French intent narration — no more hardcoded
 * « Je vais concevoir l'architecture… composants React/TypeScript… ».
 */
export function buildIntentNarration(params: {
  plan: StackPlan;
  projectName: string;
  followUpInstruction?: string;
  skillNames?: string[];
  plannedFiles?: string[];
}): string {
  const { plan, projectName, followUpInstruction, skillNames = [] } = params;
  const files = params.plannedFiles?.length ? params.plannedFiles : plan.expectedFiles;
  const skillsSuffix =
    skillNames.length > 0
      ? ` J'active ${occurrence(skillNames.length, 'le skill', 'les skills')} ${skillNames
          .map((s) => `« ${s} »`)
          .join(', ')} pour tenir les standards du projet.`
      : '';

  const followUpPrefix = followUpInstruction
    ? `Je prends en compte ta demande : **« ${followUpInstruction.trim()} »**.\n\n`
    : '';

  switch (plan.stack) {
    case 'static-html': {
      const extras = files.filter((f) => f !== 'index.html');
      const extraText =
        extras.length > 0
          ? ` et je sépare proprement le style (${extras.filter((f) => f.endsWith('.css')).map((f) => `\`${f}\``).join('') || 'CSS dédié'}) et les interactions (${extras.filter((f) => f.endsWith('.js')).map((f) => `\`${f}\``).join('') || 'JS natif'})`
          : '';
      return `${followUpPrefix}Je vais créer **${files[0] || 'index.html'}** : une page statique en HTML/CSS/JS natif${extraText}, sans framework et sans étape de build — donc instantanée à ouvrir. Le rendu sera responsive et soigné, aligné sur **${projectName}**.${skillsSuffix}`;
    }
    case 'react-app':
      return `${followUpPrefix}Je vais construire **${projectName}** comme une application React 19 + TypeScript : \`package.json\`, \`index.html\`, \`src/main.tsx\` et le composant racine \`src/App.tsx\`, avec un build Vite vérifié.${skillsSuffix}`;
    case 'python-script':
      return `${followUpPrefix}Je vais écrire **${files[0] || 'main.py'}** : un script Python 3 autonome pour **${projectName}**, puis je le valide par compilation \`python3 -m py_compile\` (aucun \`npm install\` nécessaire).${skillsSuffix}`;
    case 'node-script':
      return `${followUpPrefix}Je vais écrire **${files[0] || 'index.js'}** : un script Node.js natif pour **${projectName}**, sans bundler, validé par \`node --check\`.${skillsSuffix}`;
    case 'document':
    default:
      return `${followUpPrefix}Je vais rédiger **${files[0] || 'README.md'}** : un document texte soigné pour **${projectName}**, sans code ni compilation.${skillsSuffix}`;
  }
}

/** Contextual French summary of what was verified, adapted to the stack. */
export function buildValidationLine(params: {
  plan: StackPlan;
  verificationMode: 'e2b-sandbox' | 'static-ai';
  iterations: number;
  repairAttempts: number;
  durationMs?: number;
}): string {
  const { plan, verificationMode, iterations, repairAttempts } = params;
  const loop = `${iterations} itération${iterations > 1 ? 's' : ''}${
    repairAttempts > 0 ? `, ${repairAttempts} auto-réparation(s)` : ''
  }`;
  const fast = params.durationMs !== undefined ? `${params.durationMs} ms` : 'moins de 2 s';

  if (verificationMode === 'e2b-sandbox') {
    switch (plan.verification.mode) {
      case 'static-html':
        return `Contrôle HTML/JS dans **E2B Cloud Sandbox** en ${fast} (aucun \`npm install\`, aucun \`vite build\`) — ${loop}.`;
      case 'python':
        return `\`python3 -m py_compile\` OK dans **E2B Cloud Sandbox** — ${loop}.`;
      case 'node-script':
        return `\`node --check\` OK dans **E2B Cloud Sandbox** — ${loop}.`;
      case 'document':
        return `Contrôle rédactionnel OK (aucune compilation requise) — ${loop}.`;
      case 'node-build':
      default:
        return `\`npm install\` + \`npm run build\` OK dans **E2B Cloud Sandbox** — ${loop}.`;
    }
  }

  switch (plan.verification.mode) {
    case 'static-html':
      return `Contrôle structurel HTML/CSS/JS OK (balises fermées, ressources présentes) — ${loop}.`;
    case 'python':
      return `Contrôle structurel Python OK (indentation, blocs, syntaxe) — ${loop}.`;
    case 'node-script':
      return `Contrôle structurel JavaScript OK (accolades, exports) — ${loop}.`;
    case 'document':
      return `Contrôle rédactionnel OK (aucune compilation requise) — ${loop}.`;
    case 'node-build':
    default:
      return `Contrôle structurel TypeScript/JSX OK, audit croisé validé — ${loop}.`;
  }
}

/**
 * A stack-specific skill must never be mobilised for an incompatible request:
 * a « React 19 Clean Architecture » skill stays out of a static HTML or Python
 * build, and a Python-specific skill stays out of a React build.
 */
export function isSkillStackCompatible(skillText: string, stack: TargetStack): boolean {
  const text = normalize(skillText);
  const reactBound = /\breact\b|\btsx\b|\bjsx\b|\btypescript\b|\bvite\b|lucide-react|src\/app\.tsx/.test(text);
  const pythonBound = /\bpython\b|\bdjango\b|\bflask\b|\bfastapi\b|\.py\b|py_compile/.test(text);

  if (reactBound && stack !== 'react-app') return false;
  if (pythonBound && stack !== 'python-script') return false;
  return true;
}

/** Short technical sentence used in memory / findings. */
export function describeStack(plan: StackPlan): string {
  return `${plan.label} — livrable principal \`${plan.entryFile}\``;
}
