import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { OmniRouter } from '../src/server/services/omniRouter.ts';
import { ProjectDatabaseService } from '../src/server/services/projectService.ts';
import { BuildOrchestrator } from '../src/server/services/orchestrator.ts';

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
});
