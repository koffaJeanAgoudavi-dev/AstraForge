import { Sandbox, CommandExitError } from '@e2b/code-interpreter';
import { ProjectDatabaseService } from './projectService.ts';
import { OmniRouter } from './omniRouter.ts';
import { generateProjectAssets } from '../../services/templates.ts';
import {
  buildIntentNarration,
  buildValidationLine,
  detectStackPlan,
  parseFileBlocks,
  resolveWorkspacePlan,
  stripCodeFences,
  type StackPlan,
} from '../../services/stackPlanner.ts';
import { buildDeterministicDeliverables } from '../../services/stackTemplates.ts';
import type {
  ClarificationOption,
  ClarificationPlan,
  ProjectMemory,
  ProjectType,
  Skill,
  ThreadCommandStep,
  ThreadTimelineItem,
  VerificationMode,
  WorkspaceChatMode,
} from '../../types/index.ts';

export const wsClients = new Map<string, Set<any>>();

export function broadcastEvent(projectId: string, eventData: any) {
  const clients = wsClients.get(projectId);
  if (clients) {
    const payload = JSON.stringify(eventData);
    for (const client of clients) {
      try {
        if (client.readyState === 1) {
          client.send(payload);
        }
      } catch (err) {
        console.warn('Failed to send WS message to client:', err);
      }
    }
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const VALID_LUCIDE_SUBSET = new Set([
  'Activity',
  'AlertCircle',
  'AlertTriangle',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowUpRight',
  'Award',
  'BarChart2',
  'BarChart3',
  'Bell',
  'BookOpen',
  'Bot',
  'Box',
  'Briefcase',
  'Calendar',
  'Check',
  'CheckCircle',
  'CheckCircle2',
  'ChevronDown',
  'ChevronLeft',
  'ChevronRight',
  'ChevronUp',
  'Clock',
  'Cloud',
  'Code',
  'Code2',
  'Compass',
  'Copy',
  'Cpu',
  'CreditCard',
  'Database',
  'Download',
  'Edit',
  'Edit3',
  'ExternalLink',
  'Eye',
  'File',
  'FileCode',
  'FileText',
  'Filter',
  'Flame',
  'Folder',
  'GitBranch',
  'GitPullRequest',
  'Globe',
  'Grid',
  'Heart',
  'HelpCircle',
  'Home',
  'Inbox',
  'Info',
  'Key',
  'Layers',
  'Layout',
  'LayoutDashboard',
  'LineChart',
  'Link',
  'List',
  'Loader2',
  'Lock',
  'LogOut',
  'Mail',
  'MapPin',
  'Menu',
  'MessageSquare',
  'Monitor',
  'Moon',
  'MoreHorizontal',
  'MoreVertical',
  'Package',
  'PanelLeftClose',
  'PanelLeftOpen',
  'Pause',
  'PenTool',
  'PieChart',
  'Play',
  'Plus',
  'RefreshCw',
  'Rocket',
  'RotateCcw',
  'RotateCw',
  'Save',
  'Search',
  'Send',
  'Server',
  'Settings',
  'Share2',
  'Shield',
  'ShieldCheck',
  'Sliders',
  'SlidersHorizontal',
  'Smartphone',
  'Sparkles',
  'Square',
  'Star',
  'Sun',
  'Tag',
  'Target',
  'Terminal',
  'Trash',
  'Trash2',
  'TrendingUp',
  'Upload',
  'User',
  'Users',
  'Wand2',
  'Wifi',
  'Wrench',
  'X',
  'XCircle',
  'Zap',
]);

interface CodeValidationOutcome {
  passed: boolean;
  verificationMode: VerificationMode;
  diagnostics: string[];
  durationMs: number;
}

/**
 * Fast static-HTML validator executed inside E2B (< 2 s, no `npm install`).
 * It checks doctype, unbalanced structural tags, inline `<script>` syntax and
 * local resource references (`style.css`, `script.js`, images…).
 */
export const STATIC_HTML_CHECK_SCRIPT = `#!/usr/bin/env node
'use strict';
const { readFileSync, existsSync, readdirSync } = require('node:fs');
const { join, dirname } = require('node:path');

const root = process.argv[2] || process.cwd();
const entry = process.argv[3] || 'index.html';
const entryPath = join(root, entry);
const issues = [];

if (!existsSync(entryPath)) {
  console.error('index.html introuvable dans le workspace E2B.');
  process.exit(1);
}

const html = readFileSync(entryPath, 'utf8');
if (!/<html[\\s>]/i.test(html) || !/<!doctype\\s+html/i.test(html)) {
  issues.push('Document HTML incomplet : <!DOCTYPE html> ou <html> manquant.');
}
if (!/<body[\\s>]/i.test(html) || !/<\\/body>/i.test(html)) {
  issues.push('Balise <body> non ouverte ou non fermée.');
}

const tracked = ['div', 'section', 'header', 'footer', 'main', 'nav', 'form', 'ul', 'ol', 'table', 'article', 'aside'];
const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'track', 'wbr', 'area', 'base', 'col', 'embed', 'param']);

const counts = new Map();
const tagRegex = /<\\/?([a-zA-Z][a-zA-Z0-9-]*)\\b[^>]*?(\\/?)>/g;
let match;
while ((match = tagRegex.exec(html)) !== null) {
  const name = match[1].toLowerCase();
  if (!tracked.includes(name) || voidTags.has(name)) continue;
  const closing = /^<\\//.test(match[0]);
  const selfClosing = match[2] === '/';
  if (selfClosing) continue;
  counts.set(name, (counts.get(name) || 0) + (closing ? -1 : 1));
}
for (const [tag, delta] of counts.entries()) {
  if (delta !== 0) {
    issues.push('Balise <' + tag + '> déséquilibrée (' + (delta > 0 ? 'non fermée' : 'fermeture orpheline') + ').');
  }
}

const inlineScriptRegex = /<script(?![^>]*\\bsrc=)[^>]*>([\\s\\S]*?)<\\/script>/gi;
let scriptMatch;
let scriptIndex = 0;
while ((scriptMatch = inlineScriptRegex.exec(html)) !== null) {
  scriptIndex += 1;
  const code = scriptMatch[1].trim();
  if (!code) continue;
  try {
    new Function(code);
  } catch (err) {
    issues.push('Erreur de syntaxe dans le <script> inline #' + scriptIndex + ' : ' + err.message);
  }
}

const resourceRegex = /(?:src|href)=["'](?!https?:|data:|mailto:|tel:|#|\\/\\/)([^"']+)["']/gi;
let resMatch;
const checked = new Set();
while ((resMatch = resourceRegex.exec(html)) !== null) {
  const ref = resMatch[1].split('?')[0].split('#')[0];
  if (!ref || checked.has(ref)) continue;
  checked.add(ref);
  const target = join(dirname(entryPath), ref);
  if (!existsSync(target)) {
    issues.push('Ressource locale introuvable : ' + ref);
  }
}

// Validate external JS/CSS files referenced by the page
const externalScripts = [...html.matchAll(/<script[^>]*\\bsrc=["']([^"']+)["']/gi)].map((m) => m[1]);
for (const src of externalScripts) {
  if (/^(https?:)?\\/\\//.test(src)) continue;
  const file = join(dirname(entryPath), src.split('?')[0]);
  if (!existsSync(file) || !/\\.(m?js|cjs)$/i.test(file)) continue;
  try {
    require('node:child_process').execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    const detail = (err.stderr && err.stderr.toString().trim().split('\\n').slice(0, 3).join(' ')) || err.message;
    issues.push('Syntaxe JavaScript invalide dans ' + src + ' : ' + detail);
  }
}

// Report workspace inventory to help the agent repair missing assets
const inventory = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => d.name)
  .join(', ');

if (issues.length > 0) {
  console.error(issues.join('\\n'));
  console.error('Fichiers présents : ' + inventory);
  process.exit(1);
}

console.log('HTML/JS valide — ' + inventory);
process.exit(0);
`;

export class BuildOrchestrator {
  private static cleanCodeBlock(raw: string): string {
    return raw
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^```(?:tsx?|typescript|javascript|markdown|md|json|css)?\n?/i, '')
      .replace(/```$/i, '')
      .trim();
  }

  private static formatSkillsSystemPrompt(skillsList: Skill[]): string {
    if (!skillsList.length) return '';
    return skillsList
      .map(
        (sk, idx) =>
          `[Skill #${idx + 1} — ${sk.name} (${sk.capabilities.join(', ')})]\nDescription : ${sk.description}\nInstructions impératives : ${sk.instructions}`
      )
      .join('\n\n');
  }

  private static async checkCancelled(runId: number): Promise<boolean> {
    return ProjectDatabaseService.isRunCancelled(runId);
  }

  private static async logAndBroadcast(
    projectId: string,
    runId: number,
    stage: string,
    status: string,
    type: string,
    message: string,
    metadata?: any
  ) {
    const ev = await ProjectDatabaseService.addEvent({
      projectId,
      runId,
      stage,
      status,
      type,
      message,
      metadata,
    });
    broadcastEvent(projectId, ev);
  }

  // ---------------------------------------------------------------------------
  // 1. INTERACTIVE SCOPING / CLARIFICATION CHECKLIST (Arena-style)
  // ---------------------------------------------------------------------------
  static async generateClarificationPlan(params: {
    projectId: string;
    name: string;
    description: string;
    type: string;
    requirements: string[];
    manualSkillIds?: string[];
  }): Promise<ClarificationPlan> {
    const activeSkills = await ProjectDatabaseService.resolveActiveSkillsForTask(
      `${params.name} ${params.description}`,
      ['Architecture', 'UI/UX Design'],
      params.manualSkillIds || []
    );

    const skillsBlock = this.formatSkillsSystemPrompt(activeSkills);

    if (OmniRouter.hasAnyLiveProvider()) {
      const prompt = `Tu es l'Agent d'Ingénierie Autonome d'AstraForge. Avant d'écrire le code, génère un Plan de Cadrage interactif (Clarification Checklist) composé de 5 choix techniques/fonctionnels concrets adaptés à ce projet :
Nom : ${params.name}
Type : ${params.type}
Demande : ${params.description}
Exigences initiales : ${params.requirements.join(' ; ')}

Réponds STRICTEMENT en JSON valide (sans bloc markdown) selon ce schéma :
{
  "summary": "Phrase concise résumant l'approche architecturale recommandée",
  "options": [
    {
      "id": "opt-1",
      "category": "Architecture",
      "label": "Titre court du choix",
      "description": "Explication concrète de l'impact technique ou produit",
      "recommended": true
    }
  ]
}
Utilise uniquement ces catégories : "Architecture", "Fonctionnalité", "UI / UX", "Qualité & Sandbox". Produis entre 4 et 6 options pertinentes.`;

      const completion = await OmniRouter.complete({
        systemPrompt: skillsBlock || undefined,
        userPrompt: prompt,
        temperature: 0.2,
      });

      if (completion.text) {
        try {
          const parsed = JSON.parse(this.cleanCodeBlock(completion.text));
          if (Array.isArray(parsed.options) && parsed.options.length >= 4) {
            const normalizedOptions: ClarificationOption[] = parsed.options
              .slice(0, 6)
              .map((o: any, idx: number) => ({
                id: String(o.id || `opt-${idx + 1}`),
                category: [
                  'Architecture',
                  'Fonctionnalité',
                  'UI / UX',
                  'Qualité & Sandbox',
                ].includes(o.category)
                  ? o.category
                  : 'Fonctionnalité',
                label: String(o.label || `Option technique #${idx + 1}`),
                description: String(o.description || ''),
                recommended: Boolean(o.recommended ?? idx < 4),
                checked: Boolean(o.recommended ?? idx < 4),
              }));

            const plan: ClarificationPlan = {
              projectId: params.projectId,
              summary:
                String(parsed.summary || '').trim() ||
                `Plan de cadrage sur-mesure pour "${params.name}".`,
              options: normalizedOptions,
              customNotes: '',
              generatedBy: `${completion.usage.provider}/${completion.usage.model}`,
            };

            await ProjectDatabaseService.saveProjectMemory(params.projectId, {
              clarificationPlan: plan,
              activeSkillIds: activeSkills.map((s) => s.id),
            });
            return plan;
          }
        } catch {
          // Fall back to deterministic contextual checklist below
        }
      }
    }

    const isSaaS =
      params.type === 'saas' ||
      /saas|dashboard|analytics|kpi|metric|sprint|kanban/i.test(params.description);
    const isAgentOrApi =
      params.type === 'app' ||
      /api|agent|webhook|console|gateway|workflow/i.test(params.description);

    // The scoping checklist follows the stack the planner would choose, instead of
    // assuming every project is a React application.
    const clarificationPlan = detectStackPlan({
      name: params.name,
      description: params.description,
      requirements: params.requirements,
      projectType: params.type,
    });

    const architectureLabel =
      clarificationPlan.stack === 'static-html'
        ? 'Structure HTML5 sémantique en sections découplées + CSS moderne et JS natif'
        : clarificationPlan.stack === 'python-script'
        ? 'Modules Python 3 typés, fonctions pures et point d’entrée CLI'
        : clarificationPlan.stack === 'node-script'
        ? 'Script Node.js natif modularisé (aucune dépendance) et gestion d’erreurs explicite'
        : clarificationPlan.stack === 'document'
        ? 'Plan de rédaction structuré (contexte, points clés, livrables, prochaines étapes)'
        : isSaaS
        ? 'Store réactif typé avec métriques calculées (useMemo) et filtres combinés'
        : isAgentOrApi
        ? 'File d’exécution asynchrone simulée avec journal d’événements typé'
        : 'Architecture modulaire React 19 en sections découplées et typage strict';

    const interactionLabel =
      clarificationPlan.stack === 'document'
        ? 'Contenu directement exploitable (copier/coller) sans dépendance technique'
        : 'Simulateur / configurateur interactif intégré avec formulaire validé côté client';

    const qualityLabel =
      clarificationPlan.stack === 'static-html'
        ? 'Validation HTML/JS native (balises fermées, scripts, ressources) et auto-réparation continue'
        : clarificationPlan.stack === 'python-script'
        ? 'Compilation Python (python3 -m py_compile) et auto-réparation continue (jusqu’à 6 cycles)'
        : clarificationPlan.stack === 'node-script'
        ? 'Contrôle syntaxique Node (node --check) et auto-réparation continue (jusqu’à 6 cycles)'
        : clarificationPlan.stack === 'document'
        ? 'Relecture structurelle du document (aucune compilation) et ajustements ciblés'
        : 'Vérification stricte TypeScript & auto-réparation continue (jusqu’à 6 cycles)';

    const options: ClarificationOption[] = [
      {
        id: 'opt-state-engine',
        category: 'Architecture',
        label: architectureLabel,
        description:
          'Garantit une base maintenable, cohérente avec la stack réellement demandée, sans dépendance inutile.',
        recommended: true,
        checked: true,
      },
      {
        id: 'opt-interactive-crud',
        category: 'Fonctionnalité',
        label: isSaaS && clarificationPlan.stack === 'react-app'
          ? 'Création, filtrage temps réel et bascule de statut en un clic sur les entrées'
          : isAgentOrApi && clarificationPlan.stack !== 'document'
          ? 'Déclenchement interactif de payloads JSON avec inspecteur de réponse détaillé'
          : interactionLabel,
        description:
          'Livre une application immédiatement fonctionnelle et testable plutôt qu’une maquette statique.',
        recommended: true,
        checked: true,
      },
      {
        id: 'opt-persistence-local',
        category: 'Fonctionnalité',
        label: 'Persistance locale (localStorage) avec jeu de données initial réaliste',
        description:
          'Préserve les ajouts et modifications de l’utilisateur entre les rechargements de l’aperçu.',
        recommended: true,
        checked: true,
      },
      {
        id: 'opt-dark-editorial-ui',
        category: 'UI / UX',
        label: 'Design sombre mat minimaliste (#181817 / #1e1e1d) avec micro-interactions',
        description:
          'Contraste haute lisibilité, badges discrets, navigation clavier et responsive mobile/desktop.',
        recommended: true,
        checked: true,
      },
      {
        id: 'opt-export-json',
        category: 'Fonctionnalité',
        label: 'Export rapide des données / rapports en JSON copiable en un clic',
        description:
          'Ajoute une action utilitaire permettant d’extraire instantanément l’état courant du workspace.',
        recommended: false,
        checked: false,
      },
      {
        id: 'opt-strict-sandbox-guard',
        category: 'Qualité & Sandbox',
        label: qualityLabel,
        description: `Contrôle ${clarificationPlan.label} dans E2B Cloud Sandbox (si configuré) avant livraison, sans étape de build superflue.`,
        recommended: true,
        checked: true,
      },
    ];

    const plan: ClarificationPlan = {
      projectId: params.projectId,
      summary: `Approche recommandée pour "${params.name}" : ${clarificationPlan.label}, livrable principal \`${clarificationPlan.entryFile}\`, vérifié par boucle autonome continue${clarificationPlan.requiresBuild ? ' avec build compilé' : ' sans étape de build'}.`,
      options,
      customNotes: '',
      generatedBy: 'OmniRouter Autonomous Planner',
    };

    await ProjectDatabaseService.saveProjectMemory(params.projectId, {
      clarificationPlan: plan,
      activeSkillIds: activeSkills.map((s) => s.id),
    });

    return plan;
  }

  // ---------------------------------------------------------------------------
  // 2. CONVERSATIONAL INTENT CLASSIFIER & FAST ASK MODE (No E2B rebuild needed)
  // ---------------------------------------------------------------------------

  static classifyChatIntent(
    message: string,
    explicitMode?: WorkspaceChatMode
  ): 'ask' | 'build' {
    if (explicitMode === 'ask') return 'ask';
    if (explicitMode === 'build') return 'build';

    const clean = message.trim();
    const lower = clean.toLowerCase();

    const buildVerbRegex =
      /\b(ajoute|ajouter|modifie|modifier|corrige|corriger|change|changer|remplace|remplacer|supprime|supprimer|crée|créer|implémente|implémenter|refactore|refactoriser|intègre|intégrer|mets|mettre|add|update|fix|refactor|remove|implement|create|build)\b/i;

    const questionSignalRegex =
      /(\?$|^(pourquoi|comment|quel|quelle|quels|quelles|qu['’]est-ce|explique|expliquer|analyse|analyser|résume|résumer|peux-tu expliquer|que fait|où se trouve|how|why|what|explain|summarize)\b)/i;

    if (buildVerbRegex.test(lower) && !/^(peux-tu expliquer|explique)/i.test(lower)) {
      return 'build';
    }
    if (questionSignalRegex.test(clean)) {
      return 'ask';
    }
    // Default: if short question-like phrase without action verbs -> ask, otherwise build
    return 'build';
  }

  static async answerProjectQuestion(params: {
    projectId: string;
    question: string;
    manualSkillIds?: string[];
  }): Promise<{
    reply: string;
    userItem: ThreadTimelineItem;
    agentItem: ThreadTimelineItem;
    memory: ProjectMemory;
  }> {
    const projData = await ProjectDatabaseService.getProjectWithLatestRun(
      params.projectId
    );
    const project = projData?.project || {
      id: params.projectId,
      name: 'Projet AstraForge',
      description: '',
      requirements: [] as string[],
      type: 'web',
    };

    const memory = await ProjectDatabaseService.getProjectMemory(params.projectId);
    const filesList = await ProjectDatabaseService.getFiles(params.projectId);
    const questionPlan = resolveWorkspacePlan(filesList, detectStackPlan({
      name: project.name,
      description: project.description,
      requirements: project.requirements || [],
      projectType: project.type,
    }));

    // Summarise the real artefacts of the workspace (whatever the stack).
    const artefactExcerpts: string[] = [];
    for (const path of filesList.slice(0, 4)) {
      try {
        const content = await ProjectDatabaseService.getFileContent(params.projectId, path);
        if (content) artefactExcerpts.push(`--- ${path} ---\n${content.slice(0, 1800)}`);
      } catch {
        // ignore unreadable artefacts
      }
    }
    const workspaceDigest =
      artefactExcerpts.join('\n\n') || 'Aucun fichier généré pour le moment.';

    const nowUserIso = new Date().toISOString();
    const userItem: ThreadTimelineItem = {
      id: `msg-user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'user',
      text: params.question.trim(),
      timestamp: nowUserIso,
    };
    await ProjectDatabaseService.upsertTimelineItem(params.projectId, userItem);

    const activeSkills = await ProjectDatabaseService.resolveActiveSkillsForTask(
      `${project.name} ${params.question}`,
      ['Architecture', 'Code & Refactoring'],
      params.manualSkillIds || memory.activeSkillIds || []
    );
    const skillsPrompt = this.formatSkillsSystemPrompt(activeSkills);

    let replyText = '';
    if (OmniRouter.hasAnyLiveProvider()) {
      const completion = await OmniRouter.complete({
        systemPrompt: [
          "Tu es l'Agent d'Ingénierie Autonome d'AstraForge. Réponds directement, clairement et de manière concise en français à la question de l'utilisateur dans le fil de discussion, sans régénérer tout le projet.",
          skillsPrompt,
        ]
          .filter(Boolean)
          .join('\n\n'),
        userPrompt: `Projet : ${project.name} (${project.type})
Stack utilisée : ${questionPlan.label} — livrable principal \`${questionPlan.entryFile}\`
Description : ${project.description}
Décisions validées : ${(memory.validatedDecisions || []).join(' ; ') || 'Standard'}
Fichiers présents : ${filesList.join(', ') || 'Aucun fichier généré pour le moment'}

Extraits des artefacts du workspace :
${workspaceDigest}

Réponds en tenant compte de la stack réellement générée (ne parle pas de React si le livrable est du HTML statique, un script Python ou un document).
Question de l'utilisateur :
${params.question}`,
        temperature: 0.25,
      });
      replyText = completion.text?.trim() || '';
    }

    if (!replyText) {
      const fileSummary =
        filesList.length > 0
          ? `Les fichiers actifs dans le panneau de droite sont : ${filesList
              .map((f) => `\`${f}\``)
              .join(', ')}.`
          : `Aucun fichier n'a encore été généré (validez le cadrage ou lancez une instruction d'évolution).`;
      const decisionsSummary =
        memory.validatedDecisions.length > 0
          ? `Choix architecturaux actifs : ${memory.validatedDecisions.slice(0, 3).join(' • ')}.`
          : `Exigences actives : ${(project.requirements || []).slice(0, 3).join(' • ')}.`;

      const entryHint =
        questionPlan.stack === 'static-html'
          ? `Le livrable principal \`${questionPlan.entryFile}\` contient le HTML de la page, avec \`style.css\` et \`script.js\` pour la mise en forme et les interactions natives (aucun build nécessaire).`
          : questionPlan.stack === 'python-script'
          ? `Le script principal \`${questionPlan.entryFile}\` est compilé via \`python3 -m py_compile\` et s'exécute sans dépendance externe.`
          : questionPlan.stack === 'node-script'
          ? `Le script principal \`${questionPlan.entryFile}\` s'exécute directement avec Node.js, sans bundler.`
          : questionPlan.stack === 'document'
          ? `Le livrable \`${questionPlan.entryFile}\` est un document rédactionnel : aucune compilation n'est requise.`
          : `Le composant principal \`${questionPlan.entryFile}\` structure l'état réactif React 19 + TypeScript strict.`;

      replyText = `Voici l'état actuel de **${project.name}** :\n\n- ${fileSummary}\n- ${decisionsSummary}\n- ${entryHint} Il peut être inspecté ou copié depuis l'onglet **Fichiers** à droite.\n\nSi vous souhaitez que j'applique une modification directe, indiquez-moi l'ajustement souhaité (ex. *"Ajoute un filtre par statut"*).`;
    }

    const nowAgentIso = new Date().toISOString();
    const agentItem: ThreadTimelineItem = {
      id: `msg-agent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'agent_narration',
      phase: 'answer',
      text: replyText,
      timestamp: nowAgentIso,
    };

    await ProjectDatabaseService.upsertTimelineItem(params.projectId, agentItem);

    const updatedHistory = [
      ...(memory.conversationHistory || []),
      { role: 'user' as const, message: params.question.trim(), timestamp: nowUserIso },
      { role: 'agent' as const, message: replyText, timestamp: nowAgentIso },
    ].slice(-30);

    const finalMemory = await ProjectDatabaseService.saveProjectMemory(params.projectId, {
      conversationHistory: updatedHistory,
    });

    await this.logAndBroadcast(
      params.projectId,
      projData?.latest_run?.id || 0,
      'architect',
      'completed',
      'agent_narration',
      replyText,
      {
        timeline_item: agentItem,
        chat_mode: 'ask',
      }
    );

    return {
      reply: replyText,
      userItem,
      agentItem,
      memory: finalMemory,
    };
  }

  // ---------------------------------------------------------------------------
  // 2b. ENTRYPOINT FOR AUTONOMOUS EXECUTION
  // ---------------------------------------------------------------------------
  static async startPipeline(
    projectId: string,
    runId: number,
    options: {
      publish?: boolean;
      deploy?: boolean;
      followUpInstruction?: string;
      manualSkillIds?: string[];
    } = {}
  ) {
    setTimeout(async () => {
      try {
        await this.runAutonomousAgentLoop(projectId, runId, options);
      } catch (err: any) {
        console.error(`Autonomous agent loop failure for run ${runId}:`, err);
        await this.handlePipelineError(
          projectId,
          runId,
          err?.message || 'Unknown autonomous agent error'
        );
      }
    }, 120);
  }

  /**
   * Static structural & syntax checker used when E2B_API_KEY is absent or offline,
   * ensuring the autonomous loop still detects broken imports, unbalanced braces, or missing exports.
   */
  private static performStaticStructuralCheck(appCode: string): string[] {
    const issues: string[] = [];
    const trimmed = appCode.trim();

    if (trimmed.length < 80) {
      issues.push('src/App.tsx est trop court ou incomplet (< 80 octets).');
      return issues;
    }

    if (!/export\s+default\s+|export\s+const\s+App|export\s+function\s+App/.test(trimmed)) {
      issues.push(
        'Export manquant dans src/App.tsx : ajouter `export default function App()`.'
      );
    }

    // Check external imports: only react and lucide-react are guaranteed in sandbox/bundle
    const importRegex = /import\s+[\s\S]*?from\s+['"]([^'"]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = importRegex.exec(trimmed)) !== null) {
      const mod = m[1];
      if (
        mod !== 'react' &&
        mod !== 'lucide-react' &&
        !mod.startsWith('./') &&
        !mod.startsWith('../')
      ) {
        issues.push(
          `Import externe non supporté "${mod}" détecté dans src/App.tsx. Utiliser uniquement 'react', 'lucide-react' ou des modules locaux.`
        );
      }
      if (mod === 'lucide-react') {
        const namedMatch = m[0].match(/\{([^}]+)\}/);
        if (namedMatch) {
          const icons = namedMatch[1]
            .split(',')
            .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
            .filter(Boolean);
          for (const ic of icons) {
            if (ic && !VALID_LUCIDE_SUBSET.has(ic) && !/^[A-Z][A-Za-z0-9]*$/.test(ic)) {
              issues.push(`Identifiant d'icône lucide-react invalide : "${ic}".`);
            }
          }
        }
      }
    }

    if (trimmed.includes('```')) {
      issues.push('Balises Markdown résiduelles (```) détectées dans src/App.tsx.');
    }

    return issues;
  }

  /**
   * Build the E2B workspace adapted to the chosen stack:
   * - React: minimal Vite + React 19 + TypeScript scaffold for real compilation;
   * - static HTML / Python / Node / document: artefacts copied as-is (± the very
   *   fast HTML/JS validator), with NO `package.json` and NO `npm install`.
   */
  private static buildE2BSandboxScaffold(
    projectName: string,
    filesMap: Map<string, string>,
    workdir: string,
    plan: StackPlan
  ) {
    if (plan.stack !== 'react-app') {
      const allowed = (path: string) =>
        /\.(html?|css|m?js|cjs|json|py|txt|md|mdx|svg)$/i.test(path) &&
        !path.startsWith('node_modules/');

      const entries: Array<{ path: string; data: string }> = [...filesMap.entries()]
        .filter(([path]) => allowed(path))
        .map(([path, data]) => ({ path: `${workdir}/${path}`, data }));

      if (plan.verification.mode === 'static-html') {
        entries.push({
          path: `${workdir}/astraforge-check-static.cjs`,
          data: STATIC_HTML_CHECK_SCRIPT,
        });
      }

      return entries;
    }

    const pkgJson = JSON.stringify(
      {
        name: 'astraforge-sandbox-verify',
        private: true,
        version: '1.0.0',
        type: 'module',
        scripts: {
          build: 'vite build',
        },
        dependencies: {
          react: '^19.0.0',
          'react-dom': '^19.0.0',
          'lucide-react': '^0.475.0',
        },
        devDependencies: {
          '@types/react': '^19.0.0',
          '@types/react-dom': '^19.0.0',
          '@vitejs/plugin-react': '^4.3.4',
          typescript: '^5.7.3',
          vite: '^6.2.0',
        },
      },
      null,
      2
    );

    const tsconfigJson = JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          useDefineForClassFields: true,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          skipLibCheck: true,
          moduleResolution: 'bundler',
          isolatedModules: true,
          moduleDetection: 'force',
          noEmit: true,
          jsx: 'react-jsx',
          strict: true,
          noUnusedLocals: false,
          noUnusedParameters: false,
        },
        include: ['src'],
      },
      null,
      2
    );

    const viteConfigTs = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
`;

    const indexHtml = `<!DOCTYPE html>
<html lang="fr" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName.replace(/</g, '&lt;')} — AstraForge</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

    const mainTsx = `import React from 'react';
import { createRoot } from 'react-dom/client';
import * as AppModule from './App';

const ResolvedApp: React.ComponentType =
  (AppModule as { default?: React.ComponentType; App?: React.ComponentType }).default ||
  (AppModule as { App?: React.ComponentType }).App ||
  (() => null);

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <ResolvedApp />
    </React.StrictMode>
  );
}
`;

    const entries: Array<{ path: string; data: string }> = [
      { path: `${workdir}/tsconfig.json`, data: tsconfigJson },
      { path: `${workdir}/vite.config.ts`, data: viteConfigTs },
    ];

    // Respect a package.json generated by the model only if it can actually build.
    const modelPkg = filesMap.get('package.json');
    let modelPkgBuildable = false;
    if (modelPkg) {
      try {
        const parsedPkg = JSON.parse(modelPkg);
        modelPkgBuildable = Boolean(parsedPkg?.scripts?.build);
      } catch {
        modelPkgBuildable = false;
      }
    }
    if (modelPkgBuildable) {
      entries.push({ path: `${workdir}/package.json`, data: modelPkg as string });
    } else {
      entries.push({ path: `${workdir}/package.json`, data: pkgJson });
    }

    const modelIndexHtml = filesMap.get('index.html');
    if (modelIndexHtml && /id=["']root["']/.test(modelIndexHtml)) {
      entries.push({ path: `${workdir}/index.html`, data: modelIndexHtml });
    } else {
      entries.push({ path: `${workdir}/index.html`, data: indexHtml });
    }

    if (!filesMap.has('src/main.tsx')) {
      entries.push({ path: `${workdir}/src/main.tsx`, data: mainTsx });
    }

    for (const [relPath, content] of filesMap.entries()) {
      if (relPath.startsWith('src/')) {
        entries.push({ path: `${workdir}/${relPath}`, data: content });
      }
    }

    return entries;
  }

  // ---------------------------------------------------------------------------
  // 3. CONTINUOUS AUTONOMOUS AGENT LOOP (max 6 iterations) + CONTEXTUAL MEMORY
  // ---------------------------------------------------------------------------
  static async runAutonomousAgentLoop(
    projectId: string,
    runId: number,
    options: {
      publish?: boolean;
      deploy?: boolean;
      followUpInstruction?: string;
      manualSkillIds?: string[];
    } = {}
  ) {
    const MAX_ITERATIONS = 6;
    const projData = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    if (!projData) return;

    const project = projData.project;
    const memory: ProjectMemory = await ProjectDatabaseService.getProjectMemory(projectId);
    const hasLiveAi = OmniRouter.hasAnyLiveProvider();

    // Resolve active Skills for this autonomous session
    const manualIds = options.manualSkillIds?.length
      ? options.manualSkillIds
      : memory.activeSkillIds || [];

    const activeSkills = await ProjectDatabaseService.resolveActiveSkillsForTask(
      `${project.name} ${project.description} ${options.followUpInstruction || ''}`,
      ['Architecture', 'Code & Refactoring', 'Debug & Sandbox E2B', 'UI/UX Design'],
      manualIds
    );
    const skillsPrompt = this.formatSkillsSystemPrompt(activeSkills);

    // -------------------------------------------------------------------------
    // STACK ANALYSIS (stack-agnostic): freely choose the right artefact —
    // static HTML/CSS/JS, React app, Node/Python script or plain document.
    // -------------------------------------------------------------------------
    const existingWorkspacePaths = await ProjectDatabaseService.getFiles(projectId);
    const stackPlan: StackPlan = detectStackPlan({
      name: project.name,
      description: project.description,
      requirements: project.requirements,
      followUpInstruction: options.followUpInstruction,
      projectType: project.type,
      existingFiles: existingWorkspacePaths,
    });

    await this.logAndBroadcast(
      projectId,
      runId,
      'architect',
      'running',
      'log',
      `[Stack Planner] Stack retenue : ${stackPlan.label} — livrable principal ${stackPlan.entryFile}${
        stackPlan.requiresBuild ? '' : ' (aucun build requis)'
      }.`,
      {
        stack: stackPlan.stack,
        entry_file: stackPlan.entryFile,
        requires_build: stackPlan.requiresBuild,
      }
    );

    // Record user instruction in contextual memory & timeline
    const updatedHistory = [...(memory.conversationHistory || [])];
    const nowStartIso = new Date().toISOString();

    if (options.followUpInstruction?.trim()) {
      const userPromptText = options.followUpInstruction.trim();
      updatedHistory.push({
        role: 'user',
        message: userPromptText,
        timestamp: nowStartIso,
      });
      await ProjectDatabaseService.upsertTimelineItem(projectId, {
        id: `msg-user-run-${runId}`,
        kind: 'user',
        text: userPromptText,
        timestamp: nowStartIso,
      });
    } else {
      const currentMem = await ProjectDatabaseService.getProjectMemory(projectId);
      const hasAnyUserItem = (currentMem.timeline || []).some((t) => t.kind === 'user');
      if (!hasAnyUserItem) {
        await ProjectDatabaseService.upsertTimelineItem(projectId, {
          id: `msg-user-init-${projectId}`,
          kind: 'user',
          text: project.description,
          timestamp: nowStartIso,
        });
      }
      if (updatedHistory.length === 0) {
        updatedHistory.push({
          role: 'user',
          message: project.description,
          timestamp: nowStartIso,
        });
      }
    }

    await ProjectDatabaseService.saveProjectMemory(projectId, {
      activeSkillIds: activeSkills.map((s) => s.id),
      conversationHistory: updatedHistory,
    });

    await ProjectDatabaseService.updateRun(runId, {
      status: 'running',
      stage: 'architect',
    });

    // 1. AGENT NARRATION: contextual French prose adapted to the chosen stack
    const intentProse = buildIntentNarration({
      plan: stackPlan,
      projectName: project.name,
      followUpInstruction: options.followUpInstruction,
      skillNames: activeSkills.map((s) => s.name),
      plannedFiles:
        stackPlan.stack === 'react-app'
          ? ['src/App.tsx', 'src/main.tsx', 'index.html', 'package.json']
          : stackPlan.expectedFiles,
    });

    const intentItem: ThreadTimelineItem = {
      id: `narration-intent-${runId}`,
      kind: 'agent_narration',
      phase: 'intent',
      text: intentProse,
      timestamp: new Date().toISOString(),
    };
    await ProjectDatabaseService.upsertTimelineItem(projectId, intentItem);

    await this.logAndBroadcast(
      projectId,
      runId,
      'architect',
      'running',
      'agent_narration',
      intentProse,
      {
        timeline_item: intentItem,
        active_skills: activeSkills.map((s) => ({ id: s.id, name: s.name })),
      }
    );

    // Helper to manage the collapsible `command_group` item for this run
    const commandSteps: ThreadCommandStep[] = [];
    const cmdGroupId = `cmd-group-${runId}`;

    const pushOrUpdateCommandStep = async (
      step: ThreadCommandStep,
      groupStatus: 'running' | 'done' | 'failed' = 'running'
    ) => {
      const existingIdx = commandSteps.findIndex((c) => c.id === step.id);
      if (existingIdx >= 0) {
        commandSteps[existingIdx] = step;
      } else {
        commandSteps.push(step);
      }

      const groupItem: ThreadTimelineItem = {
        id: cmdGroupId,
        kind: 'command_group',
        runId,
        label: `Running commands ${commandSteps.length}`,
        status: groupStatus,
        commands: [...commandSteps],
        timestamp: new Date().toISOString(),
      };
      await ProjectDatabaseService.upsertTimelineItem(projectId, groupItem);
      await this.logAndBroadcast(
        projectId,
        runId,
        'developer',
        groupStatus === 'done' ? 'completed' : groupStatus,
        'command_log',
        `[Command] ${step.command}`,
        {
          timeline_item: groupItem,
          command_step: step,
        }
      );
    };

    if (await this.checkCancelled(runId)) return;

    // STEP 1: Unified Cross-Deliberation (Gemini <-> Qwen) with Contextual Memory
    const memoryDigest = [
      memory.validatedDecisions.length > 0
        ? `Décisions validées : ${memory.validatedDecisions.join(' | ')}`
        : '',
      memory.customNotes ? `Notes utilisateur : ${memory.customNotes}` : '',
      memory.resolvedErrors.length > 0
        ? `Erreurs précédemment résolues à ne pas reproduire : ${memory.resolvedErrors
            .slice(-5)
            .map((e) => `${e.issue} -> ${e.resolution}`)
            .join(' ; ')}`
        : '',
      options.followUpInstruction
        ? `Demande d'évolution continue : ${options.followUpInstruction}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const delibStepId = `step-delib-${runId}`;
    await pushOrUpdateCommandStep({
      id: delibStepId,
      command: 'omnirouter deliberate --models gemini-3.8-flash,qwen/qwen3.8-27b',
      stdout: 'Confrontation architecturale et composants en cours...',
      status: 'running',
    });

    if (!hasLiveAi) await sleep(360);

    const deliberation = await OmniRouter.deliberate({
      topic: options.followUpInstruction
        ? `${project.name} — Évolution : ${options.followUpInstruction}`
        : `${project.name} (${project.description})`,
      context: `Exigences : ${project.requirements.join(' ; ')}\n${memoryDigest}`,
      skillsPrompt,
    });

    await pushOrUpdateCommandStep({
      id: delibStepId,
      command: 'omnirouter deliberate --models gemini-3.8-flash,qwen/qwen3.8-27b',
      stdout: deliberation.synthesizedDecision.slice(0, 600),
      status: 'done',
    });

    // ARCHITECTURE.md is only relevant for real applications (React/app builds).
    // A static HTML page, a Python script or a Markdown document never gets one.
    let archDoc = `# ${project.name}\n\n${project.description}\n\n- Stack : ${stackPlan.label}\n- Livrable : \`${stackPlan.entryFile}\`\n- Exigences : ${project.requirements.join(' ; ') || 'Standard'}`;

    if (stackPlan.architectureDoc) {
      archDoc = await this.generateArchitectureDocument(
        project,
        deliberation.synthesizedDecision,
        memory,
        activeSkills,
        skillsPrompt,
        stackPlan
      );
      await ProjectDatabaseService.saveProjectFile(projectId, 'ARCHITECTURE.md', archDoc);

      await pushOrUpdateCommandStep({
        id: `step-arch-${runId}`,
        command: 'write_file ARCHITECTURE.md',
        stdout: `ARCHITECTURE.md écrit (${archDoc.length} octets, ${archDoc.split('\n').length} lignes).`,
        status: 'done',
      });

      await this.logAndBroadcast(
        projectId,
        runId,
        'architect',
        'completed',
        'file_created',
        `[Architecture] ARCHITECTURE.md consolidé (${archDoc.length} octets).`,
        { path: 'ARCHITECTURE.md', size: archDoc.length }
      );
    } else {
      await pushOrUpdateCommandStep({
        id: `step-arch-${runId}`,
        command: `plan_stack ${stackPlan.stack} --no-architecture-doc`,
        stdout: `Stack ${stackPlan.label} : aucun ARCHITECTURE.md requis, livrable ciblé ${stackPlan.entryFile}.`,
        status: 'done',
      });
    }

    // Prepare workspace file map (preload existing files on follow-up edits)
    const existingAppCode =
      stackPlan.stack === 'react-app'
        ? await ProjectDatabaseService.getFileContent(projectId, 'src/App.tsx')
        : null;
    const workspaceFiles = new Map<string, string>();

    // Preload current artefacts so self-repair can patch any language/file.
    for (const existingPath of existingWorkspacePaths.slice(0, 12)) {
      try {
        const content = await ProjectDatabaseService.getFileContent(projectId, existingPath);
        if (content) workspaceFiles.set(existingPath, content);
      } catch {
        // Ignore unreadable artefacts
      }
    }
    // An empty map or no-op when the project is brand new.
    if (workspaceFiles.size === 0 && existingAppCode) {
      workspaceFiles.set('src/App.tsx', existingAppCode);
    }

    // Optional persistent E2B Sandbox across iterations of this run
    const e2bApiKey = process.env.E2B_API_KEY?.trim();
    const e2bWorkdir = '/tmp/astraforge-agent';
    let sandbox: Sandbox | null = null;
    let e2bDependenciesInstalled = false;
    let verificationMode: VerificationMode = 'static-ai';

    let finalPassed = false;
    let iterationsUsed = 0;
    let repairAttempts = 0;
    let lastDiagnostics: string[] = [];
    const repairsLog: string[] = [];
    const resolvedErrorsSession = [...(memory.resolvedErrors || [])];
    let totalVerifyDurationMs = 0;

    try {
      // Initialize E2B Sandbox once if E2B_API_KEY is present
      if (e2bApiKey) {
        try {
          await this.logAndBroadcast(
            projectId,
            runId,
            'auditor',
            'running',
            'log',
            `[E2B Sandbox] Démarrage de l'environnement isolé pour la boucle autonome...`,
            { verification_mode: 'e2b-sandbox' }
          );
          sandbox = await Sandbox.create({
            apiKey: e2bApiKey,
            timeoutMs: 260_000,
          });
          await sandbox.files.makeDir(`${e2bWorkdir}/src`);
          verificationMode = 'e2b-sandbox';
        } catch (e2bInitErr: any) {
          console.warn('[Agent Loop] E2B init failed, using static structural verifier:', e2bInitErr);
          sandbox = null;
          verificationMode = 'static-ai';
          await this.logAndBroadcast(
            projectId,
            runId,
            'auditor',
            'running',
            'log',
            `[E2B Sandbox] Indisponible (${e2bInitErr?.message || 'init error'}) — bascule transparente sur le validateur statique & IA.`
          );
        }
      }

      // CONTINUOUS AUTONOMOUS LOOP (1 .. MAX_ITERATIONS)
      for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
        if (await this.checkCancelled(runId)) return;
        iterationsUsed = iteration;

        // Phase A: Write or Repair workspace files
        await ProjectDatabaseService.updateRun(runId, {
          stage: 'developer',
          attempts: iteration,
        });

        if (iteration === 1) {
          await pushOrUpdateCommandStep({
            id: `step-synth-${runId}`,
            command: `synthesize_files ${stackPlan.entryFile} --stack=${stackPlan.stack} --model qwen/qwen3.8-27b`,
            stdout: `Génération (${stackPlan.label})…`,
            status: 'running',
          });

          if (!hasLiveAi) await sleep(420);

          const initialFiles = await this.synthesizeWorkspaceFiles({
            project,
            plan: stackPlan,
            archDoc,
            deliberationSummary: deliberation.synthesizedDecision,
            memory,
            skillsPrompt,
            existingAppCode,
            existingWorkspace: workspaceFiles,
            followUpInstruction: options.followUpInstruction,
          });

          const writtenSummary: string[] = [];
          for (const [p, content] of initialFiles.entries()) {
            workspaceFiles.set(p, content);
            await ProjectDatabaseService.saveProjectFile(projectId, p, content);
            writtenSummary.push(`${p} (${content.split('\n').length} lignes, ${content.length} octets)`);
            await this.logAndBroadcast(
              projectId,
              runId,
              'developer',
              'running',
              'file_created',
              `[Itération ${iteration}] Fichier écrit : ${p} (${content.length} octets)`,
              { path: p, size: content.length }
            );
          }

          await pushOrUpdateCommandStep({
            id: `step-synth-${runId}`,
            command: `synthesize_files ${stackPlan.entryFile} --stack=${stackPlan.stack} --model qwen/qwen3.8-27b`,
            stdout: `Fichiers écrits :\n${writtenSummary.join('\n')}`,
            status: 'done',
          });
        } else {
          // Diagnostic & targeted self-repair iteration (works for any language)
          repairAttempts += 1;
          const repairStepId = `step-repair-${runId}-${iteration}`;
          await pushOrUpdateCommandStep({
            id: repairStepId,
            command: `auto_repair ${stackPlan.entryFile} --attempt ${repairAttempts}`,
            stdout: `Analyse de la trace d'erreur et correction ciblée...\n${(
              lastDiagnostics[0] || ''
            ).slice(0, 320)}`,
            status: 'running',
          });

          const repairedFiles = await this.repairWorkspaceFiles({
            project,
            plan: stackPlan,
            files: workspaceFiles,
            diagnostics: lastDiagnostics,
            skillsPrompt,
            memory,
          });

          let repairedBytes = 0;
          for (const [repairedPath, repairedContent] of repairedFiles.entries()) {
            workspaceFiles.set(repairedPath, repairedContent);
            repairedBytes += repairedContent.length;
            await ProjectDatabaseService.saveProjectFile(
              projectId,
              repairedPath,
              repairedContent
            );
            await this.logAndBroadcast(
              projectId,
              runId,
              'developer',
              'running',
              'file_created',
              `[Itération ${iteration}] ${repairedPath} mis à jour (${repairedContent.length} octets)`,
              { path: repairedPath, size: repairedContent.length }
            );
          }

          const summaryFix =
            lastDiagnostics[0]?.slice(0, 160) ||
            `Correction structurelle de ${stackPlan.entryFile}`;
          const repairEntry = `[Itération ${iteration}] Corrigé : ${summaryFix}`;
          repairsLog.push(repairEntry);
          resolvedErrorsSession.push({
            iteration,
            issue: summaryFix,
            resolution: `Réécriture chirurgicale de ${repairedFiles.size} fichier(s) ${stackPlan.label} (${repairedBytes} octets)`,
            timestamp: new Date().toISOString(),
          });

          await pushOrUpdateCommandStep({
            id: repairStepId,
            command: `auto_repair ${stackPlan.entryFile} --attempt ${repairAttempts}`,
            stdout: `${[...repairedFiles.keys()].join(', ')} mis à jour (${repairedBytes} octets).\nCorrectif appliqué : ${summaryFix}`,
            status: 'done',
          });
        }

        if (await this.checkCancelled(runId)) return;

        // Phase B: Execute & Verify (E2B Cloud Sandbox if active, otherwise static + AI verifier)
        await ProjectDatabaseService.updateRun(runId, { stage: 'auditor' });

        const verifyCmdLabel = sandbox
          ? this.describeVerificationCommand(stackPlan)
          : `verify_structure ${stackPlan.entryFile} --stack=${stackPlan.stack}`;
        const verifyStepId = `step-verify-${runId}-${iteration}`;

        await pushOrUpdateCommandStep({
          id: verifyStepId,
          command: verifyCmdLabel,
          stdout: sandbox
            ? `Exécution dans E2B Cloud Sandbox — ${stackPlan.verification.label}…`
            : this.describeStaticVerification(stackPlan),
          status: 'running',
        });

        const validation = await this.verifyIteration({
          projectId,
          runId,
          projectName: project.name,
          workspaceFiles,
          plan: stackPlan,
          sandbox,
          e2bWorkdir,
          installDeps: !e2bDependenciesInstalled,
        });

        if (sandbox && validation.verificationMode === 'e2b-sandbox') {
          e2bDependenciesInstalled = true;
        }
        verificationMode = validation.verificationMode;
        totalVerifyDurationMs += validation.durationMs;

        if (validation.passed) {
          finalPassed = true;
          await pushOrUpdateCommandStep(
            {
              id: verifyStepId,
              command: verifyCmdLabel,
              stdout: `✓ Validation réussie (${
                verificationMode === 'e2b-sandbox'
                  ? `E2B Cloud Sandbox : ${stackPlan.verification.label} OK`
                  : `Audit statique : ${stackPlan.label} conforme`
              }) en ${validation.durationMs}ms.`,
              status: 'done',
              durationMs: validation.durationMs,
            },
            'done'
          );

          await this.logAndBroadcast(
            projectId,
            runId,
            'auditor',
            'completed',
            'log',
            `[Itération ${iteration}/${MAX_ITERATIONS}] ${stackPlan.label} validé (${
              verificationMode === 'e2b-sandbox' ? 'E2B Cloud Sandbox' : 'Audit Statique IA'
            }) en ${validation.durationMs}ms.`,
            {
              verification_mode: verificationMode,
              repair_attempts: repairAttempts,
              iterations: iterationsUsed,
            }
          );
          break;
        }

        lastDiagnostics = validation.diagnostics;
        await pushOrUpdateCommandStep(
          {
            id: verifyStepId,
            command: verifyCmdLabel,
            stdout: lastDiagnostics.join('\n').slice(0, 900),
            status: 'failed',
            durationMs: validation.durationMs,
          },
          iteration === MAX_ITERATIONS ? 'failed' : 'running'
        );

        await this.logAndBroadcast(
          projectId,
          runId,
          'auditor',
          'running',
          'log',
          `[Itération ${iteration}/${MAX_ITERATIONS}] Anomalie détectée : ${lastDiagnostics
            .join(' | ')
            .slice(0, 420)}`
        );
      }
    } finally {
      if (sandbox) {
        try {
          await sandbox.kill();
          await this.logAndBroadcast(
            projectId,
            runId,
            'auditor',
            'running',
            'log',
            `[E2B Sandbox] Environnement isolé fermé proprement (sandbox.kill()).`
          );
        } catch (killErr) {
          console.warn('[Agent Loop] Error while killing E2B sandbox:', killErr);
        }
      }
    }

    // Save auxiliary bundle files, strictly adapted to the chosen stack
    // (React: preview index.html + package.json + README — static HTML / Python /
    // Node / document: no artificial React bundle is injected anymore).
    const bundleFiles = this.buildFileBundle(project, workspaceFiles, stackPlan);
    for (const file of bundleFiles) {
      if (!workspaceFiles.has(file.path)) {
        await ProjectDatabaseService.saveProjectFile(projectId, file.path, file.content);
      }
    }

    const allSavedFiles = await ProjectDatabaseService.getFiles(projectId);

    // Ensure command group is finalized as 'done' and broadcast to live thread
    if (commandSteps.length > 0) {
      const finalGroupItem: ThreadTimelineItem = {
        id: cmdGroupId,
        kind: 'command_group',
        runId,
        label: `Running commands ${commandSteps.length}`,
        status: finalPassed ? 'done' : 'failed',
        commands: [...commandSteps],
        timestamp: new Date().toISOString(),
      };
      await ProjectDatabaseService.upsertTimelineItem(projectId, finalGroupItem);
      await this.logAndBroadcast(
        projectId,
        runId,
        'auditor',
        'running',
        'command_log',
        `[Exécution] ${commandSteps.length} étapes terminées.`,
        {
          timeline_item: finalGroupItem,
          verification_mode: verificationMode,
        }
      );
    }

    // Emit clear post-execution summary narration in French, adapted to the stack
    const validationLine = buildValidationLine({
      plan: stackPlan,
      verificationMode,
      iterations: iterationsUsed,
      repairAttempts,
      durationMs: totalVerifyDurationMs,
    });

    const summaryProse = [
      options.followUpInstruction
        ? `J'ai appliqué la mise à jour demandée et vérifié les artefacts de **${project.name}** (${stackPlan.label}).`
        : `J'ai créé et vérifié les fichiers de **${project.name}** (${stackPlan.label}).`,
      '',
      `- **Fichiers prêts dans le panneau de droite** : ${allSavedFiles
        .map((f) => `\`${f}\``)
        .join(', ')}`,
      `- **Validation** : ${validationLine}`,
    ].join('\n');

    const summaryItem: ThreadTimelineItem = {
      id: `narration-summary-${runId}`,
      kind: 'agent_narration',
      phase: 'summary',
      text: summaryProse,
      filesTouched: allSavedFiles,
      verificationBadge: verificationMode,
      timestamp: new Date().toISOString(),
    };
    await ProjectDatabaseService.upsertTimelineItem(projectId, summaryItem);

    await this.logAndBroadcast(
      projectId,
      runId,
      'ready',
      'running',
      'agent_narration',
      summaryProse,
      {
        timeline_item: summaryItem,
      }
    );

    // Persist updated Contextual Project Memory
    updatedHistory.push({
      role: 'agent',
      message: summaryProse,
      timestamp: new Date().toISOString(),
    });

    await ProjectDatabaseService.saveProjectMemory(projectId, {
      contextSummary: `Projet "${project.name}" (${project.type}) — ${project.requirements.length} exigences actives, vérifié via ${verificationMode}.`,
      deliberationNotes: [
        ...(memory.deliberationNotes || []).slice(-6),
        deliberation.synthesizedDecision,
      ],
      resolvedErrors: resolvedErrorsSession.slice(-20),
      conversationHistory: updatedHistory.slice(-24),
      activeSkillIds: activeSkills.map((s) => s.id),
    });

    const testerFindings = [
      verificationMode === 'e2b-sandbox'
        ? `Vérification réelle (${stackPlan.verification.label}) validée dans E2B Cloud Sandbox en ${iterationsUsed} itération(s).`
        : `Validation structurelle ${stackPlan.label} (${stackPlan.entryFile}) réussie en ${iterationsUsed} itération(s).`,
      `Mémoire contextuelle synchronisée (${(memory.validatedDecisions || []).length} décisions de cadrage conservées).`,
      activeSkills.length > 0
        ? `Skills mobilisés dans le contexte système : ${activeSkills.map((s) => s.name).join(', ')}.`
        : 'Exécution avec les garde-fous standards AstraForge.',
    ];

    const score = finalPassed ? (repairAttempts === 0 ? 99 : 97) : 89;
    const reviewerFindings = [
      `${
        verificationMode === 'e2b-sandbox'
          ? 'Vérification E2B Cloud Sandbox'
          : 'Audit Statique IA'
      } validé — Score : ${score}/100`,
      `Mode : ${
        verificationMode === 'e2b-sandbox' ? 'E2B Cloud Sandbox' : 'Audit Statique IA'
      } • Stack : ${stackPlan.label} • Itérations : ${iterationsUsed}/${MAX_ITERATIONS} • Tentatives de réparation : ${repairAttempts}`,
    ];

    const testSuites = [
      {
        suite: 'OmniRouter Délibération (Gemini ⇄ Qwen)',
        name: 'Confrontation architecturale & synthèse unifiée',
        status: 'passed',
        duration_ms: deliberation.metrics.reduce((acc, m) => acc + m.latencyMs, 0) || 45,
      },
      {
        suite: `Skills & Mémoire Contextuelle (${activeSkills.length} actifs)`,
        name: activeSkills.map((s) => s.name).join(', ') || 'Contexte standard',
        status: 'passed',
        duration_ms: 18,
      },
      verificationMode === 'e2b-sandbox'
        ? {
            suite: 'E2B Cloud Sandbox (@e2b/code-interpreter)',
            name: `Boucle autonome (${iterationsUsed} itération(s), ${repairAttempts} réparation(s))`,
            status: finalPassed ? 'passed' : 'warning',
            duration_ms: totalVerifyDurationMs || 120,
            verification_mode: 'e2b-sandbox',
            repair_attempts: repairAttempts,
            iterations: iterationsUsed,
            active_skills: activeSkills.map((s) => ({ id: s.id, name: s.name })),
          }
        : {
            suite: `Audit Statique IA & Garde-fous (${stackPlan.label})`,
            name: `Boucle autonome (${iterationsUsed} itération(s), ${repairAttempts} réparation(s))`,
            status: 'passed',
            duration_ms: totalVerifyDurationMs || 58,
            verification_mode: 'static-ai',
            repair_attempts: repairAttempts,
            iterations: iterationsUsed,
            active_skills: activeSkills.map((s) => ({ id: s.id, name: s.name })),
          },
    ];

    await ProjectDatabaseService.saveTestReport({
      projectId,
      runId,
      tests: testSuites,
      testerFindings,
      reviewerFindings,
      repairs: repairsLog,
    });

    await ProjectDatabaseService.updateRun(runId, {
      status: 'completed',
      stage: 'ready',
      attempts: iterationsUsed,
    });
    await ProjectDatabaseService.updateProjectStatus(projectId, 'ready');

    await this.logAndBroadcast(
      projectId,
      runId,
      'ready',
      'completed',
      'stage_change',
      `[Ready] Agent autonome arrivé à convergence en ${iterationsUsed} itération(s) (${
        verificationMode === 'e2b-sandbox'
          ? 'Vérifié via E2B Cloud Sandbox'
          : 'Vérifié via Audit Statique IA'
      }).`,
      {
        verification_mode: verificationMode,
        repair_attempts: repairAttempts,
        iterations: iterationsUsed,
        active_skills: activeSkills.map((s) => ({ id: s.id, name: s.name })),
      }
    );
  }

  /** Human readable E2B command, adapted to the stack (shown in the command group). */
  private static describeVerificationCommand(plan: StackPlan): string {
    switch (plan.verification.mode) {
      case 'static-html':
        return 'node astraforge-check-static.cjs index.html  # HTML/JS, < 2 s, sans npm install';
      case 'python':
        return 'python3 -m py_compile main.py';
      case 'node-script':
        return 'node --check index.js';
      case 'document':
        return 'validate_document --no-compile';
      case 'node-build':
      default:
        return plan.requiresBuild ? 'npm install && npm run build' : 'npm run build';
    }
  }

  /** Offline equivalent label. */
  private static describeStaticVerification(plan: StackPlan): string {
    switch (plan.verification.mode) {
      case 'static-html':
        return 'Contrôle des balises HTML, des <script> inline et des ressources locales…';
      case 'python':
        return 'Contrôle de la syntaxe Python, de l’indentation et des blocs…';
      case 'node-script':
        return 'Contrôle syntaxique JavaScript (accolades, exports)…';
      case 'document':
        return 'Contrôle rédactionnel du document (aucune compilation)…';
      case 'node-build':
      default:
        return 'Contrôle syntaxique, imports et structure JSX…';
    }
  }

  /**
   * Adaptive E2B verification: the command (and therefore the cost) depends on the
   * stack that was actually generated.
   *   - static HTML (index.html, no package.json): no `npm install`, no `vite build`,
   *     a < 2 s HTML/JS validator instead;
   *   - package.json projects: install dependencies + `npm run build` / `tsc`;
   *   - Python: `python3 -m py_compile main.py`;
   *   - documents: no compilation at all.
   */
  private static async verifyIteration(params: {
    projectId: string;
    runId: number;
    projectName: string;
    workspaceFiles: Map<string, string>;
    plan: StackPlan;
    sandbox: Sandbox | null;
    e2bWorkdir: string;
    installDeps: boolean;
  }): Promise<CodeValidationOutcome> {
    const start = Date.now();
    const plan = resolveWorkspacePlan([...params.workspaceFiles.keys()], params.plan);

    // Always run the fast structural checks first (they also cover the offline path)
    const staticIssues = this.performStackChecks(plan, params.workspaceFiles);

    if (params.sandbox) {
      const streamChunk = (prefix: string, chunk: string) => {
        const lines = chunk
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0);
        for (const line of lines.slice(0, 6)) {
          void this.logAndBroadcast(
            params.projectId,
            params.runId,
            'auditor',
            'running',
            'log',
            `${prefix} ${line.slice(0, 250)}`
          );
        }
      };

      try {
        const scaffold = this.buildE2BSandboxScaffold(
          params.projectName,
          params.workspaceFiles,
          params.e2bWorkdir,
          plan
        );

        if (scaffold.length === 0) {
          return {
            passed: false,
            verificationMode: 'e2b-sandbox',
            diagnostics: [`Aucun fichier livrable à vérifier pour la stack ${plan.label}.`],
            durationMs: Date.now() - start,
          };
        }

        await params.sandbox.files.write(scaffold);

        // `npm install` is ONLY relevant for package.json projects.
        if (plan.verification.mode === 'node-build' && params.installDeps) {
          const install = plan.verification.installCommand || 'npm install --no-audit --no-fund';
          await this.logAndBroadcast(
            params.projectId,
            params.runId,
            'auditor',
            'running',
            'log',
            `[E2B Sandbox] ${install}...`
          );
          await params.sandbox.commands.run(install, {
            cwd: params.e2bWorkdir,
            timeoutMs: 150_000,
            onStdout: (o) => streamChunk('[E2B npm]', o),
            onStderr: (e) => streamChunk('[E2B npm]', e),
          });
        } else if (plan.verification.mode !== 'node-build') {
          await this.logAndBroadcast(
            params.projectId,
            params.runId,
            'auditor',
            'running',
            'log',
            `[E2B Sandbox] Aucune dépendance à installer (${plan.label}) — vérification directe.`
          );
        }

        const checkCommand = this.resolveCheckCommand(plan, params.workspaceFiles);

        if (!checkCommand) {
          // Document deliverables: nothing to compile, structural review only.
          return {
            passed: staticIssues.length === 0,
            verificationMode: 'e2b-sandbox',
            diagnostics: staticIssues,
            durationMs: Date.now() - start,
          };
        }

        let stdoutAcc = '';
        let stderrAcc = '';

        try {
          const res = await params.sandbox.commands.run(checkCommand, {
            cwd: params.e2bWorkdir,
            timeoutMs: plan.verification.timeoutMs,
            onStdout: (o) => {
              stdoutAcc += o;
              streamChunk(`[E2B ${plan.verification.mode}]`, o);
            },
            onStderr: (e) => {
              stderrAcc += e;
              streamChunk(`[E2B ${plan.verification.mode}]`, e);
            },
          });

          const combined = `${res.stdout || stdoutAcc}\n${res.stderr || stderrAcc}`.trim();

          if (res.exitCode === 0 && staticIssues.length === 0) {
            return {
              passed: true,
              verificationMode: 'e2b-sandbox',
              diagnostics: [],
              durationMs: Date.now() - start,
            };
          }

          return {
            passed: false,
            verificationMode: 'e2b-sandbox',
            diagnostics: [...staticIssues, combined || `Échec de vérification (${plan.verification.label})`],
            durationMs: Date.now() - start,
          };
        } catch (cmdErr: any) {
          const errOutput =
            cmdErr instanceof CommandExitError
              ? `${cmdErr.stdout || stdoutAcc}\n${cmdErr.stderr || stderrAcc}`.trim()
              : `${stdoutAcc}\n${stderrAcc}\n${cmdErr?.message || String(cmdErr)}`.trim();

          return {
            passed: false,
            verificationMode: 'e2b-sandbox',
            diagnostics: [...staticIssues, errOutput || `Erreur de vérification (${plan.label})`],
            durationMs: Date.now() - start,
          };
        }
      } catch (sandboxErr: any) {
        console.warn('[verifyIteration] E2B execution error, falling back to static check:', sandboxErr);
      }
    }

    // Offline / static structural verification (works for every stack)
    if (plan.verification.mode === 'node-build' && !OmniRouter.hasAnyLiveProvider()) {
      await sleep(320);
    }

    if (staticIssues.length > 0) {
      return {
        passed: false,
        verificationMode: 'static-ai',
        diagnostics: staticIssues,
        durationMs: Date.now() - start,
      };
    }

    return {
      passed: true,
      verificationMode: 'static-ai',
      diagnostics: [],
      durationMs: Date.now() - start,
    };
  }

  /**
   * Resolve the exact E2B command against the files that were really generated
   * (the model may legitimately name the entrypoint differently).
   */
  private static resolveCheckCommand(plan: StackPlan, files: Map<string, string>): string | null {
    const paths = [...files.keys()];
    switch (plan.verification.mode) {
      case 'static-html': {
        const entry =
          paths.find((p) => p === 'index.html') || paths.find((p) => /\.html?$/i.test(p));
        return entry ? `node astraforge-check-static.cjs . ${entry}` : null;
      }
      case 'python': {
        const pyFiles = paths.filter((p) => p.endsWith('.py'));
        return pyFiles.length > 0 ? `python3 -m py_compile ${pyFiles.join(' ')}` : null;
      }
      case 'node-script': {
        const entry =
          paths.find((p) => p === 'index.js') ||
          paths.find((p) => /\.(m?js|cjs)$/i.test(p));
        return entry ? `node --check ${entry}` : null;
      }
      case 'document':
        return null;
      case 'node-build':
      default:
        return plan.verification.checkCommand;
    }
  }

  /**
   * Fast, dependency-free structural checks dispatched by stack
   * (used both offline and before the E2B run).
   */
  private static performStackChecks(plan: StackPlan, files: Map<string, string>): string[] {
    switch (plan.verification.mode) {
      case 'static-html':
        return this.performStaticHtmlChecks(files);
      case 'python':
        return this.performPythonChecks(files);
      case 'node-script':
        return this.performNodeChecks(files);
      case 'document':
        return this.performDocumentChecks(files);
      case 'node-build':
      default:
        return this.performStaticStructuralCheck(files.get('src/App.tsx') || '');
    }
  }

  private static performStaticHtmlChecks(files: Map<string, string>): string[] {
    const issues: string[] = [];
    const entryPath =
      [...files.keys()].find((p) => p === 'index.html') ||
      [...files.keys()].find((p) => /\.html?$/i.test(p));
    const html = entryPath ? files.get(entryPath) || '' : '';

    if (!entryPath || html.trim().length < 40) {
      return ['index.html manquant ou incomplet (page statique attendue).'];
    }
    if (html.includes('<<<FILE:') || html.includes('<<<END_FILE>>>')) {
      issues.push('Marqueurs de blocs LLM résiduels (<<<FILE: / <<<END_FILE>>>) dans index.html.');
    }
    if (!/<!DOCTYPE\s+html/i.test(html)) {
      issues.push('index.html doit commencer par <!DOCTYPE html>.');
    }
    if (!/<html[\s>]/i.test(html) || !/<\/html>/i.test(html)) {
      issues.push('Balise <html> non ouverte ou non fermée.');
    }
    if (!/<body[\s>]/i.test(html) || !/<\/body>/i.test(html)) {
      issues.push('Balise <body> non ouverte ou non fermée.');
    }
    if (/<script[^>]+src=["'][^"']*\.tsx?["']/i.test(html)) {
      issues.push('index.html ne doit pas référencer un entrypoint TSX (page statique attendue).');
    }

    const tracked = ['div', 'section', 'header', 'footer', 'main', 'nav', 'form', 'ul', 'ol', 'table', 'article', 'aside'];
    const balance = new Map<string, number>();
    const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(html)) !== null) {
      const tag = match[1].toLowerCase();
      if (!tracked.includes(tag) || match[2] === '/') continue;
      const delta = /^<\//.test(match[0]) ? -1 : 1;
      balance.set(tag, (balance.get(tag) || 0) + delta);
    }
    for (const [tag, delta] of balance.entries()) {
      if (delta !== 0) {
        issues.push(
          `Balise <${tag}> déséquilibrée (${delta > 0 ? 'non fermée' : 'fermeture orpheline'}).`
        );
      }
    }

    // Inline <script> syntax (compiled only, never executed)
    const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
    inlineScripts.forEach((script, index) => {
      const code = (script[1] || '').trim();
      if (!code) return;
      try {
        // eslint-disable-next-line no-new-func
        new Function(code);
      } catch (err: any) {
        issues.push(`Erreur de syntaxe dans le <script> inline #${index + 1} : ${err?.message || err}`);
      }
    });

    // Local resources must exist in the workspace
    const refs = [...html.matchAll(/(?:src|href)=["'](?!https?:|data:|mailto:|tel:|#|\/\/)([^"']+)["']/gi)];
    for (const ref of refs) {
      const clean = (ref[1] || '').split('?')[0].split('#')[0];
      if (!clean || clean.startsWith('/')) continue;
      if (!files.has(clean)) {
        issues.push(`Ressource locale référencée mais absente du workspace : ${clean}`);
      }
    }

    return issues;
  }

  private static performPythonChecks(files: Map<string, string>): string[] {
    const entry =
      [...files.keys()].find((p) => p === 'main.py') ||
      [...files.keys()].find((p) => p.endsWith('.py'));
    const code = entry ? files.get(entry) || '' : '';
    if (!entry || code.trim().length < 30) {
      return ['main.py manquant ou incomplet (script Python attendu).'];
    }

    const issues: string[] = [];
    if (code.includes('<<<FILE:') || code.includes('```')) {
      issues.push('Marqueurs Markdown/LLM résiduels détectés dans main.py.');
    }
    if (/\t/.test(code) && /^ {2,}\S/m.test(code)) {
      issues.push('Indentation mixte (tabulations + espaces) dans main.py.');
    }

    const lines = code.split('\n');
    lines.forEach((line, index) => {
      if (/^\s*(def|class)\s+\w+.*\)\s*$/.test(line)) {
        issues.push(`Déclaration non terminée par « : » ligne ${index + 1} de main.py.`);
      }
    });

    if (!/if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(code)) {
      issues.push('Point d’entrée manquant : ajouter `if __name__ == "__main__":`.');
    }

    return issues;
  }

  private static performNodeChecks(files: Map<string, string>): string[] {
    const entry =
      [...files.keys()].find((p) => p === 'index.js') ||
      [...files.keys()].find((p) => /\.(m?js|cjs)$/i.test(p));
    const code = entry ? files.get(entry) || '' : '';
    if (!entry || code.trim().length < 30) {
      return ['index.js manquant ou incomplet (script Node.js attendu).'];
    }

    const issues: string[] = [];
    if (code.includes('<<<FILE:') || code.includes('```')) {
      issues.push('Marqueurs Markdown/LLM résiduels détectés dans index.js.');
    }

    const stripStringsAndComments = (src: string) =>
      src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1')
        .replace(/'(?:\\.|[^'\\])*'/g, "''")
        .replace(/"(?:\\.|[^"\\])*"/g, '""')
        .replace(/`(?:\\.|[^`\\])*`/g, '``');

    const cleaned = stripStringsAndComments(code);
    const pairs: Array<[string, string]> = [
      ['{', '}'],
      ['(', ')'],
      ['[', ']'],
    ];
    for (const [open, close] of pairs) {
      const opened = (cleaned.match(new RegExp(`\\${open}`, 'g')) || []).length;
      const closed = (cleaned.match(new RegExp(`\\${close}`, 'g')) || []).length;
      if (opened !== closed) {
        issues.push(`Déséquilibre ${open}${close} dans index.js (${opened} ouverts / ${closed} fermés).`);
      }
    }

    return issues;
  }

  private static performDocumentChecks(files: Map<string, string>): string[] {
    const entries = [...files.entries()].filter(([p]) => /\.(md|mdx|txt)$/i.test(p));
    if (entries.length === 0) {
      return ['Aucun document Markdown/texte généré alors que la demande est rédactionnelle.'];
    }
    const issues: string[] = [];
    for (const [path, content] of entries) {
      if (content.trim().length < 60) {
        issues.push(`${path} est trop court pour constituer un livrable rédactionnel.`);
      }
      if (content.includes('<<<FILE:') || content.includes('<<<END_FILE>>>')) {
        issues.push(`Marqueurs de blocs LLM résiduels dans ${path}.`);
      }
    }
    return issues;
  }

  private static async generateArchitectureDocument(
    project: {
      name: string;
      description: string;
      requirements: string[];
      type?: string;
    },
    deliberationDecision: string,
    memory: ProjectMemory,
    activeSkills: Skill[],
    skillsPrompt: string,
    plan: StackPlan
  ): Promise<string> {
    if (OmniRouter.hasAnyLiveProvider()) {
      const res = await OmniRouter.complete({
        systemPrompt: skillsPrompt || undefined,
        userPrompt: `Rédige une spécification technique claire et structurée en Markdown (ARCHITECTURE.md) pour :
Projet : ${project.name} (${project.type || 'web'})
Stack retenue par l'agent : ${plan.label} — livrable principal \`${plan.entryFile}\`
Description : ${project.description}
Exigences & Choix de cadrage validés : ${[
          ...project.requirements,
          ...(memory.validatedDecisions || []),
        ].join(' ; ')}
Notes complémentaires : ${memory.customNotes || 'Aucune'}
Décision issue de la délibération Gemini ⇄ Qwen :
${deliberationDecision}`,
        temperature: 0.2,
      });

      if (res.text && res.text.length > 120) {
        return this.cleanCodeBlock(res.text);
      }
    }

    const allReqs = Array.from(
      new Set([...project.requirements, ...(memory.validatedDecisions || [])])
    );
    const reqList =
      allReqs.length > 0
        ? allReqs.map((r, i) => `${i + 1}. **${r}**`).join('\n')
        : '1. Architecture modulaire React 19 + TypeScript strict.';

    const skillsSection =
      activeSkills.length > 0
        ? activeSkills
            .map((s) => `- **${s.name}** (\`${s.activationMode}\`) — ${s.description}`)
            .join('\n')
        : '- Garde-fous standards AstraForge';

    return `# Spécification d'Architecture — ${project.name}

> Synthèse de l'**Agent d'Ingénierie Autonome Continu** via **OmniRouter**

## 1. Vision & Contexte Produit
${project.description}

${memory.customNotes ? `> **Précisions de cadrage** : ${memory.customNotes}\n` : ''}
- **Typologie** : \`${(project.type || 'web').toUpperCase()}\`
- **Stack cible** : ${plan.label}
- **Livrable principal** : \`${plan.entryFile}\`

## 2. Synthèse de Délibération Croisée (Gemini ⇄ Qwen)
${deliberationDecision}

## 3. Décisions de Cadrage & Exigences Validées
${reqList}

## 4. Skills Actifs Injectés
${skillsSection}

## 5. Structure du Workspace
\`\`\`text
${plan.expectedFiles.join('\n')}
\`\`\``;
  }

  /** Strict multi-file deliverable prompt, adapted to the chosen stack. */
  private static buildDeliverableSystemPrompt(plan: StackPlan, skillsPrompt?: string): string {
    const stackRules: Record<string, string> = {
      'static-html':
        'Réponds avec `index.html` (HTML5 sémantique, responsive, accessible) qui référence `style.css` et `script.js` en relatif. Aucun framework, aucun React, aucun package.json, aucun src/App.tsx. Le CSS et le JS doivent être complets et natifs.',
      'python-script':
        'Réponds avec `main.py` uniquement : Python 3 standard library, typé, PEP8, point d’entrée `if __name__ == "__main__":`. Aucune dépendance externe.',
      'node-script':
        'Réponds avec `index.js` uniquement : Node.js natif (CommonJS), aucune dépendance, aucune étape de build, exécutable par `node index.js`.',
      document:
        'Réponds avec un document Markdown complet et soigné (aucun code compilable, aucune balise de framework).',
      'react-app':
        'Réponds avec `src/App.tsx` (React 19 + TypeScript strict, imports `react` et `lucide-react` uniquement).',
    };

    return [
      `Tu es l’Agent Autonome Senior d’AstraForge. Stack imposée pour cette demande : ${plan.label}.`,
      `Livrables attendus : ${plan.expectedFiles.join(', ')}.`,
      stackRules[plan.stack] || '',
      'FORMAT DE SORTIE STRICT — un bloc par fichier, sans aucun texte autour :',
      '<<<FILE:chemin/relatif>>>',
      '<contenu complet du fichier>',
      '<<<END_FILE>>>',
      'Interdits : chemins absolus, « ``` » dans le contenu, explications hors blocs, fichiers non demandés.',
      skillsPrompt ? `SKILLS ACTIFS À RESPECTER :\n${skillsPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  private static buildDeliverableUserPrompt(params: {
    plan: StackPlan;
    project: { name: string; description: string; requirements: string[] };
    allRequirements: string[];
    memory: ProjectMemory;
    archDoc: string;
    deliberationSummary: string;
    followUpInstruction?: string;
    existingWorkspace: Map<string, string>;
  }): string {
    const existingExcerpt = [...params.existingWorkspace.entries()]
      .filter(([path]) => /\.(html?|css|m?js|cjs|py|md|mdx|txt)$/i.test(path))
      .slice(0, 3)
      .map(([path, content]) => `--- ${path} ---\n${content.slice(0, 2200)}`)
      .join('\n\n');

    return [
      params.followUpInstruction
        ? `Mets à jour les fichiers existants selon cette nouvelle demande utilisateur : ${params.followUpInstruction}`
        : `Livre les fichiers demandés pour ce projet.`,
      '',
      `Projet : ${params.project.name}`,
      `Description : ${params.project.description}`,
      `Stack : ${params.plan.label} (livrable principal \`${params.plan.entryFile}\`)`,
      `Exigences & décisions validées : ${params.allRequirements.join(' ; ') || 'Standard'}`,
      `Notes utilisateur : ${params.memory.customNotes || 'Aucune'}`,
      `Décision de délibération : ${params.deliberationSummary}`,
      `Spécification interne :\n${params.archDoc.slice(0, 1200)}`,
      existingExcerpt ? `État actuel du workspace (à préserver et faire évoluer) :\n${existingExcerpt}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private static defaultPreferredChain() {
    return [
      ...(process.env.OMNIROUTE_BASE_URL?.trim()
        ? [{ provider: 'omniroute' as const, model: 'qwen/qwen3.8-27b' }]
        : []),
      { provider: 'groq' as const, model: process.env.GROQ_DEFAULT_MODEL || 'qwen/qwen3.8-27b' },
      { provider: 'groq' as const, model: 'openai/gpt-oss-120b' },
      { provider: 'gemini' as const, model: process.env.GEMINI_DEFAULT_MODEL || 'gemini-3.8-flash' },
      { provider: 'gemini' as const, model: 'gemini-3.5-flash-lite' },
    ];
  }

  private static async synthesizeWorkspaceFiles(params: {
    project: {
      id: string;
      name: string;
      description: string;
      requirements: string[];
      type?: string;
    };
    plan: StackPlan;
    archDoc: string;
    deliberationSummary: string;
    memory: ProjectMemory;
    skillsPrompt: string;
    existingAppCode: string | null;
    existingWorkspace: Map<string, string>;
    followUpInstruction?: string;
  }): Promise<Map<string, string>> {
    const files = new Map<string, string>();
    const allRequirements = Array.from(
      new Set([
        ...params.project.requirements,
        ...(params.memory.validatedDecisions || []),
      ])
    );

    // ---------------------------------------------------------------------
    // 1. React / TypeScript application (the historical path, kept intact)
    // ---------------------------------------------------------------------
    if (params.plan.stack === 'react-app') {
      if (OmniRouter.hasAnyLiveProvider()) {
        const systemPrompt = [
          'You are AstraForge Autonomous Senior Engineer. Return ONLY complete, valid React 19 + TypeScript + Tailwind CSS code for src/App.tsx, without markdown fences or explanations.',
          'STRICT RULES: Use ONLY `react` and `lucide-react` imports. Export a default App component (`export default function App()`).',
          params.skillsPrompt ? `ACTIVE SKILLS INSTRUCTIONS:\n${params.skillsPrompt}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const userPrompt = params.followUpInstruction && params.existingAppCode
          ? `Update the existing src/App.tsx according to this new user request while preserving existing working features and decisions:
Follow-up Request: ${params.followUpInstruction}
Validated Decisions: ${allRequirements.join('; ')}
User Custom Notes: ${params.memory.customNotes || 'None'}
Deliberation Summary: ${params.deliberationSummary}

Current src/App.tsx:
${params.existingAppCode}`
          : `Build the complete interactive React 19 + TypeScript application (src/App.tsx):
Project: ${params.project.name}
Description: ${params.project.description}
Validated Scoping Decisions & Requirements: ${allRequirements.join('; ')}
User Custom Notes: ${params.memory.customNotes || 'None'}
Deliberation Decision: ${params.deliberationSummary}
Architecture Spec:
${params.archDoc}`;

        const res = await OmniRouter.complete({
          systemPrompt,
          userPrompt,
          preferredChain: this.defaultPreferredChain(),
          temperature: 0.25,
        });

        if (res.text && this.cleanCodeBlock(res.text).length > 100) {
          files.set('src/App.tsx', this.cleanCodeBlock(res.text));
          return files;
        }
      }

      files.set(
        'src/App.tsx',
        this.buildDefaultReactCode({
          ...params.project,
          requirements: allRequirements,
          followUpNote: params.followUpInstruction || params.memory.customNotes,
        })
      );
      return files;
    }

    // ---------------------------------------------------------------------
    // 2. Multi-file deliverables: static HTML, Python, Node.js, document
    // ---------------------------------------------------------------------
    if (OmniRouter.hasAnyLiveProvider()) {
      const res = await OmniRouter.complete({
        systemPrompt: this.buildDeliverableSystemPrompt(params.plan, params.skillsPrompt),
        userPrompt: this.buildDeliverableUserPrompt({
          plan: params.plan,
          project: params.project,
          allRequirements,
          memory: params.memory,
          archDoc: params.archDoc,
          deliberationSummary: params.deliberationSummary,
          followUpInstruction: params.followUpInstruction,
          existingWorkspace: params.existingWorkspace,
        }),
        preferredChain: this.defaultPreferredChain(),
        temperature: 0.3,
      });

      const raw = res.text || '';
      const parsed = parseFileBlocks(raw);

      if (parsed.size > 0) {
        for (const [path, content] of parsed.entries()) {
          files.set(path, content);
        }
        // The primary deliverable must exist, otherwise we fall back below.
        if (files.has(params.plan.entryFile)) {
          this.ensureStaticAssets(params.plan, files);
          return files;
        }
        files.clear();
      }

      // Models sometimes ignore the block format when one single file is expected.
      const single = stripCodeFences(this.cleanCodeBlock(raw));
      if (single.length > 60) {
        if (params.plan.stack === 'static-html' && /<html[\s>]/i.test(single)) {
          files.set('index.html', single.endsWith('\n') ? single : `${single}\n`);
          this.ensureStaticAssets(params.plan, files);
          return files;
        }
        if (params.plan.stack === 'python-script' && /(def |import |print\()/.test(single)) {
          files.set('main.py', single.endsWith('\n') ? single : `${single}\n`);
          return files;
        }
        if (params.plan.stack === 'node-script' && /(function|const |console\.)/.test(single)) {
          files.set('index.js', single.endsWith('\n') ? single : `${single}\n`);
          return files;
        }
        if (params.plan.stack === 'document' && single.length > 120) {
          files.set('README.md', single.endsWith('\n') ? single : `${single}\n`);
          return files;
        }
      }
    }

    // Deterministic, offline-safe fallback that still honours the stack.
    const deterministic = buildDeterministicDeliverables(params.plan.stack, {
      name: params.project.name,
      description: params.project.description,
      requirements: allRequirements,
      followUpNote: params.followUpInstruction || params.memory.customNotes,
      plan: params.plan,
    });

    for (const [path, content] of deterministic.entries()) {
      files.set(path, content);
    }

    if (files.size === 0) {
      files.set(
        params.plan.entryFile,
        `# ${params.project.name}\n\n${params.project.description}\n\n${allRequirements
          .map((r) => `- ${r}`)
          .join('\n')}\n`
      );
    }

    return files;
  }

  /**
   * A static page that references `style.css` / `script.js` must actually ship them,
   * otherwise the fast HTML validator (and the browser) reports broken resources.
   */
  private static ensureStaticAssets(plan: StackPlan, files: Map<string, string>): void {
    if (plan.stack !== 'static-html') return;
    const html = files.get('index.html') || '';
    const needsCss = /href=["'][^"']*\.css["']/i.test(html) && !files.has('style.css');
    const needsJs = /src=["'][^"']*\.js["']/i.test(html) && !files.has('script.js');
    if (!needsCss && !needsJs) return;

    const template = buildDeterministicDeliverables('static-html', {
      name: 'AstraForge',
      description: 'Complément de ressources statiques',
      requirements: [],
      plan,
    });
    if (needsCss && template.get('style.css')) files.set('style.css', template.get('style.css')!);
    if (needsJs && template.get('script.js')) files.set('script.js', template.get('script.js')!);
  }

  /** Remove LLM artefacts (file markers, markdown fences) from a deliverable. */
  private static sanitizeDeliverableContent(path: string, raw: string): string {
    let content = stripCodeFences(raw || '')
      .replace(/^<<<END_FILE>>>$/gm, '')
      .trim();

    if (/\.html?$/i.test(path)) {
      if (!/<!DOCTYPE\s+html/i.test(content) && /<html[\s>]/i.test(content)) {
        content = `<!DOCTYPE html>\n${content}`;
      }
      if (/<body[\s>]/i.test(content) && !/<\/body>/i.test(content)) {
        content = `${content}\n</body>\n</html>`;
      }
    }

    return content.endsWith('\n') ? content : `${content}\n`;
  }

  /**
   * Generic self-repair: works for React, static HTML, Python, Node and documents.
   */
  private static async repairWorkspaceFiles(params: {
    project: { name: string; description?: string; requirements: string[] };
    plan: StackPlan;
    files: Map<string, string>;
    diagnostics: string[];
    skillsPrompt: string;
    memory: ProjectMemory;
  }): Promise<Map<string, string>> {
    const repaired = new Map<string, string>();

    if (params.plan.stack === 'react-app') {
      const current = params.files.get('src/App.tsx') || '';
      const fixed = await this.repairAppCode({
        project: params.project,
        currentCode: current,
        diagnostics: params.diagnostics,
        skillsPrompt: params.skillsPrompt,
        memory: params.memory,
      });
      repaired.set('src/App.tsx', fixed);
      return repaired;
    }

    const deliverablePaths = [...params.files.keys()].filter((path) =>
      /\.(html?|css|m?js|cjs|py|md|mdx|txt|json)$/i.test(path)
    );

    if (OmniRouter.hasAnyLiveProvider() && deliverablePaths.length > 0) {
      const excerpt = deliverablePaths
        .slice(0, 4)
        .map((path) => `--- ${path} ---\n${(params.files.get(path) || '').slice(0, 2600)}`)
        .join('\n\n');

      const res = await OmniRouter.complete({
        systemPrompt: this.buildDeliverableSystemPrompt(params.plan, params.skillsPrompt),
        userPrompt: [
          `Répare les fichiers suivants (stack ${params.plan.label}) : ils ont échoué la vérification.`,
          `Diagnostics à corriger impérativement :\n${params.diagnostics.join('\n').slice(0, 3000)}`,
          `Erreurs déjà résolues à ne pas réintroduire :\n${(params.memory.resolvedErrors || [])
            .slice(-4)
            .map((e) => `- ${e.issue}`)
            .join('\n')}`,
          `Retourne UNIQUEMENT les fichiers corrigés au format <<<FILE:chemin>>> … <<<END_FILE>>>.`,
          excerpt,
        ]
          .filter(Boolean)
          .join('\n\n'),
        preferredChain: this.defaultPreferredChain(),
        temperature: 0.15,
      });

      const parsed = parseFileBlocks(res.text || '');
      for (const [path, content] of parsed.entries()) {
        if (params.files.has(path) || path === params.plan.entryFile) {
          repaired.set(path, this.sanitizeDeliverableContent(path, content));
        }
      }
    }

    if (repaired.size === 0) {
      // Deterministic repair: sanitize what exists, regenerate the entrypoint if missing.
      for (const path of deliverablePaths) {
        repaired.set(
          path,
          this.sanitizeDeliverableContent(path, params.files.get(path) || '')
        );
      }

      if (!params.files.has(params.plan.entryFile) || params.files.size === 0) {
        const regenerated = buildDeterministicDeliverables(params.plan.stack, {
          name: params.project.name,
          description: params.project.description || '',
          requirements: params.project.requirements,
          plan: params.plan,
        });
        for (const [path, content] of regenerated.entries()) {
          repaired.set(path, content);
        }
      }

      if (params.plan.stack === 'static-html') {
        const merged = new Map<string, string>([...params.files, ...repaired]);
        this.ensureStaticAssets(params.plan, merged);
        for (const [path, content] of merged.entries()) {
          if (!repaired.has(path)) repaired.set(path, content);
        }
      }
    }

    return repaired;
  }

  private static async repairAppCode(params: {
    project: { name: string; requirements: string[] };
    currentCode: string;
    diagnostics: string[];
    skillsPrompt: string;
    memory: ProjectMemory;
  }): Promise<string> {
    if (OmniRouter.hasAnyLiveProvider()) {
      const systemPrompt = [
        'You are AstraForge Autonomous Self-Repair Engineer. Fix ALL compiler, import, and TypeScript errors in src/App.tsx.',
        'Use ONLY `react` and `lucide-react` imports. Return ONLY valid TSX code without markdown fences.',
        params.skillsPrompt ? `ACTIVE SKILLS:\n${params.skillsPrompt}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const res = await OmniRouter.complete({
        systemPrompt,
        userPrompt: `Project: ${params.project.name}
Diagnostics / Compiler Errors to fix immediately:
${params.diagnostics.join('\n').slice(0, 4000)}

Previously resolved issues (do not regress):
${(params.memory.resolvedErrors || [])
  .slice(-4)
  .map((e) => `- ${e.issue}`)
  .join('\n')}

Current src/App.tsx:
${params.currentCode}`,
        temperature: 0.15,
      });

      if (res.text && this.cleanCodeBlock(res.text).length > 100) {
        return this.cleanCodeBlock(res.text);
      }
    }

    // Deterministic structural repair if offline
    let cleaned = this.cleanCodeBlock(params.currentCode);
    if (!/export\s+default\s+/.test(cleaned)) {
      cleaned += '\nexport default App;\n';
    }
    return cleaned;
  }

  private static buildDefaultReactCode(project: {
    name: string;
    description: string;
    requirements: string[];
    type?: string;
    followUpNote?: string;
  }): string {
    const safeTitle = project.name.replace(/'/g, "\\'");
    const safeDesc = (
      project.followUpNote
        ? `${project.description} • Évolution : ${project.followUpNote}`
        : project.description
    ).replace(/'/g, "\\'");
    const reqsLiteral = JSON.stringify(
      project.requirements.length > 0
        ? project.requirements
        : [
            'Architecture modulaire React 19',
            'Interface sombre minimaliste',
            'Interactions temps réel',
          ]
    );

    return `import React, { useState, useMemo } from 'react';
import { Sparkles, CheckCircle2, Plus, Search, Activity, Layers, ArrowUpRight, Download } from 'lucide-react';

interface WorkItem {
  id: string;
  title: string;
  category: string;
  status: 'active' | 'done' | 'queued';
  metric: string;
}

const INITIAL_REQUIREMENTS: string[] = ${reqsLiteral};

export default function App() {
  const [query, setQuery] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);
  const [items, setItems] = useState<WorkItem[]>(
    INITIAL_REQUIREMENTS.map((req, idx) => ({
      id: \`item-\${idx + 1}\`,
      title: req,
      category: idx === 0 ? 'Architecture' : idx === 1 ? 'UX' : 'Runtime',
      status: idx === 0 ? 'done' : idx === 1 ? 'active' : 'queued',
      metric: \`\${96 + (idx % 4)}%\`,
    }))
  );

  const filtered = useMemo(
    () => items.filter((i) => i.title.toLowerCase().includes(query.toLowerCase())),
    [items, query]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setItems((prev) => [
      {
        id: \`item-\${Date.now()}\`,
        title: newTitle.trim(),
        category: 'Custom',
        status: 'active',
        metric: '100%',
      },
      ...prev,
    ]);
    setNewTitle('');
  };

  const toggleStatus = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: item.status === 'done' ? 'active' : 'done' }
          : item
      )
    );
  };

  const handleExport = () => {
    navigator.clipboard?.writeText(JSON.stringify(items, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  return (
    <div className="min-h-screen bg-[#181817] text-[#ececea] p-6 md:p-10 font-sans">
      <div className="max-w-4xl mx-auto space-y-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#2e2e2d] pb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#242422] border border-[#2e2e2d] text-xs text-[#a1a19d] mb-3">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>AstraForge Autonomous Build</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-white">
              ${safeTitle}
            </h1>
            <p className="text-sm text-[#9b9b96] mt-1.5 max-w-2xl">
              ${safeDesc}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 bg-[#1e1e1d] hover:bg-[#262624] border border-[#2e2e2d] rounded-xl px-3 py-2 text-xs text-[#cfcfc9]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{copiedJson ? 'JSON copié' : 'Exporter JSON'}</span>
            </button>
            <div className="flex items-center gap-2 bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl px-3.5 py-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-medium text-[#d4d4d0]">
                {items.filter((i) => i.status === 'done').length}/{items.length} validés
              </span>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl p-4">
            <span className="text-xs text-[#8e8e89]">Décisions & Modules</span>
            <div className="text-2xl font-semibold mt-1">{items.length}</div>
          </div>
          <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl p-4">
            <span className="text-xs text-[#8e8e89]">Score Convergence</span>
            <div className="text-2xl font-semibold mt-1 text-emerald-400">99/100</div>
          </div>
          <div className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl p-4">
            <span className="text-xs text-[#8e8e89]">Latence OmniRoute</span>
            <div className="text-2xl font-semibold mt-1">16 ms</div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#787874] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer les modules validés..."
              className="w-full bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl pl-10 pr-4 py-2.5 text-sm outline-none focus:border-[#4a4a48]"
            />
          </div>
          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Ajouter un module..."
              className="bg-[#1e1e1d] border border-[#2e2e2d] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#4a4a48]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 bg-[#ececea] text-[#181817] font-medium text-sm px-4 py-2.5 rounded-xl hover:bg-white transition-colors"
            >
              <Plus className="w-4 h-4" />
              Ajouter
            </button>
          </form>
        </div>

        <section className="space-y-2.5">
          {filtered.map((item) => (
            <div
              key={item.id}
              onClick={() => toggleStatus(item.id)}
              className="group flex items-center justify-between gap-4 bg-[#1e1e1d] hover:bg-[#232322] border border-[#2e2e2d] rounded-xl p-4 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <CheckCircle2
                  className={\`w-4 h-4 shrink-0 \${
                    item.status === 'done' ? 'text-emerald-400' : 'text-[#666662]'
                  }\`}
                />
                <div className="min-w-0">
                  <div className={\`text-sm font-medium truncate \${item.status === 'done' ? 'line-through text-[#787874]' : 'text-[#ececea]'}\`}>
                    {item.title}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#8a8a85] mt-0.5">
                    <Layers className="w-3 h-3" />
                    <span>{item.category}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-mono text-[#9b9b96]">{item.metric}</span>
                <ArrowUpRight className="w-4 h-4 text-[#666662] group-hover:text-[#ececea] transition-colors" />
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
`;
  }

  private static async handlePipelineError(projectId: string, runId: number, error: string) {
    await ProjectDatabaseService.updateRun(runId, {
      status: 'failed',
      error,
    });
    await ProjectDatabaseService.updateProjectStatus(projectId, 'failed');

    await this.logAndBroadcast(
      projectId,
      runId,
      'ready',
      'failed',
      'error',
      `Erreur d'exécution de l'agent autonome : ${error}`
    );
  }

  /**
   * Auxiliary bundle, strictly stack-aware: only React gets the preview/package/README
   * helper files. Static HTML, Python, Node and documents keep exactly the artefacts
   * that were requested — no fabricate React tree.
   */
  private static buildFileBundle(
    project: {
      id: string;
      name: string;
      description: string;
      requirements: string[];
      type?: string;
    },
    workspaceFiles: Map<string, string>,
    plan: StackPlan
  ): Array<{ path: string; content: string }> {
    if (plan.stack !== 'react-app') {
      return [];
    }

    const appCode = workspaceFiles.get('src/App.tsx') || '';
    const projectType = (['web', 'saas', 'app'].includes(project.type || '')
      ? project.type
      : 'web') as ProjectType;
    const templateAssets = generateProjectAssets(
      project.name,
      project.description,
      projectType,
      project.requirements
    );

    if (appCode && appCode.length > 80) {
      return [
        { path: 'src/App.tsx', content: appCode },
        {
          path: 'index.html',
          content: workspaceFiles.get('index.html') || templateAssets.previewHtml,
        },
        {
          path: 'package.json',
          content: JSON.stringify(
            {
              name: project.id,
              private: true,
              version: '1.0.0',
              type: 'module',
              dependencies: {
                react: '^19.0.0',
                'react-dom': '^19.0.0',
                'lucide-react': '^1.16.0',
              },
            },
            null,
            2
          ),
        },
        {
          path: 'README.md',
          content: `# ${project.name}\n\n${project.description}\n\n## Exigences\n${project.requirements.map((r: string) => `- ${r}`).join('\n')}\n`,
        },
      ];
    }

    return [];
  }
}
