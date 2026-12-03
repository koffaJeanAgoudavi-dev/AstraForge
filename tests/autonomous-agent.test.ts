import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { OmniRouter } from '../src/server/services/omniRouter.ts';
import { ProjectDatabaseService } from '../src/server/services/projectService.ts';
import { BuildOrchestrator } from '../src/server/services/orchestrator.ts';
import { detectStackPlan } from '../src/services/stackPlanner.ts';
import { buildWorkspacePreview } from '../src/services/previewBuilder.ts';
import { DEFAULT_SKILLS } from '../src/services/store.ts';

describe('Continuous Autonomous Agent, OmniRouter, ProjectMemory & Custom Skills', () => {
  it('1. OmniRouter automatically fails over on HTTP 429/503 and tracks token/latency metrics', async () => {
    let hitCount = 0;
    const mockOmniServer = http.createServer((req, res) => {
      if (req.url?.endsWith('/chat/completions')) {
        hitCount += 1;
        if (hitCount === 1) {
          // Simulate HTTP 429 rate-limit on first model in chain
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Rate limit exceeded' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'Réponse via failover OmniRoute réussi',
                },
              },
            ],
            usage: {
              prompt_tokens: 42,
              completion_tokens: 18,
            },
          })
        );
      }
    });

    await new Promise<void>((resolve) => mockOmniServer.listen(0, '127.0.0.1', resolve));
    const addr = mockOmniServer.address() as { port: number };
    const prevBase = process.env.OMNIROUTE_BASE_URL;
    process.env.OMNIROUTE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;

    try {
      const res = await OmniRouter.complete({
        userPrompt: 'Vérifie le failover automatique 429',
        preferredChain: [
          { provider: 'omniroute', model: 'gemini-3.8-flash' },
          { provider: 'omniroute', model: 'qwen/qwen3.8-27b' },
        ],
      });

      assert.equal(res.text, 'Réponse via failover OmniRoute réussi');
      assert.equal(res.usage.failovers, 1);
      assert.equal(res.usage.totalTokens, 60);
      assert.equal(res.usage.model, 'qwen/qwen3.8-27b');

      const snapshot = OmniRouter.getTelemetrySnapshot();
      assert.ok(snapshot.totalCalls >= 1);
      assert.ok(snapshot.totalFailovers >= 1);
    } finally {
      if (prevBase === undefined) delete process.env.OMNIROUTE_BASE_URL;
      else process.env.OMNIROUTE_BASE_URL = prevBase;
      await new Promise<void>((resolve) => mockOmniServer.close(() => resolve()));
    }
  });

  it('2. OmniRouter supports tool execution (invokeWithTools)', async () => {
    const mockToolServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    function: {
                      name: 'write_workspace_file',
                      arguments: JSON.stringify({
                        path: 'src/components/Badge.tsx',
                        size: 128,
                      }),
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 30, completion_tokens: 15 },
        })
      );
    });

    await new Promise<void>((resolve) => mockToolServer.listen(0, '127.0.0.1', resolve));
    const addr = mockToolServer.address() as { port: number };
    const prevBase = process.env.OMNIROUTE_BASE_URL;
    process.env.OMNIROUTE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;

    try {
      const outcome = await OmniRouter.invokeWithTools({
        userPrompt: 'Crée le composant Badge',
        preferredChain: [{ provider: 'omniroute', model: 'gemini-3.8-flash' }],
        tools: [
          {
            name: 'write_workspace_file',
            description: 'Write a file into workspace',
            parameters: { type: 'object' },
          },
        ],
        handlers: {
          write_workspace_file: (args) => `written:${args.path}`,
        },
      });

      assert.equal(outcome.executedTools.length, 1);
      assert.equal(outcome.executedTools[0].output, 'written:src/components/Badge.tsx');
    } finally {
      if (prevBase === undefined) delete process.env.OMNIROUTE_BASE_URL;
      else process.env.OMNIROUTE_BASE_URL = prevBase;
      await new Promise<void>((resolve) => mockToolServer.close(() => resolve()));
    }
  });

  it('3. Custom Skills CRUD & task-based resolution work across activation modes', async () => {
    const created = await ProjectDatabaseService.upsertSkill({
      name: 'Strict Accessibility Guard',
      description: 'Ajoute des attributs aria-label sur les contrôles interactifs',
      instructions: 'Toujours renseigner aria-label sur chaque bouton icône.',
      activationMode: 'always',
      capabilities: ['UI/UX Design', 'Code & Refactoring'],
      enabled: true,
    });

    const manualSkill = await ProjectDatabaseService.upsertSkill({
      name: 'GraphQL Apollo Conventions',
      description: 'Règles spécifiques GraphQL',
      instructions: 'Utiliser des fragments typés.',
      activationMode: 'manual',
      capabilities: ['Architecture'],
      enabled: true,
    });

    const resolvedWithoutManual = await ProjectDatabaseService.resolveActiveSkillsForTask(
      'Créer un dashboard analytique',
      ['UI/UX Design'],
      []
    );
    assert.ok(resolvedWithoutManual.some((s) => s.id === created.id));
    assert.ok(!resolvedWithoutManual.some((s) => s.id === manualSkill.id));

    const resolvedWithManual = await ProjectDatabaseService.resolveActiveSkillsForTask(
      'Créer un dashboard analytique',
      ['UI/UX Design'],
      [manualSkill.id]
    );
    assert.ok(resolvedWithManual.some((s) => s.id === manualSkill.id));

    const deleted = await ProjectDatabaseService.deleteSkill(manualSkill.id);
    assert.equal(deleted, true);
  });

  it('4. Interactive Clarification Plan + runAutonomousAgentLoop + follow-up ProjectMemory persistence', async () => {
    const projectId = `proj-autonomy-${Date.now()}`;
    await ProjectDatabaseService.upsertProject({
      id: projectId,
      name: 'PulseOps Autonomy Test',
      description: 'Dashboard SaaS de supervision LLM temps réel',
      requirements: ['Cartes KPI temps réel'],
      status: 'awaiting_clarification',
      type: 'saas',
    });

    const plan = await BuildOrchestrator.generateClarificationPlan({
      projectId,
      name: 'PulseOps Autonomy Test',
      description: 'Dashboard SaaS de supervision LLM temps réel',
      type: 'saas',
      requirements: ['Cartes KPI temps réel'],
    });

    assert.ok(plan.options.length >= 4 && plan.options.length <= 6);

    // Confirm plan choices into ProjectMemory
    const chosenLabels = plan.options.filter((o) => o.checked).map((o) => o.label);
    await ProjectDatabaseService.saveProjectMemory(projectId, {
      validatedDecisions: chosenLabels,
      customNotes: 'Utiliser une métrique P99 bien visible',
    });

    const run1 = await ProjectDatabaseService.createRun(projectId, false, false);
    await BuildOrchestrator.runAutonomousAgentLoop(projectId, run1.id, {});

    const afterFirstRun = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    assert.equal(afterFirstRun?.project.status, 'ready');

    const appContent = await ProjectDatabaseService.getFileContent(projectId, 'src/App.tsx');
    assert.ok(appContent && appContent.includes('export default function App'));

    // Trigger follow-up iteration in the same session and verify memory grows
    const run2 = await ProjectDatabaseService.createRun(projectId, false, false);
    await BuildOrchestrator.runAutonomousAgentLoop(projectId, run2.id, {
      followUpInstruction: 'Ajoute un indicateur de quota mensuel',
    });

    const mem = await ProjectDatabaseService.getProjectMemory(projectId);
    assert.equal(mem.validatedDecisions.length, chosenLabels.length);
    assert.equal(mem.customNotes, 'Utiliser une métrique P99 bien visible');
    assert.ok(
      mem.conversationHistory.some((turn) =>
        turn.message.includes('indicateur de quota mensuel')
      )
    );
  });

  it('5. Session management: Rename, Archive/Restore, Permanent Delete & Bulk Cleanup', async () => {
    const keepId = `proj-keep-${Date.now()}`;
    const targetId = `proj-manage-${Date.now()}`;
    const thirdId = `proj-third-${Date.now()}`;

    await ProjectDatabaseService.upsertProject({
      id: keepId,
      name: 'Active Session To Keep',
      description: 'Should remain active during cleanup',
      requirements: [],
      status: 'ready',
      type: 'web',
    });

    await ProjectDatabaseService.upsertProject({
      id: targetId,
      name: 'Initial Draft Title',
      description: 'Test session for rename, archive & delete',
      requirements: ['Req 1'],
      status: 'ready',
      type: 'saas',
    });
    await ProjectDatabaseService.saveProjectFile(targetId, 'src/App.tsx', 'export default function App() { return null; }');
    await ProjectDatabaseService.saveProjectMemory(targetId, {
      validatedDecisions: ['Keep modular'],
    });
    await ProjectDatabaseService.addEvent({
      projectId: targetId,
      stage: 'ready',
      status: 'completed',
      type: 'log',
      message: 'Session event',
    });

    await ProjectDatabaseService.upsertProject({
      id: thirdId,
      name: 'Third Test Build',
      description: 'For bulk archive/delete',
      requirements: [],
      status: 'created',
      type: 'app',
    });

    // Verify default archived === false in listProjects
    const initialList = await ProjectDatabaseService.listProjects(50);
    const foundInitial = initialList.find((p) => p.id === targetId);
    assert.ok(foundInitial);
    assert.equal(foundInitial.archived, false);

    // 1. Rename + Archive via patchProject
    const patched = await ProjectDatabaseService.patchProject(targetId, {
      name: 'Renamed Production Dashboard',
      archived: true,
    });
    assert.ok(patched);
    assert.equal(patched.name, 'Renamed Production Dashboard');
    assert.equal(patched.archived, true);

    // Memory & files remain intact when archived
    const archivedMem = await ProjectDatabaseService.getProjectMemory(targetId);
    assert.deepEqual(archivedMem.validatedDecisions, ['Keep modular']);

    // Restore (unarchive)
    const restored = await ProjectDatabaseService.patchProject(targetId, {
      archived: false,
    });
    assert.ok(restored);
    assert.equal(restored.archived, false);

    // 2. Permanent delete removes project, files, events, and ProjectMemory
    const wasDeleted = await ProjectDatabaseService.deleteProject(targetId);
    assert.equal(wasDeleted, true);
    const afterDelete = await ProjectDatabaseService.getProjectWithLatestRun(targetId);
    assert.equal(afterDelete, null);
    const deletedFiles = await ProjectDatabaseService.getFiles(targetId);
    assert.equal(deletedFiles.length, 0);
    const deletedEvents = await ProjectDatabaseService.getEvents(targetId, 0);
    assert.equal(deletedEvents.length, 0);
    const resetMem = await ProjectDatabaseService.getProjectMemory(targetId);
    assert.equal(resetMem.validatedDecisions.length, 0);

    // 3. Bulk cleanup: archive_all keeping keepId active
    const archiveAllRes = await ProjectDatabaseService.cleanupProjects('archive_all', keepId);
    assert.ok(archiveAllRes.affectedIds.includes(thirdId));
    assert.ok(!archiveAllRes.affectedIds.includes(keepId));

    const afterBulkArchive = await ProjectDatabaseService.listProjects(50);
    assert.equal(afterBulkArchive.find((p) => p.id === keepId)?.archived, false);
    assert.equal(afterBulkArchive.find((p) => p.id === thirdId)?.archived, true);

    // 4. Bulk cleanup: delete_archived removes archived sessions while keeping active ones
    const delArchivedRes = await ProjectDatabaseService.cleanupProjects('delete_archived', keepId);
    assert.ok(delArchivedRes.affectedIds.includes(thirdId));

    const afterDelArchived = await ProjectDatabaseService.listProjects(50);
    assert.ok(afterDelArchived.some((p) => p.id === keepId));
    assert.ok(!afterDelArchived.some((p) => p.id === thirdId));
  });

  it('6. Arena Thread Timeline: persists intent narration, collapsible command_group, summary narration, and distinguishes fast Q&A (ask) vs code evolution (build)', async () => {
    const projectId = `test-thread-${Date.now()}`;
    await ProjectDatabaseService.upsertProject({
      id: projectId,
      name: 'Astra Thread Analytics',
      description: 'Dashboard analytique financier temps réel',
      requirements: ['Graphiques KPI', 'Export CSV'],
      status: 'building',
      type: 'dashboard',
    });

    // Seed initial user message in timeline
    await ProjectDatabaseService.upsertTimelineItem(projectId, {
      id: `msg-user-init-${projectId}`,
      kind: 'user',
      text: 'Dashboard analytique financier temps réel',
      timestamp: new Date().toISOString(),
    });

    // Execute autonomous build loop
    const run = await ProjectDatabaseService.createRun(projectId, false, false);
    const runId = run.id;
    await BuildOrchestrator.runAutonomousAgentLoop(projectId, runId, {});

    const memAfterBuild = await ProjectDatabaseService.getProjectMemory(projectId);
    assert.ok(Array.isArray(memAfterBuild.timeline), 'timeline must be persisted in ProjectMemory');

    const userItem = memAfterBuild.timeline?.find((t) => t.kind === 'user');
    const intentItem = memAfterBuild.timeline?.find(
      (t) => t.kind === 'agent_narration' && t.phase === 'intent'
    );
    const cmdGroup = memAfterBuild.timeline?.find(
      (t) => t.kind === 'command_group' && t.runId === runId
    );
    const summaryItem = memAfterBuild.timeline?.find(
      (t) => t.kind === 'agent_narration' && t.phase === 'summary'
    );

    assert.ok(userItem, 'Initial user bubble persisted');
    assert.ok(intentItem, 'Agent intent narration persisted before commands');
    assert.ok(cmdGroup && cmdGroup.kind === 'command_group', 'Collapsible command_group persisted');
    assert.equal(cmdGroup.status, 'done');
    assert.ok(cmdGroup.commands.length >= 2, 'Multiple execution steps recorded inside command_group');
    assert.ok(summaryItem && summaryItem.kind === 'agent_narration', 'Post-action summary narration persisted');
    assert.ok(
      summaryItem.filesTouched?.includes('src/App.tsx'),
      'Summary references touched workspace files'
    );

    // Verify smart intent classifier distinguishes fast Q&A vs code modification
    assert.equal(
      BuildOrchestrator.classifyChatIntent('Pourquoi avoir choisi cette architecture ?', 'auto'),
      'ask'
    );
    assert.equal(
      BuildOrchestrator.classifyChatIntent('Ajoute un filtre par période et un export PDF', 'auto'),
      'build'
    );
    assert.equal(
      BuildOrchestrator.classifyChatIntent('Explique ce composant', 'build'),
      'build'
    );

    // Execute fast Q&A (`ask`) and verify no new build run is launched and answer is appended to timeline
    const snapBeforeAsk = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    const runIdBeforeAsk = snapBeforeAsk?.latestRun?.id;

    const askRes = await BuildOrchestrator.answerProjectQuestion({
      projectId,
      question: 'Quels fichiers composent actuellement ce dashboard ?',
    });

    assert.ok(askRes.reply.length > 20, 'Fast Q&A returns a structured French explanation');
    assert.equal(askRes.userItem.kind, 'user');
    assert.equal(askRes.agentItem.kind, 'agent_narration');

    const snapAfterAsk = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    assert.equal(
      snapAfterAsk?.latestRun?.id,
      runIdBeforeAsk,
      'Fast Q&A must NOT spawn a new build/E2B run'
    );

    const memAfterAsk = await ProjectDatabaseService.getProjectMemory(projectId);
    assert.ok(
      memAfterAsk.timeline?.some((t) => t.id === askRes.agentItem.id),
      'Q&A reply is persisted in timeline across reloads'
    );
  });

  it('7. Stack-agnostic: « page HTML statique » génère index.html sans src/App.tsx ni ARCHITECTURE.md', async () => {
    const projectId = `proj-static-html-${Date.now()}`;
    await ProjectDatabaseService.upsertProject({
      id: projectId,
      name: 'Page HTML statique — Studio Lomé',
      description:
        'Crée une page HTML statique simple pour un studio de design, sans framework et sans React.',
      requirements: ['Section hero avec CTA', 'Formulaire de contact validé'],
      status: 'created',
      type: 'web',
    });

    const run = await ProjectDatabaseService.createRun(projectId, false, false);
    await BuildOrchestrator.runAutonomousAgentLoop(projectId, run.id, {});

    const files = await ProjectDatabaseService.getFiles(projectId);

    assert.ok(files.includes('index.html'), 'index.html doit être généré');
    assert.ok(!files.includes('src/App.tsx'), 'aucun composant React src/App.tsx ne doit être créé');
    assert.ok(!files.includes('ARCHITECTURE.md'), 'aucun ARCHITECTURE.md inutile ne doit être créé');
    assert.ok(!files.includes('package.json'), 'aucun package.json/npm ne doit être créé');

    const html = await ProjectDatabaseService.getFileContent(projectId, 'index.html');
    assert.ok(html && html.includes('<html'), 'index.html contient un document HTML complet');
    assert.ok(!/src=["'][^"']*\.tsx/i.test(html || ''), 'index.html ne référence aucun entrypoint TSX');

    // The narration must be contextual (no hardcoded React mould)
    const memory = await ProjectDatabaseService.getProjectMemory(projectId);
    const intent = memory.timeline?.find(
      (t) => t.kind === 'agent_narration' && t.phase === 'intent'
    );
    assert.ok(intent, 'narration d’intention persistée');
    assert.ok(intent.text.includes('index.html'), 'la narration cite le livrable réel index.html');
    assert.ok(
      !/composants React\/TypeScript/i.test(intent.text),
      'la narration ne doit plus utiliser le modèle React codé en dur'
    );

    const afterRun = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    assert.equal(afterRun?.project.status, 'ready');

    // Universal preview: the static page is rendered with style.css/script.js injected
    const preview = buildWorkspacePreview(
      [
        {
          path: 'index.html',
          content:
            '<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"></head><body><h1>Hi</h1><div id="app"></div><script src="script.js"></script></body></html>',
        },
        { path: 'style.css', content: ':root{--x:1}' },
        { path: 'script.js', content: 'console.log(1);' },
      ],
      null
    );
    assert.equal(preview.mode, 'static-html');
    assert.ok(preview.html?.includes(':root{--x:1}'), 'style.css est injecté dans l’aperçu');
    assert.ok(preview.html?.includes('console.log(1);'), 'script.js est injecté dans l’aperçu');
  });

  it('8. Stack planner: HTML statique, Python, Node et document sont détectés librement; un skill React reste en mode Auto', () => {
    assert.equal(detectStackPlan({ description: 'page HTML statique sans framework' }).stack, 'static-html');
    assert.equal(detectStackPlan({ description: 'fichier html statique simple' }).stack, 'static-html');
    assert.equal(
      detectStackPlan({ description: 'script python qui analyse un fichier CSV' }).stack,
      'python-script'
    );
    assert.equal(detectStackPlan({ description: 'script node.js en ligne de commande' }).stack, 'node-script');
    assert.equal(
      detectStackPlan({ description: 'rédige un prompt système pour un LLM' }).stack,
      'document'
    );
    assert.equal(
      detectStackPlan({ description: 'application React avec des composants TSX' }).stack,
      'react-app'
    );
    // Continuity: an existing React project is not converted into a static page
    assert.equal(
      detectStackPlan({ description: 'ajoute un filtre', existingFiles: ['src/App.tsx', 'package.json'] })
        .stack,
      'react-app'
    );

    const staticPlan = detectStackPlan({ description: 'page HTML statique' });
    assert.equal(staticPlan.requiresBuild, false);
    assert.equal(staticPlan.verification.installCommand, null);
    assert.equal(staticPlan.architectureDoc, false);

    const reactPlan = detectStackPlan({ description: 'application React' });
    assert.equal(reactPlan.requiresBuild, true);
    assert.ok(reactPlan.verification.installCommand?.includes('npm install'));
    assert.equal(reactPlan.architectureDoc, true);

    const pythonPlan = detectStackPlan({ description: 'script python' });
    assert.ok(pythonPlan.verification.checkCommand?.includes('py_compile'));

    // Built-in skills must default to `Auto` so React never pollutes other stacks
    for (const skill of DEFAULT_SKILLS) {
      assert.equal(skill.activationMode, 'auto', `${skill.name} doit être en mode Auto`);
    }
  });
});
