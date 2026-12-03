import { detectStackPlan, isSkillStackCompatible } from '../../services/stackPlanner.ts';
import { desc, eq, and, gt, ne, inArray } from 'drizzle-orm';
import {
  db,
  getMemoryStore,
  isUsingMemoryFallback,
  markPostgresUnavailable,
} from '../../db/index.ts';
import {
  projects,
  runs,
  events,
  projectFiles,
  testReports,
  projectMemories,
  skills,
} from '../../db/schema.ts';
import type {
  CleanupProjectsAction,
  ProjectMemory,
  Skill,
  SkillActivationMode,
  SkillCapability,
  ThreadTimelineItem,
} from '../../types/index.ts';

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class ProjectDatabaseService {
  /**
   * Execute a PostgreSQL operation when configured; automatically fall back to
   * the in-memory store if DATABASE_URL / SQL_* is absent or if the query fails.
   */
  private static async withFallback<T>(
    pgFn: (database: NonNullable<typeof db>) => Promise<T>,
    memFn: () => T | Promise<T>
  ): Promise<T> {
    if (!isUsingMemoryFallback() && db) {
      try {
        return await pgFn(db);
      } catch (err) {
        markPostgresUnavailable(err);
      }
    }
    return await memFn();
  }

  /**
   * List all projects sorted chronologically (most recent first)
   */
  static async listProjects(limit = 50) {
    return this.withFallback(
      async (database) => {
        const rows = await database
          .select()
          .from(projects)
          .orderBy(desc(projects.updatedAt))
          .limit(limit);

        return rows.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          requirements: safeParseJson<string[]>(p.requirements, []),
          status: p.status,
          type: p.type || 'web',
          archived: Boolean(p.archived),
          created_at: p.createdAt?.toISOString() || new Date().toISOString(),
          updated_at: p.updatedAt?.toISOString() || new Date().toISOString(),
        }));
      },
      () => {
        const store = getMemoryStore();
        return Array.from(store.projects.values())
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
          .slice(0, limit)
          .map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            requirements: safeParseJson<string[]>(p.requirements, []),
            status: p.status,
            type: p.type || 'web',
            archived: Boolean(p.archived),
            created_at: p.createdAt.toISOString(),
            updated_at: p.updatedAt.toISOString(),
          }));
      }
    );
  }

  /**
   * Create or update project spec
   */
  static async upsertProject(data: {
    id: string;
    name: string;
    description: string;
    requirements: string[];
    status?: string;
    type?: string;
    archived?: boolean;
    userId?: number;
  }) {
    const requirementsJson = JSON.stringify(data.requirements || []);
    const now = new Date();

    // Always mirror into memory store as well so seamless mid-session fallback preserves state
    const mirrorProjectToMemory = () => {
      const store = getMemoryStore();
      const existingMem = store.projects.get(data.id);
      if (existingMem) {
        const updated = {
          ...existingMem,
          name: data.name,
          description: data.description,
          requirements: requirementsJson,
          status: data.status || existingMem.status,
          type: data.type || existingMem.type,
          archived: data.archived !== undefined ? Boolean(data.archived) : Boolean(existingMem.archived),
          updatedAt: now,
        };
        store.projects.set(data.id, updated);
        return {
          ...updated,
          requirements: safeParseJson<string[]>(updated.requirements, []),
        };
      }
      const created = {
        id: data.id,
        userId: data.userId ?? null,
        name: data.name,
        description: data.description,
        requirements: requirementsJson,
        status: data.status || 'created',
        type: data.type || 'web',
        archived: Boolean(data.archived ?? false),
        createdAt: now,
        updatedAt: now,
      };
      store.projects.set(data.id, created);
      return {
        ...created,
        requirements: safeParseJson<string[]>(created.requirements, []),
      };
    };

    return this.withFallback(
      async (database) => {
        mirrorProjectToMemory();
        const existing = await database
          .select()
          .from(projects)
          .where(eq(projects.id, data.id))
          .limit(1);

        if (existing.length > 0) {
          const [updated] = await database
            .update(projects)
            .set({
              name: data.name,
              description: data.description,
              requirements: requirementsJson,
              status: data.status || existing[0].status,
              type: data.type || existing[0].type,
              archived:
                data.archived !== undefined
                  ? Boolean(data.archived)
                  : Boolean(existing[0].archived),
              updatedAt: now,
            })
            .where(eq(projects.id, data.id))
            .returning();
          return {
            ...updated,
            requirements: safeParseJson<string[]>(updated.requirements, []),
          };
        }

        const [created] = await database
          .insert(projects)
          .values({
            id: data.id,
            name: data.name,
            description: data.description,
            requirements: requirementsJson,
            status: data.status || 'created',
            type: data.type || 'web',
            archived: Boolean(data.archived ?? false),
            userId: data.userId || null,
          })
          .returning();

        return {
          ...created,
          requirements: safeParseJson<string[]>(created.requirements, []),
        };
      },
      mirrorProjectToMemory
    );
  }

  /**
   * Partial update of project (rename title and/or archive/restore)
   */
  static async patchProject(
    projectId: string,
    patch: { name?: string; archived?: boolean }
  ) {
    const now = new Date();

    const applyMemPatch = () => {
      const store = getMemoryStore();
      const existing = store.projects.get(projectId);
      if (!existing) return null;
      const updated = {
        ...existing,
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.archived !== undefined ? { archived: Boolean(patch.archived) } : {}),
        updatedAt: now,
      };
      store.projects.set(projectId, updated);
      return {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        requirements: safeParseJson<string[]>(updated.requirements, []),
        status: updated.status,
        type: updated.type || 'web',
        archived: Boolean(updated.archived),
        created_at: updated.createdAt.toISOString(),
        updated_at: updated.updatedAt.toISOString(),
      };
    };

    return this.withFallback(
      async (database) => {
        applyMemPatch();
        const existingRows = await database
          .select()
          .from(projects)
          .where(eq(projects.id, projectId))
          .limit(1);

        if (existingRows.length === 0) {
          return null;
        }

        const updatePayload: Record<string, any> = { updatedAt: now };
        if (patch.name !== undefined) {
          updatePayload.name = patch.name.trim();
        }
        if (patch.archived !== undefined) {
          updatePayload.archived = Boolean(patch.archived);
        }

        const [updated] = await database
          .update(projects)
          .set(updatePayload)
          .where(eq(projects.id, projectId))
          .returning();

        return {
          id: updated.id,
          name: updated.name,
          description: updated.description,
          requirements: safeParseJson<string[]>(updated.requirements, []),
          status: updated.status,
          type: updated.type || 'web',
          archived: Boolean(updated.archived),
          created_at: updated.createdAt?.toISOString() || now.toISOString(),
          updated_at: updated.updatedAt?.toISOString() || now.toISOString(),
        };
      },
      applyMemPatch
    );
  }

  /**
   * Permanently delete a project along with all its files, runs, events, test reports, and ProjectMemory
   */
  static async deleteProject(projectId: string): Promise<boolean> {
    const deleteFromMemory = () => {
      const store = getMemoryStore();
      const existed = store.projects.delete(projectId);
      store.projectMemories.delete(projectId);
      store.projectFiles = store.projectFiles.filter((f) => f.projectId !== projectId);
      store.events = store.events.filter((e) => e.projectId !== projectId);
      store.testReports = store.testReports.filter((r) => r.projectId !== projectId);
      for (const [runId, run] of store.runs.entries()) {
        if (run.projectId === projectId) {
          store.runs.delete(runId);
        }
      }
      return existed;
    };

    return this.withFallback(
      async (database) => {
        const memDeleted = deleteFromMemory();
        await database.delete(events).where(eq(events.projectId, projectId));
        await database.delete(testReports).where(eq(testReports.projectId, projectId));
        await database.delete(projectFiles).where(eq(projectFiles.projectId, projectId));
        await database.delete(projectMemories).where(eq(projectMemories.projectId, projectId));
        await database.delete(runs).where(eq(runs.projectId, projectId));
        const deletedRows = await database
          .delete(projects)
          .where(eq(projects.id, projectId))
          .returning();
        return memDeleted || deletedRows.length > 0;
      },
      deleteFromMemory
    );
  }

  /**
   * Bulk cleanup of sessions: 'archive_all' | 'delete_all' | 'delete_archived'
   * Optionally keeps `keepProjectId` untouched.
   */
  static async cleanupProjects(
    action: CleanupProjectsAction,
    keepProjectId?: string
  ): Promise<{ action: CleanupProjectsAction; affectedCount: number; affectedIds: string[] }> {
    const now = new Date();

    const executeInMemory = () => {
      const store = getMemoryStore();
      const affectedIds: string[] = [];

      for (const [id, proj] of Array.from(store.projects.entries())) {
        if (keepProjectId && id === keepProjectId) continue;

        if (action === 'archive_all') {
          if (!proj.archived) {
            store.projects.set(id, { ...proj, archived: true, updatedAt: now });
            affectedIds.push(id);
          }
        } else if (action === 'delete_all') {
          affectedIds.push(id);
        } else if (action === 'delete_archived') {
          if (proj.archived) {
            affectedIds.push(id);
          }
        }
      }

      if (action === 'delete_all' || action === 'delete_archived') {
        const toDelete = new Set(affectedIds);
        for (const id of toDelete) {
          store.projects.delete(id);
          store.projectMemories.delete(id);
        }
        if (toDelete.size > 0) {
          store.projectFiles = store.projectFiles.filter((f) => !toDelete.has(f.projectId));
          store.events = store.events.filter((e) => !toDelete.has(e.projectId));
          store.testReports = store.testReports.filter((r) => !toDelete.has(r.projectId));
          for (const [runId, run] of store.runs.entries()) {
            if (toDelete.has(run.projectId)) {
              store.runs.delete(runId);
            }
          }
        }
      }

      return { action, affectedCount: affectedIds.length, affectedIds };
    };

    return this.withFallback(
      async (database) => {
        executeInMemory();

        if (action === 'archive_all') {
          const whereCond = keepProjectId
            ? and(eq(projects.archived, false), ne(projects.id, keepProjectId))
            : eq(projects.archived, false);

          const updatedRows = await database
            .update(projects)
            .set({ archived: true, updatedAt: now })
            .where(whereCond)
            .returning();

          return {
            action,
            affectedCount: updatedRows.length,
            affectedIds: updatedRows.map((r) => r.id),
          };
        }

        // delete_all or delete_archived
        const selectCond =
          action === 'delete_archived'
            ? keepProjectId
              ? and(eq(projects.archived, true), ne(projects.id, keepProjectId))
              : eq(projects.archived, true)
            : keepProjectId
            ? ne(projects.id, keepProjectId)
            : undefined;

        const targetRows = selectCond
          ? await database.select({ id: projects.id }).from(projects).where(selectCond)
          : await database.select({ id: projects.id }).from(projects);

        const targetIds = targetRows.map((r) => r.id);
        if (targetIds.length > 0) {
          await database.delete(events).where(inArray(events.projectId, targetIds));
          await database.delete(testReports).where(inArray(testReports.projectId, targetIds));
          await database.delete(projectFiles).where(inArray(projectFiles.projectId, targetIds));
          await database
            .delete(projectMemories)
            .where(inArray(projectMemories.projectId, targetIds));
          await database.delete(runs).where(inArray(runs.projectId, targetIds));
          await database.delete(projects).where(inArray(projects.id, targetIds));
        }

        return {
          action,
          affectedCount: targetIds.length,
          affectedIds: targetIds,
        };
      },
      executeInMemory
    );
  }

  /**
   * Update project status
   */
  static async updateProjectStatus(projectId: string, status: string) {
    const now = new Date();
    const updateMem = () => {
      const store = getMemoryStore();
      const proj = store.projects.get(projectId);
      if (proj) {
        proj.status = status;
        proj.updatedAt = now;
      }
      return proj || null;
    };

    return this.withFallback(
      async (database) => {
        updateMem();
        const [updated] = await database
          .update(projects)
          .set({ status, updatedAt: now })
          .where(eq(projects.id, projectId))
          .returning();
        return updated || null;
      },
      updateMem
    );
  }

  /**
   * Get project by ID and latest run
   */
  static async getProjectWithLatestRun(projectId: string) {
    return this.withFallback(
      async (database) => {
        const projectList = await database
          .select()
          .from(projects)
          .where(eq(projects.id, projectId))
          .limit(1);

        if (projectList.length === 0) {
          return null;
        }

        const proj = projectList[0];
        const latestRuns = await database
          .select()
          .from(runs)
          .where(eq(runs.projectId, projectId))
          .orderBy(desc(runs.id))
          .limit(1);

        const latestRun = latestRuns[0] || null;

        return {
          project: {
            id: proj.id,
            name: proj.name,
            description: proj.description,
            requirements: safeParseJson<string[]>(proj.requirements, []),
            status: proj.status,
            type: proj.type || 'web',
            archived: Boolean(proj.archived),
            created_at: proj.createdAt?.toISOString() || new Date().toISOString(),
            updated_at: proj.updatedAt?.toISOString() || new Date().toISOString(),
          },
          latest_run: latestRun
            ? {
                id: latestRun.id,
                project_id: latestRun.projectId,
                stage: latestRun.stage,
                status: latestRun.status,
                attempts: latestRun.attempts,
                error: latestRun.error,
                updated_at: latestRun.updatedAt?.toISOString() || new Date().toISOString(),
                started_at: latestRun.startedAt?.toISOString() || null,
                cancel_requested: latestRun.cancelRequested,
                publish: latestRun.publish,
                deploy: latestRun.deploy,
              }
            : null,
        };
      },
      () => {
        const store = getMemoryStore();
        const proj = store.projects.get(projectId);
        if (!proj) {
          return null;
        }

        const projRuns = Array.from(store.runs.values())
          .filter((r) => r.projectId === projectId)
          .sort((a, b) => b.id - a.id);

        const latestRun = projRuns[0] || null;

        return {
          project: {
            id: proj.id,
            name: proj.name,
            description: proj.description,
            requirements: safeParseJson<string[]>(proj.requirements, []),
            status: proj.status,
            type: proj.type || 'web',
            archived: Boolean(proj.archived),
            created_at: proj.createdAt.toISOString(),
            updated_at: proj.updatedAt.toISOString(),
          },
          latest_run: latestRun
            ? {
                id: latestRun.id,
                project_id: latestRun.projectId,
                stage: latestRun.stage,
                status: latestRun.status,
                attempts: latestRun.attempts,
                error: latestRun.error,
                updated_at: latestRun.updatedAt.toISOString(),
                started_at: latestRun.startedAt.toISOString(),
                cancel_requested: latestRun.cancelRequested,
                publish: latestRun.publish,
                deploy: latestRun.deploy,
              }
            : null,
        };
      }
    );
  }

  /**
   * List runs for a project
   */
  static async listRuns(projectId: string, limit = 50) {
    return this.withFallback(
      async (database) => {
        const rows = await database
          .select()
          .from(runs)
          .where(eq(runs.projectId, projectId))
          .orderBy(desc(runs.id))
          .limit(limit);

        return rows.map((r) => ({
          id: r.id,
          project_id: r.projectId,
          stage: r.stage,
          status: r.status,
          attempts: r.attempts,
          error: r.error,
          updated_at: r.updatedAt?.toISOString() || new Date().toISOString(),
          started_at: r.startedAt?.toISOString() || null,
          cancel_requested: r.cancelRequested,
          publish: r.publish,
          deploy: r.deploy,
        }));
      },
      () => {
        const store = getMemoryStore();
        return Array.from(store.runs.values())
          .filter((r) => r.projectId === projectId)
          .sort((a, b) => b.id - a.id)
          .slice(0, limit)
          .map((r) => ({
            id: r.id,
            project_id: r.projectId,
            stage: r.stage,
            status: r.status,
            attempts: r.attempts,
            error: r.error,
            updated_at: r.updatedAt.toISOString(),
            started_at: r.startedAt.toISOString(),
            cancel_requested: r.cancelRequested,
            publish: r.publish,
            deploy: r.deploy,
          }));
      }
    );
  }

  /**
   * Create a new run
   */
  static async createRun(projectId: string, publish = false, deploy = false) {
    const now = new Date();

    const createMemRun = (forcedId?: number) => {
      const store = getMemoryStore();
      const id = forcedId ?? store.counters.runId++;
      if (forcedId !== undefined && forcedId >= store.counters.runId) {
        store.counters.runId = forcedId + 1;
      }
      const run = {
        id,
        projectId,
        stage: 'architect',
        status: 'queued',
        attempts: 1,
        error: null,
        cancelRequested: false,
        publish,
        deploy,
        startedAt: now,
        updatedAt: now,
      };
      store.runs.set(id, run);
      const proj = store.projects.get(projectId);
      if (proj) {
        proj.status = 'building';
        proj.updatedAt = now;
      }
      return run;
    };

    return this.withFallback(
      async (database) => {
        const [run] = await database
          .insert(runs)
          .values({
            projectId,
            stage: 'architect',
            status: 'queued',
            attempts: 1,
            publish,
            deploy,
            cancelRequested: false,
          })
          .returning();

        await database
          .update(projects)
          .set({ status: 'building', updatedAt: now })
          .where(eq(projects.id, projectId));

        createMemRun(run.id);
        return run;
      },
      () => createMemRun()
    );
  }

  /**
   * Update an existing run (stage, status, error, etc.)
   */
  static async updateRun(
    runId: number,
    patch: {
      stage?: string;
      status?: string;
      error?: string | null;
      attempts?: number;
      cancelRequested?: boolean;
    }
  ) {
    const now = new Date();
    const updateMem = () => {
      const store = getMemoryStore();
      const existing = store.runs.get(runId);
      if (!existing) return null;
      if (patch.stage !== undefined) existing.stage = patch.stage;
      if (patch.status !== undefined) existing.status = patch.status;
      if (patch.error !== undefined) existing.error = patch.error;
      if (patch.attempts !== undefined) existing.attempts = patch.attempts;
      if (patch.cancelRequested !== undefined) existing.cancelRequested = patch.cancelRequested;
      existing.updatedAt = now;
      return existing;
    };

    return this.withFallback(
      async (database) => {
        updateMem();
        const [updated] = await database
          .update(runs)
          .set({
            ...(patch.stage !== undefined ? { stage: patch.stage } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.error !== undefined ? { error: patch.error } : {}),
            ...(patch.attempts !== undefined ? { attempts: patch.attempts } : {}),
            ...(patch.cancelRequested !== undefined ? { cancelRequested: patch.cancelRequested } : {}),
            updatedAt: now,
          })
          .where(eq(runs.id, runId))
          .returning();
        return updated || null;
      },
      updateMem
    );
  }

  /**
   * Check whether a run has a pending cancellation request
   */
  static async isRunCancelled(runId: number): Promise<boolean> {
    return this.withFallback(
      async (database) => {
        const currentRun = await database
          .select({ cancelRequested: runs.cancelRequested })
          .from(runs)
          .where(eq(runs.id, runId))
          .limit(1);
        return Boolean(currentRun[0]?.cancelRequested);
      },
      () => {
        const store = getMemoryStore();
        return Boolean(store.runs.get(runId)?.cancelRequested);
      }
    );
  }

  /**
   * Request run cancellation
   */
  static async cancelRun(projectId: string, runId: number) {
    const now = new Date();
    const cancelMem = () => {
      const store = getMemoryStore();
      const run = store.runs.get(runId);
      if (!run || run.projectId !== projectId) return null;
      run.cancelRequested = true;
      run.status = 'cancelled';
      run.updatedAt = now;
      const proj = store.projects.get(projectId);
      if (proj) {
        proj.status = 'cancelled';
        proj.updatedAt = now;
      }
      return run;
    };

    return this.withFallback(
      async (database) => {
        cancelMem();
        const [run] = await database
          .update(runs)
          .set({
            cancelRequested: true,
            status: 'cancelled',
            updatedAt: now,
          })
          .where(and(eq(runs.id, runId), eq(runs.projectId, projectId)))
          .returning();

        await database
          .update(projects)
          .set({ status: 'cancelled', updatedAt: now })
          .where(eq(projects.id, projectId));

        return run || null;
      },
      cancelMem
    );
  }

  /**
   * Log an event
   */
  static async addEvent(data: {
    projectId: string;
    runId: number;
    type: string;
    stage: string;
    status: string;
    message: string;
    metadata?: any;
  }) {
    const now = new Date();
    const metadataStr = data.metadata ? JSON.stringify(data.metadata) : null;

    const addMemEvent = (forcedId?: number) => {
      const store = getMemoryStore();
      const id = forcedId ?? store.counters.eventId++;
      if (forcedId !== undefined && forcedId >= store.counters.eventId) {
        store.counters.eventId = forcedId + 1;
      }
      const ev = {
        id,
        projectId: data.projectId,
        runId: data.runId,
        type: data.type,
        stage: data.stage,
        status: data.status,
        message: data.message,
        metadata: metadataStr,
        createdAt: now,
      };
      store.events.push(ev);
      return {
        id: ev.id,
        type: ev.type,
        project_id: ev.projectId,
        run_id: ev.runId as number | null,
        timestamp: ev.createdAt.toISOString(),
        stage: ev.stage,
        status: ev.status,
        message: ev.message as string | null,
        metadata: data.metadata as Record<string, any> | undefined,
      };
    };

    return this.withFallback(
      async (database) => {
        const [ev] = await database
          .insert(events)
          .values({
            projectId: data.projectId,
            runId: data.runId,
            type: data.type,
            stage: data.stage,
            status: data.status,
            message: data.message,
            metadata: metadataStr,
          })
          .returning();

        addMemEvent(ev.id);

        return {
          id: ev.id,
          type: ev.type,
          project_id: ev.projectId,
          run_id: ev.runId,
          timestamp: ev.createdAt?.toISOString() || now.toISOString(),
          stage: ev.stage,
          status: ev.status,
          message: ev.message,
          metadata: ev.metadata
            ? safeParseJson<Record<string, any> | undefined>(ev.metadata, undefined)
            : undefined,
        };
      },
      () => addMemEvent()
    );
  }

  /**
   * Get events after an ID
   */
  static async getEvents(projectId: string, afterId = 0) {
    return this.withFallback(
      async (database) => {
        const condition =
          afterId > 0
            ? and(eq(events.projectId, projectId), gt(events.id, afterId))
            : eq(events.projectId, projectId);

        const rows = await database
          .select()
          .from(events)
          .where(condition)
          .orderBy(events.id)
          .limit(100);

        return rows.map((ev) => ({
          id: ev.id,
          type: ev.type,
          project_id: ev.projectId,
          run_id: ev.runId,
          timestamp: ev.createdAt?.toISOString() || new Date().toISOString(),
          stage: ev.stage,
          status: ev.status,
          message: ev.message,
          metadata: ev.metadata ? safeParseJson(ev.metadata, undefined) : undefined,
        }));
      },
      () => {
        const store = getMemoryStore();
        return store.events
          .filter((ev) => ev.projectId === projectId && ev.id > afterId)
          .sort((a, b) => a.id - b.id)
          .slice(0, 100)
          .map((ev) => ({
            id: ev.id,
            type: ev.type,
            project_id: ev.projectId,
            run_id: ev.runId,
            timestamp: ev.createdAt.toISOString(),
            stage: ev.stage,
            status: ev.status,
            message: ev.message,
            metadata: ev.metadata ? safeParseJson(ev.metadata, undefined) : undefined,
          }));
      }
    );
  }

  /**
   * Save or update project files
   */
  static async saveProjectFile(projectId: string, path: string, content: string) {
    const now = new Date();
    const saveMemFile = () => {
      const store = getMemoryStore();
      const existing = store.projectFiles.find(
        (f) => f.projectId === projectId && f.path === path
      );
      if (existing) {
        existing.content = content;
        existing.updatedAt = now;
        return existing;
      }
      const created = {
        id: store.counters.fileId++,
        projectId,
        path,
        content,
        createdAt: now,
        updatedAt: now,
      };
      store.projectFiles.push(created);
      return created;
    };

    return this.withFallback(
      async (database) => {
        saveMemFile();
        const existing = await database
          .select()
          .from(projectFiles)
          .where(and(eq(projectFiles.projectId, projectId), eq(projectFiles.path, path)))
          .limit(1);

        if (existing.length > 0) {
          const [updated] = await database
            .update(projectFiles)
            .set({ content, updatedAt: now })
            .where(eq(projectFiles.id, existing[0].id))
            .returning();
          return updated;
        }

        const [created] = await database
          .insert(projectFiles)
          .values({
            projectId,
            path,
            content,
          })
          .returning();

        return created;
      },
      saveMemFile
    );
  }

  /**
   * List files for a project
   */
  static async getFiles(projectId: string) {
    return this.withFallback(
      async (database) => {
        const rows = await database
          .select({ path: projectFiles.path })
          .from(projectFiles)
          .where(eq(projectFiles.projectId, projectId));

        return rows.map((r) => r.path);
      },
      () => {
        const store = getMemoryStore();
        return store.projectFiles
          .filter((f) => f.projectId === projectId)
          .map((f) => f.path);
      }
    );
  }

  /**
   * Get specific file content
   */
  static async getFileContent(projectId: string, filePath: string) {
    return this.withFallback(
      async (database) => {
        const rows = await database
          .select()
          .from(projectFiles)
          .where(and(eq(projectFiles.projectId, projectId), eq(projectFiles.path, filePath)))
          .limit(1);

        if (rows.length === 0) {
          return null;
        }

        return rows[0].content;
      },
      () => {
        const store = getMemoryStore();
        const found = store.projectFiles.find(
          (f) => f.projectId === projectId && f.path === filePath
        );
        return found ? found.content : null;
      }
    );
  }

  /**
   * Save test report
   */
  static async saveTestReport(data: {
    projectId: string;
    runId: number;
    tests: any[];
    testerFindings: string[];
    reviewerFindings: string[];
    repairs?: any[];
  }) {
    const now = new Date();
    const saveMemReport = () => {
      const store = getMemoryStore();
      const created = {
        id: store.counters.reportId++,
        projectId: data.projectId,
        runId: data.runId,
        testsJson: JSON.stringify(data.tests),
        testerFindings: JSON.stringify(data.testerFindings),
        reviewerFindings: JSON.stringify(data.reviewerFindings),
        repairsJson: JSON.stringify(data.repairs || []),
        createdAt: now,
      };
      store.testReports.push(created);
      return created;
    };

    return this.withFallback(
      async (database) => {
        saveMemReport();
        const [report] = await database
          .insert(testReports)
          .values({
            projectId: data.projectId,
            runId: data.runId,
            testsJson: JSON.stringify(data.tests),
            testerFindings: JSON.stringify(data.testerFindings),
            reviewerFindings: JSON.stringify(data.reviewerFindings),
            repairsJson: JSON.stringify(data.repairs || []),
          })
          .returning();

        return report;
      },
      saveMemReport
    );
  }

  /**
   * Get tests report for project
   */
  static async getTests(projectId: string) {
    return this.withFallback(
      async (database) => {
        const rows = await database
          .select()
          .from(testReports)
          .where(eq(testReports.projectId, projectId))
          .orderBy(desc(testReports.id))
          .limit(1);

        if (rows.length === 0) {
          return {
            project_id: projectId,
            run_id: null,
            tests: [],
            tester_findings: [],
            reviewer_findings: [],
            repairs: [],
          };
        }

        const r = rows[0];
        return {
          project_id: r.projectId,
          run_id: r.runId,
          tests: safeParseJson<any[]>(r.testsJson, []),
          tester_findings: safeParseJson<string[]>(r.testerFindings, []),
          reviewer_findings: safeParseJson<string[]>(r.reviewerFindings, []),
          repairs: safeParseJson<any[]>(r.repairsJson, []),
        };
      },
      () => {
        const store = getMemoryStore();
        const reports = store.testReports
          .filter((r) => r.projectId === projectId)
          .sort((a, b) => b.id - a.id);

        if (reports.length === 0) {
          return {
            project_id: projectId,
            run_id: null,
            tests: [],
            tester_findings: [],
            reviewer_findings: [],
            repairs: [],
          };
        }

        const r = reports[0];
        return {
          project_id: r.projectId,
          run_id: r.runId,
          tests: safeParseJson<any[]>(r.testsJson, []),
          tester_findings: safeParseJson<string[]>(r.testerFindings, []),
          reviewer_findings: safeParseJson<string[]>(r.reviewerFindings, []),
          repairs: safeParseJson<any[]>(r.repairsJson, []),
        };
      }
    );
  }

  // ---------------------------------------------------------------------------
  // Contextual Project Memory (PostgreSQL + In-Memory Store)
  // ---------------------------------------------------------------------------

  static async getProjectMemory(projectId: string): Promise<ProjectMemory> {
    const createDefaultMemory = (): ProjectMemory => ({
      projectId,
      contextSummary: '',
      validatedDecisions: [],
      customNotes: '',
      resolvedErrors: [],
      deliberationNotes: [],
      conversationHistory: [],
      timeline: [],
      activeSkillIds: [],
      updatedAt: new Date().toISOString(),
    });

    return this.withFallback(
      async (database) => {
        const rows = await database
          .select()
          .from(projectMemories)
          .where(eq(projectMemories.projectId, projectId))
          .limit(1);

        if (rows.length > 0) {
          const parsed = safeParseJson<ProjectMemory>(
            rows[0].memoryJson,
            createDefaultMemory()
          );
          getMemoryStore().projectMemories.set(projectId, parsed);
          return parsed;
        }

        const memExisting = getMemoryStore().projectMemories.get(projectId);
        return memExisting || createDefaultMemory();
      },
      () => {
        const store = getMemoryStore();
        const existing = store.projectMemories.get(projectId);
        if (existing) return existing;
        const fresh = createDefaultMemory();
        store.projectMemories.set(projectId, fresh);
        return fresh;
      }
    );
  }

  static async saveProjectMemory(
    projectId: string,
    patch: Partial<Omit<ProjectMemory, 'projectId'>>
  ): Promise<ProjectMemory> {
    const current = await this.getProjectMemory(projectId);
    const now = new Date();
    const merged: ProjectMemory = {
      ...current,
      ...patch,
      projectId,
      updatedAt: now.toISOString(),
    };

    const saveMem = () => {
      getMemoryStore().projectMemories.set(projectId, merged);
      return merged;
    };

    return this.withFallback(
      async (database) => {
        saveMem();
        const serialized = JSON.stringify(merged);
        const existing = await database
          .select()
          .from(projectMemories)
          .where(eq(projectMemories.projectId, projectId))
          .limit(1);

        if (existing.length > 0) {
          await database
            .update(projectMemories)
            .set({ memoryJson: serialized, updatedAt: now })
            .where(eq(projectMemories.projectId, projectId));
        } else {
          await database.insert(projectMemories).values({
            projectId,
            memoryJson: serialized,
            updatedAt: now,
          });
        }
        return merged;
      },
      saveMem
    );
  }

  /**
   * Append or update an item inside `memory.timeline` (capped to last 80 entries)
   */
  static async upsertTimelineItem(
    projectId: string,
    item: ThreadTimelineItem
  ): Promise<ProjectMemory> {
    const current = await this.getProjectMemory(projectId);
    const list = [...(current.timeline || [])];
    const idx = list.findIndex((existing) => existing.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    return this.saveProjectMemory(projectId, {
      timeline: list.slice(-80),
    });
  }

  // ---------------------------------------------------------------------------
  // Custom Skills Management (PostgreSQL + In-Memory Store)
  // ---------------------------------------------------------------------------

  static async listSkills(): Promise<Skill[]> {
    return this.withFallback(
      async (database) => {
        const rows = await database
          .select()
          .from(skills)
          .orderBy(desc(skills.updatedAt));

        const store = getMemoryStore();
        for (const r of rows) {
          const sk: Skill = {
            id: r.id,
            name: r.name,
            description: r.description,
            instructions: r.instructions,
            activationMode: (r.activationMode as SkillActivationMode) || 'auto',
            capabilities: safeParseJson<SkillCapability[]>(r.capabilitiesJson, []),
            enabled: r.enabled,
            createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
            updatedAt: r.updatedAt?.toISOString() || new Date().toISOString(),
          };
          store.skills.set(sk.id, sk);
        }

        return Array.from(store.skills.values()).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      },
      () => {
        const store = getMemoryStore();
        return Array.from(store.skills.values()).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      }
    );
  }

  static async upsertSkill(input: {
    id?: string;
    name: string;
    description: string;
    instructions: string;
    activationMode?: SkillActivationMode;
    capabilities?: SkillCapability[];
    enabled?: boolean;
  }): Promise<Skill> {
    const now = new Date();
    const id = input.id?.trim() || `skill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const store = getMemoryStore();
    const prev = store.skills.get(id);

    const skillObj: Skill = {
      id,
      name: input.name.trim(),
      description: input.description.trim(),
      instructions: input.instructions.trim(),
      activationMode: input.activationMode || prev?.activationMode || 'auto',
      capabilities: input.capabilities ?? prev?.capabilities ?? ['Code & Refactoring'],
      enabled: input.enabled !== undefined ? input.enabled : prev?.enabled ?? true,
      createdAt: prev?.createdAt || now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const saveMem = () => {
      store.skills.set(id, skillObj);
      return skillObj;
    };

    return this.withFallback(
      async (database) => {
        saveMem();
        const existing = await database
          .select()
          .from(skills)
          .where(eq(skills.id, id))
          .limit(1);

        if (existing.length > 0) {
          await database
            .update(skills)
            .set({
              name: skillObj.name,
              description: skillObj.description,
              instructions: skillObj.instructions,
              activationMode: skillObj.activationMode,
              capabilitiesJson: JSON.stringify(skillObj.capabilities),
              enabled: skillObj.enabled,
              updatedAt: now,
            })
            .where(eq(skills.id, id));
        } else {
          await database.insert(skills).values({
            id: skillObj.id,
            name: skillObj.name,
            description: skillObj.description,
            instructions: skillObj.instructions,
            activationMode: skillObj.activationMode,
            capabilitiesJson: JSON.stringify(skillObj.capabilities),
            enabled: skillObj.enabled,
            createdAt: now,
            updatedAt: now,
          });
        }
        return skillObj;
      },
      saveMem
    );
  }

  static async deleteSkill(skillId: string): Promise<boolean> {
    const deleteMem = () => getMemoryStore().skills.delete(skillId);

    return this.withFallback(
      async (database) => {
        const removedMem = deleteMem();
        const deleted = await database
          .delete(skills)
          .where(eq(skills.id, skillId))
          .returning();
        return removedMem || deleted.length > 0;
      },
      deleteMem
    );
  }

  /**
   * Select active Skills for a given task context based on activationMode & capabilities
   */
  static async resolveActiveSkillsForTask(
    taskText: string,
    targetCapabilities: SkillCapability[],
    manualSkillIds: string[] = []
  ): Promise<Skill[]> {
    const allSkills = await this.listSkills();
    const lowerTask = taskText.toLowerCase();
    const taskPlan = detectStackPlan({ name: taskText, description: taskText });

    return allSkills.filter((sk) => {
      if (!sk.enabled) return false;
      if (sk.activationMode === 'always') return true;
      if (sk.activationMode === 'manual') {
        return manualSkillIds.includes(sk.id);
      }
      // activationMode === 'auto': match capability overlap or keyword relevance
      if (manualSkillIds.includes(sk.id)) return true;

      // Stack affinity guard: a React/TypeScript skill is never injected into a
      // static HTML, Python, Node or documentation request (and vice-versa).
      if (
        !isSkillStackCompatible(
          `${sk.name} ${sk.description} ${sk.instructions}`,
          taskPlan.stack
        )
      ) {
        return false;
      }

      const capOverlap = sk.capabilities.some((c) => targetCapabilities.includes(c));
      if (capOverlap) return true;
      const words = `${sk.name} ${sk.description}`
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 4);
      return words.some((w) => lowerTask.includes(w));
    });
  }
}
