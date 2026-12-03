import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { optionalAuth, AuthRequest } from './src/middleware/auth.ts';
import { isUsingMemoryFallback } from './src/db/index.ts';
import { ProjectDatabaseService } from './src/server/services/projectService.ts';
import { BuildOrchestrator, wsClients } from './src/server/services/orchestrator.ts';
import { OmniRouter } from './src/server/services/omniRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Optional Firebase authentication middleware
app.use('/api', optionalAuth);

// -----------------------------------------------------------------------------
// REST API Routes
// -----------------------------------------------------------------------------

// Health check + OmniRouter telemetry
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'AstraForge',
    version: '2.6.0',
    database: isUsingMemoryFallback() ? 'in-memory' : 'postgresql',
    mode: 'autonomous-agent-service',
    omniroute: OmniRouter.getTelemetrySnapshot(),
  });
});

// OmniRouter dedicated status route
app.get('/api/omniroute/telemetry', (_req, res) => {
  res.json(OmniRouter.getTelemetrySnapshot());
});

// -----------------------------------------------------------------------------
// Custom Skills CRUD Routes
// -----------------------------------------------------------------------------
app.get('/api/skills', async (_req, res) => {
  try {
    const list = await ProjectDatabaseService.listSkills();
    res.json({ skills: list });
  } catch (err: any) {
    console.error('Failed to list skills:', err);
    res.status(500).json({ error: err.message || 'Failed to list skills' });
  }
});

app.post('/api/skills', async (req, res) => {
  try {
    const { id, name, description, instructions, activationMode, capabilities, enabled } =
      req.body;
    if (!name || !instructions) {
      return res.status(400).json({ error: 'name and instructions are required' });
    }
    const skill = await ProjectDatabaseService.upsertSkill({
      id,
      name,
      description: description || '',
      instructions,
      activationMode,
      capabilities,
      enabled,
    });
    res.json({ skill });
  } catch (err: any) {
    console.error('Failed to upsert skill:', err);
    res.status(500).json({ error: err.message || 'Failed to save skill' });
  }
});

app.put('/api/skills/:skillId', async (req, res) => {
  try {
    const { skillId } = req.params;
    const { name, description, instructions, activationMode, capabilities, enabled } =
      req.body;
    if (!name || !instructions) {
      return res.status(400).json({ error: 'name and instructions are required' });
    }
    const skill = await ProjectDatabaseService.upsertSkill({
      id: skillId,
      name,
      description: description || '',
      instructions,
      activationMode,
      capabilities,
      enabled,
    });
    res.json({ skill });
  } catch (err: any) {
    console.error('Failed to update skill:', err);
    res.status(500).json({ error: err.message || 'Failed to update skill' });
  }
});

app.delete('/api/skills/:skillId', async (req, res) => {
  try {
    const { skillId } = req.params;
    const deleted = await ProjectDatabaseService.deleteSkill(skillId);
    res.json({ deleted, id: skillId });
  } catch (err: any) {
    console.error('Failed to delete skill:', err);
    res.status(500).json({ error: err.message || 'Failed to delete skill' });
  }
});

// -----------------------------------------------------------------------------
// Projects, Interactive Clarification & Continuous Autonomous Agent Routes
// -----------------------------------------------------------------------------

// List projects (chronological history)
app.get('/api/projects', async (req, res) => {
  try {
    const limit = Number(req.query.limit) || 50;
    const list = await ProjectDatabaseService.listProjects(limit);
    res.json({ projects: list });
  } catch (err: any) {
    console.error('Failed to list projects:', err);
    res.status(500).json({ error: err.message || 'Failed to list projects' });
  }
});

// Create / update project
app.post('/api/projects', async (req, res) => {
  try {
    const { id, name, description, requirements, status, type, archived } = req.body;
    if (!id || !name) {
      return res.status(400).json({ error: 'id and name are required' });
    }

    const project = await ProjectDatabaseService.upsertProject({
      id,
      name,
      description: description || '',
      requirements: requirements || [],
      status: status || 'created',
      type: type || 'web',
      archived: archived !== undefined ? Boolean(archived) : undefined,
      userId: (req as AuthRequest).user?.dbUserId,
    });

    res.json({ project });
  } catch (err: any) {
    console.error('Failed to create project:', err);
    res.status(500).json({ error: err.message || 'Failed to create project' });
  }
});

// Bulk session cleanup (archive_all | delete_all | delete_archived)
app.post('/api/projects/cleanup', async (req, res) => {
  try {
    const { action, keepProjectId } = req.body;
    const validActions = ['archive_all', 'delete_all', 'delete_archived'];
    if (!validActions.includes(action)) {
      return res.status(400).json({
        error: "Invalid cleanup action. Expected 'archive_all', 'delete_all', or 'delete_archived'.",
      });
    }

    const outcome = await ProjectDatabaseService.cleanupProjects(
      action,
      typeof keepProjectId === 'string' && keepProjectId.trim()
        ? keepProjectId.trim()
        : undefined
    );

    if (action === 'delete_all' || action === 'delete_archived') {
      for (const removedId of outcome.affectedIds) {
        wsClients.delete(removedId);
      }
    }

    res.json(outcome);
  } catch (err: any) {
    console.error('Failed to cleanup projects:', err);
    res.status(500).json({ error: err.message || 'Failed to cleanup projects' });
  }
});

// Step 1 of Arena-style flow: Generate interactive Clarification Checklist before execution
app.post('/api/projects/:projectId/clarify', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { name, description, requirements, type, manualSkillIds } = req.body;

    const existing = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    const effectiveName = name || existing?.project.name || 'Projet AstraForge';
    const effectiveDesc = description ?? existing?.project.description ?? '';
    const effectiveReqs = Array.isArray(requirements)
      ? requirements
      : existing?.project.requirements || [];
    const effectiveType = type || existing?.project.type || 'web';

    await ProjectDatabaseService.upsertProject({
      id: projectId,
      name: effectiveName,
      description: effectiveDesc,
      requirements: effectiveReqs,
      status: 'awaiting_clarification',
      type: effectiveType,
      userId: (req as AuthRequest).user?.dbUserId,
    });

    const plan = await BuildOrchestrator.generateClarificationPlan({
      projectId,
      name: effectiveName,
      description: effectiveDesc,
      type: effectiveType,
      requirements: effectiveReqs,
      manualSkillIds: Array.isArray(manualSkillIds) ? manualSkillIds : [],
    });

    await ProjectDatabaseService.upsertTimelineItem(projectId, {
      id: `msg-user-init-${projectId}`,
      kind: 'user',
      text: effectiveDesc || effectiveName,
      timestamp: new Date().toISOString(),
    });

    res.json({
      project_id: projectId,
      status: 'awaiting_clarification',
      plan,
    });
  } catch (err: any) {
    console.error('Failed to generate clarification plan:', err);
    res.status(500).json({ error: err.message || 'Failed to generate clarification plan' });
  }
});

// Step 2 of Arena-style flow: Confirm selected options & launch autonomous continuous agent loop
app.post('/api/projects/:projectId/confirm-plan', async (req, res) => {
  try {
    const { projectId } = req.params;
    const {
      selectedOptions,
      customNotes,
      manualSkillIds,
      publish = false,
      deploy = false,
    } = req.body;

    const projData = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    if (!projData) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const validatedDecisions: string[] = Array.isArray(selectedOptions)
      ? selectedOptions.map((s: any) => (typeof s === 'string' ? s : s?.label)).filter(Boolean)
      : [];

    const mergedRequirements = Array.from(
      new Set([...projData.project.requirements, ...validatedDecisions])
    );

    await ProjectDatabaseService.upsertProject({
      id: projectId,
      name: projData.project.name,
      description: projData.project.description,
      requirements: mergedRequirements,
      status: 'building',
      type: projData.project.type,
      userId: (req as AuthRequest).user?.dbUserId,
    });

    const currentMemory = await ProjectDatabaseService.getProjectMemory(projectId);
    const updatedPlan = currentMemory.clarificationPlan
      ? {
          ...currentMemory.clarificationPlan,
          customNotes: String(customNotes || ''),
          confirmedAt: new Date().toISOString(),
        }
      : undefined;

    await ProjectDatabaseService.saveProjectMemory(projectId, {
      validatedDecisions,
      customNotes: String(customNotes || ''),
      clarificationPlan: updatedPlan,
      activeSkillIds: Array.isArray(manualSkillIds)
        ? manualSkillIds
        : currentMemory.activeSkillIds,
    });

    const run = await ProjectDatabaseService.createRun(
      projectId,
      Boolean(publish),
      Boolean(deploy)
    );

    BuildOrchestrator.startPipeline(projectId, run.id, {
      publish: Boolean(publish),
      deploy: Boolean(deploy),
      manualSkillIds: Array.isArray(manualSkillIds) ? manualSkillIds : undefined,
    });

    res.json({
      project_id: projectId,
      run_id: run.id,
      status: 'queued',
      message: 'Clarification plan confirmed — autonomous agent loop started',
    });
  } catch (err: any) {
    console.error('Failed to confirm plan and start agent:', err);
    res.status(500).json({ error: err.message || 'Failed to confirm plan' });
  }
});

// Unified conversational endpoint: Question/Discussion (`ask`) vs Code Modification (`build`)
app.post('/api/projects/:projectId/chat', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { message, mode = 'auto', manualSkillIds } = req.body;
    const trimmedMessage = String(message || '').trim();
    if (!trimmedMessage) {
      return res.status(400).json({ error: 'message is required' });
    }

    const projData = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    if (!projData) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const resolvedMode = BuildOrchestrator.classifyChatIntent(
      trimmedMessage,
      mode === 'ask' || mode === 'build' ? mode : 'auto'
    );

    if (resolvedMode === 'ask') {
      const askResult = await BuildOrchestrator.answerProjectQuestion({
        projectId,
        question: trimmedMessage,
        manualSkillIds: Array.isArray(manualSkillIds) ? manualSkillIds : undefined,
      });

      return res.json({
        project_id: projectId,
        mode: 'ask',
        status: projData.project.status,
        reply: askResult.reply,
        user_item: askResult.userItem,
        agent_item: askResult.agentItem,
        memory: askResult.memory,
      });
    }

    // Build / Code Modification mode
    await ProjectDatabaseService.updateProjectStatus(projectId, 'building');
    const run = await ProjectDatabaseService.createRun(projectId, false, false);

    BuildOrchestrator.startPipeline(projectId, run.id, {
      followUpInstruction: trimmedMessage,
      manualSkillIds: Array.isArray(manualSkillIds) ? manualSkillIds : undefined,
    });

    return res.json({
      project_id: projectId,
      mode: 'build',
      run_id: run.id,
      status: 'queued',
      message: 'Autonomous code evolution started',
    });
  } catch (err: any) {
    console.error('Failed to handle workspace chat:', err);
    res.status(500).json({ error: err.message || 'Failed to handle workspace chat' });
  }
});

// Continuous follow-up iteration / workspace chat using persisted ProjectMemory
app.post('/api/projects/:projectId/iterate', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { instruction, manualSkillIds } = req.body;
    if (!instruction || !String(instruction).trim()) {
      return res.status(400).json({ error: 'instruction is required' });
    }

    const projData = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    if (!projData) {
      return res.status(404).json({ error: 'Project not found' });
    }

    await ProjectDatabaseService.updateProjectStatus(projectId, 'building');
    const run = await ProjectDatabaseService.createRun(projectId, false, false);

    BuildOrchestrator.startPipeline(projectId, run.id, {
      followUpInstruction: String(instruction).trim(),
      manualSkillIds: Array.isArray(manualSkillIds) ? manualSkillIds : undefined,
    });

    res.json({
      project_id: projectId,
      run_id: run.id,
      status: 'queued',
      message: 'Follow-up autonomous iteration started',
    });
  } catch (err: any) {
    console.error('Failed to trigger follow-up iteration:', err);
    res.status(500).json({ error: err.message || 'Failed to trigger iteration' });
  }
});

// Retrieve contextual ProjectMemory for a project
app.get('/api/projects/:projectId/memory', async (req, res) => {
  try {
    const { projectId } = req.params;
    const memory = await ProjectDatabaseService.getProjectMemory(projectId);
    res.json({ project_id: projectId, memory });
  } catch (err: any) {
    console.error('Failed to get project memory:', err);
    res.status(500).json({ error: err.message || 'Failed to retrieve project memory' });
  }
});

// Direct build project (upsert spec & start autonomous agent loop directly)
app.post('/api/projects/build', async (req, res) => {
  try {
    const { id, name, description, requirements, type, manualSkillIds } = req.body;
    if (!id || !name) {
      return res.status(400).json({ error: 'id and name are required' });
    }

    const publish = req.query.publish === 'true';
    const deploy = req.query.deploy === 'true';

    await ProjectDatabaseService.upsertProject({
      id,
      name,
      description: description || '',
      requirements: requirements || [],
      status: 'building',
      type: type || 'web',
      userId: (req as AuthRequest).user?.dbUserId,
    });

    const run = await ProjectDatabaseService.createRun(id, publish, deploy);

    BuildOrchestrator.startPipeline(id, run.id, {
      publish,
      deploy,
      manualSkillIds: Array.isArray(manualSkillIds) ? manualSkillIds : undefined,
    });

    res.json({
      project_id: id,
      run_id: run.id,
      status: 'queued',
      message: 'Build queued successfully in autonomous orchestrator',
    });
  } catch (err: any) {
    console.error('Failed to start build:', err);
    res.status(500).json({ error: err.message || 'Failed to queue build' });
  }
});

// Build existing project
app.post('/api/projects/:projectId/build', async (req, res) => {
  try {
    const { projectId } = req.params;
    const publish = req.query.publish === 'true';
    const deploy = req.query.deploy === 'true';

    const projData = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    if (!projData) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const run = await ProjectDatabaseService.createRun(projectId, publish, deploy);
    BuildOrchestrator.startPipeline(projectId, run.id, { publish, deploy });

    res.json({
      project_id: projectId,
      run_id: run.id,
      status: 'queued',
      message: 'Build queued successfully',
    });
  } catch (err: any) {
    console.error('Failed to build project:', err);
    res.status(500).json({ error: err.message || 'Failed to trigger build' });
  }
});

// Get project details + latest run + memory
app.get('/api/projects/:projectId', async (req, res) => {
  try {
    const { projectId } = req.params;
    const result = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    if (!result) {
      return res.status(404).json({ error: 'Project not found' });
    }
    const memory = await ProjectDatabaseService.getProjectMemory(projectId);
    res.json({ ...result, memory });
  } catch (err: any) {
    console.error('Failed to get project:', err);
    res.status(500).json({ error: err.message || 'Failed to retrieve project' });
  }
});

// Partial update project: rename (`name`) and/or archive/restore (`archived`)
app.patch('/api/projects/:projectId', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { name, archived } = req.body;

    if (name === undefined && archived === undefined) {
      return res.status(400).json({ error: 'Provide name and/or archived field to update' });
    }
    if (name !== undefined && !String(name).trim()) {
      return res.status(400).json({ error: 'Project name cannot be empty' });
    }

    const updated = await ProjectDatabaseService.patchProject(projectId, {
      ...(name !== undefined ? { name: String(name).trim() } : {}),
      ...(archived !== undefined ? { archived: Boolean(archived) } : {}),
    });

    if (!updated) {
      return res.status(404).json({ error: 'Project not found' });
    }

    res.json({ project: updated });
  } catch (err: any) {
    console.error('Failed to patch project:', err);
    res.status(500).json({ error: err.message || 'Failed to update project' });
  }
});

// Permanently delete project (along with files, runs, logs, testReports & ProjectMemory)
app.delete('/api/projects/:projectId', async (req, res) => {
  try {
    const { projectId } = req.params;
    const deleted = await ProjectDatabaseService.deleteProject(projectId);
    wsClients.delete(projectId);
    if (!deleted) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.json({ deleted: true, id: projectId });
  } catch (err: any) {
    console.error('Failed to delete project:', err);
    res.status(500).json({ error: err.message || 'Failed to delete project' });
  }
});

// List runs for a project
app.get('/api/projects/:projectId/runs', async (req, res) => {
  try {
    const { projectId } = req.params;
    const limit = Number(req.query.limit) || 50;
    const runsList = await ProjectDatabaseService.listRuns(projectId, limit);
    res.json({ project_id: projectId, runs: runsList });
  } catch (err: any) {
    console.error('Failed to list runs:', err);
    res.status(500).json({ error: err.message || 'Failed to list runs' });
  }
});

// Cancel run
app.post('/api/projects/:projectId/runs/:runId/cancel', async (req, res) => {
  try {
    const { projectId, runId } = req.params;
    const run = await ProjectDatabaseService.cancelRun(projectId, Number(runId));
    if (!run) {
      return res.status(404).json({ error: 'Run not found' });
    }
    res.json({ run_id: run.id, status: 'cancelled' });
  } catch (err: any) {
    console.error('Failed to cancel run:', err);
    res.status(500).json({ error: err.message || 'Failed to cancel run' });
  }
});

// Resume run
app.post('/api/projects/:projectId/resume', async (req, res) => {
  try {
    const { projectId } = req.params;
    const publish = req.query.publish === 'true';
    const deploy = req.query.deploy === 'true';

    const projData = await ProjectDatabaseService.getProjectWithLatestRun(projectId);
    if (!projData) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const run = await ProjectDatabaseService.createRun(projectId, publish, deploy);
    BuildOrchestrator.startPipeline(projectId, run.id, { publish, deploy });

    res.json({
      project_id: projectId,
      run_id: run.id,
      status: 'queued',
      message: 'Run resumed successfully',
    });
  } catch (err: any) {
    console.error('Failed to resume run:', err);
    res.status(500).json({ error: err.message || 'Failed to resume run' });
  }
});

// Get files or specific file content
app.get('/api/projects/:projectId/files', async (req, res) => {
  try {
    const { projectId } = req.params;
    const filePath = req.query.path as string | undefined;

    if (filePath) {
      const content = await ProjectDatabaseService.getFileContent(projectId, filePath);
      if (content === null) {
        return res.status(404).json({ error: 'File not found' });
      }
      return res.json({ project_id: projectId, path: filePath, content });
    }

    const files = await ProjectDatabaseService.getFiles(projectId);
    res.json({ project_id: projectId, files });
  } catch (err: any) {
    console.error('Failed to get files:', err);
    res.status(500).json({ error: err.message || 'Failed to get files' });
  }
});

// Get test results
app.get('/api/projects/:projectId/tests', async (req, res) => {
  try {
    const { projectId } = req.params;
    const tests = await ProjectDatabaseService.getTests(projectId);
    res.json(tests);
  } catch (err: any) {
    console.error('Failed to get tests:', err);
    res.status(500).json({ error: err.message || 'Failed to get tests' });
  }
});

// Get events (polling fallback)
app.get('/api/projects/:projectId/events', async (req, res) => {
  try {
    const { projectId } = req.params;
    const afterId = Number(req.query.after_id) || 0;
    const eventsList = await ProjectDatabaseService.getEvents(projectId, afterId);
    res.json({ project_id: projectId, events: eventsList });
  } catch (err: any) {
    console.error('Failed to get events:', err);
    res.status(500).json({ error: err.message || 'Failed to get events' });
  }
});

// -----------------------------------------------------------------------------
// WebSocket Server for Live Event Streaming
// -----------------------------------------------------------------------------
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  try {
    const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
    const match = url.pathname.match(/^(?:\/api)?\/projects\/([^/]+)\/events/);
    if (match) {
      const projectId = decodeURIComponent(match[1]);
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, projectId);
      });
      return;
    }
    if (url.pathname.startsWith('/api')) {
      socket.destroy();
    }
  } catch {
    socket.destroy();
  }
});

wss.on('connection', async (ws: any, _request: any, projectId: string) => {
  if (!wsClients.has(projectId)) {
    wsClients.set(projectId, new Set());
  }
  const set = wsClients.get(projectId)!;
  set.add(ws);

  try {
    const bufferedEvents = await ProjectDatabaseService.getEvents(projectId, 0);
    for (const ev of bufferedEvents) {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify(ev));
      }
    }
  } catch (err) {
    console.warn(`Failed to replay events on WS connect for ${projectId}:`, err);
  }

  ws.on('close', () => {
    set.delete(ws);
    if (set.size === 0) {
      wsClients.delete(projectId);
    }
  });

  ws.on('error', (err: any) => {
    console.warn(`WebSocket error for project ${projectId}:`, err);
  });
});

// -----------------------------------------------------------------------------
// Vite Frontend Integration
// -----------------------------------------------------------------------------
async function setupFrontend() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: {
          server,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }
}

setupFrontend().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[AstraForge Server] Listening on http://0.0.0.0:${PORT} (DB: ${
        isUsingMemoryFallback() ? 'in-memory fallback' : 'postgresql'
      })`
    );
  });
});
