import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

export interface InMemoryUser {
  id: number;
  uid: string;
  email: string;
  createdAt: Date;
}

export interface InMemoryProject {
  id: string;
  userId: number | null;
  name: string;
  description: string;
  requirements: string; // JSON stringified array
  status: string;
  type: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface InMemoryRun {
  id: number;
  projectId: string;
  stage: string;
  status: string;
  attempts: number;
  error: string | null;
  cancelRequested: boolean;
  publish: boolean;
  deploy: boolean;
  startedAt: Date;
  updatedAt: Date;
}

export interface InMemoryEvent {
  id: number;
  projectId: string;
  runId: number | null;
  type: string;
  stage: string;
  status: string;
  message: string | null;
  metadata: string | null;
  createdAt: Date;
}

export interface InMemoryProjectFile {
  id: number;
  projectId: string;
  path: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface InMemoryTestReport {
  id: number;
  projectId: string;
  runId: number | null;
  testsJson: string;
  testerFindings: string;
  reviewerFindings: string;
  repairsJson: string;
  createdAt: Date;
}

export interface InMemoryStore {
  users: Map<string, InMemoryUser>;
  projects: Map<string, InMemoryProject>;
  runs: Map<number, InMemoryRun>;
  events: InMemoryEvent[];
  projectFiles: InMemoryProjectFile[];
  testReports: InMemoryTestReport[];
  counters: {
    userId: number;
    runId: number;
    eventId: number;
    fileId: number;
    reportId: number;
  };
}

declare global {
  var _postgresPool: Pool | undefined;
  var _astraforgeMemoryStore: InMemoryStore | undefined;
  var _astraforgeForceMemoryFallback: boolean | undefined;
}

export const hasPostgresConfig = (): boolean => {
  if (global._astraforgeForceMemoryFallback) {
    return false;
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const sqlHost = process.env.SQL_HOST?.trim();
  const sqlDbName = process.env.SQL_DB_NAME?.trim();
  return Boolean(databaseUrl || (sqlHost && sqlDbName));
};

export const markPostgresUnavailable = (reason?: unknown): void => {
  if (!global._astraforgeForceMemoryFallback) {
    global._astraforgeForceMemoryFallback = true;
    const detail = reason instanceof Error ? reason.message : String(reason || 'unknown error');
    console.warn(`[AstraForge DB] PostgreSQL unavailable (${detail}). Switched to in-memory fallback store.`);
  }
};

export const isUsingMemoryFallback = (): boolean => {
  return !hasPostgresConfig();
};

export const getMemoryStore = (): InMemoryStore => {
  if (!global._astraforgeMemoryStore) {
    global._astraforgeMemoryStore = {
      users: new Map(),
      projects: new Map(),
      runs: new Map(),
      events: [],
      projectFiles: [],
      testReports: [],
      counters: {
        userId: 1,
        runId: 1,
        eventId: 1,
        fileId: 1,
        reportId: 1,
      },
    };
  }
  return global._astraforgeMemoryStore;
};

export const createPool = (): Pool | null => {
  if (!hasPostgresConfig()) {
    return null;
  }

  if (!global._postgresPool) {
    const connectionString = process.env.DATABASE_URL?.trim();
    global._postgresPool = connectionString
      ? new Pool({
          connectionString,
          max: 10,
          connectionTimeoutMillis: 5000,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 10,
          connectionTimeoutMillis: 5000,
        });

    global._postgresPool.on('error', (err) => {
      console.warn('[AstraForge DB] Idle PostgreSQL client error:', err.message);
      markPostgresUnavailable(err);
    });
  }

  return global._postgresPool;
};

const pool = createPool();

export const db: NodePgDatabase<typeof schema> | null = pool
  ? drizzle(pool, { schema })
  : null;
