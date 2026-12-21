import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

type StatementSync = {
  run: (...args: unknown[]) => unknown;
  get: (...args: unknown[]) => Record<string, unknown> | undefined;
  all: (...args: unknown[]) => Record<string, unknown>[];
};
type SchemaDatabase = {
  exec: (sql: string) => void;
  prepare: (sql: string) => unknown;
};
type DatabaseSync = {
  exec: (sql: string) => void;
  prepare: (sql: string) => StatementSync;
  close: () => void;
};
type SqliteModule = {
  DatabaseSync: new (filename: string, options?: { readOnly?: boolean }) => DatabaseSync;
};

const require = createRequire(import.meta.url);

export function loadObservabilitySqlite(): SqliteModule | null {
  try {
    return require("node:sqlite") as SqliteModule;
  } catch {
    return null;
  }
}

function tableColumns(database: SchemaDatabase, table: string): Set<string> {
  const statement = database.prepare(`PRAGMA table_info(${table})`) as {
    all: () => Record<string, unknown>[];
  };
  return new Set(statement.all()
    .flatMap((row) => typeof row.name === "string" ? [row.name] : []));
}

export function ensureMetricsSqliteSchema(database: SchemaDatabase): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS tool_calls (
      id TEXT PRIMARY KEY,
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      tool TEXT NOT NULL,
      ok INTEGER NOT NULL,
      error TEXT,
      input_keys TEXT,
      output_chars INTEGER NOT NULL,
      server_name TEXT NOT NULL,
      server_version TEXT NOT NULL,
      pid INTEGER NOT NULL,
      hostname TEXT NOT NULL,
      platform TEXT NOT NULL,
      cwd TEXT NOT NULL,
      observability_epoch TEXT,
      runtime_boot_id TEXT,
      trace_id TEXT,
      workflow_key TEXT,
      task_key TEXT,
      caller TEXT,
      model TEXT,
      reasoning_effort TEXT,
      client_name TEXT,
      session_key TEXT,
      host_parent_session_key TEXT,
      project TEXT,
      related_project TEXT,
      routing_status TEXT,
      mssr_eligible INTEGER,
      operation_subject TEXT,
      result_ok INTEGER,
      result_code INTEGER,
      result_status TEXT,
      host_agent TEXT,
      host_variant TEXT,
      message_key TEXT,
      call_key TEXT,
      project_key TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_tool_calls_started_at ON tool_calls(started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_tool_started_at ON tool_calls(tool, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_ok ON tool_calls(ok);
    CREATE VIEW IF NOT EXISTS tool_call_summary AS
      SELECT
        tool,
        COUNT(*) AS calls,
        SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS ok_calls,
        SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS error_calls,
        ROUND(AVG(duration_ms), 2) AS avg_duration_ms,
        MAX(duration_ms) AS max_duration_ms,
        MAX(started_at) AS last_started_at
      FROM tool_calls
      GROUP BY tool;
  `);
  const columns = tableColumns(database, "tool_calls");
  const additions = [
    ["observability_epoch", "TEXT"],
    ["runtime_boot_id", "TEXT"],
    ["trace_id", "TEXT"],
    ["workflow_key", "TEXT"],
    ["task_key", "TEXT"],
    ["caller", "TEXT"],
    ["model", "TEXT"],
    ["reasoning_effort", "TEXT"],
    ["client_name", "TEXT"],
    ["session_key", "TEXT"],
    ["host_parent_session_key", "TEXT"],
    ["project", "TEXT"],
    ["related_project", "TEXT"],
    ["routing_status", "TEXT"],
    ["mssr_eligible", "INTEGER"],
    ["operation_subject", "TEXT"],
    ["result_ok", "INTEGER"],
    ["result_code", "INTEGER"],
    ["result_status", "TEXT"],
    ["host_agent", "TEXT"],
    ["host_variant", "TEXT"],
    ["message_key", "TEXT"],
    ["call_key", "TEXT"],
    ["project_key", "TEXT"],
  ] as const;
  for (const [name, type] of additions) {
    if (!columns.has(name)) database.exec(`ALTER TABLE tool_calls ADD COLUMN ${name} ${type};`);
  }
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_tool_calls_epoch_started_at ON tool_calls(observability_epoch, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_profile ON tool_calls(caller, model, reasoning_effort, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_trace_id ON tool_calls(trace_id);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_workflow_key ON tool_calls(workflow_key, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_runtime_boot_id ON tool_calls(runtime_boot_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_task_key ON tool_calls(task_key, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_client_name ON tool_calls(client_name, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_session_key ON tool_calls(session_key, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_host_parent_session_key ON tool_calls(host_parent_session_key, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_project ON tool_calls(project, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_related_project ON tool_calls(related_project, started_at);
    CREATE INDEX IF NOT EXISTS idx_tool_calls_routing_status ON tool_calls(routing_status, started_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tool_calls_call_key ON tool_calls(call_key) WHERE call_key IS NOT NULL AND call_key <> 'unknown';
    CREATE INDEX IF NOT EXISTS idx_tool_calls_host_agent ON tool_calls(host_agent, started_at);
  `);
}

export function ensureMssrSqliteSchema(database: SchemaDatabase): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS mssr_events (
      id TEXT PRIMARY KEY,
      occurred_at TEXT NOT NULL,
      trace_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      caller TEXT,
      stage TEXT,
      classification_mode TEXT,
      skill_name TEXT,
      required INTEGER,
      ok INTEGER,
      task_hash TEXT,
      details_json TEXT NOT NULL,
      server_name TEXT NOT NULL,
      server_version TEXT NOT NULL,
      pid INTEGER NOT NULL,
      hostname TEXT NOT NULL,
      platform TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mssr_events_occurred_at ON mssr_events(occurred_at);
    CREATE INDEX IF NOT EXISTS idx_mssr_events_trace ON mssr_events(trace_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_mssr_events_type ON mssr_events(event_type, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_mssr_events_skill ON mssr_events(skill_name, occurred_at);
  `);
}

export function ensureObservabilitySqliteSchema(database: SchemaDatabase): void {
  ensureMetricsSqliteSchema(database);
  ensureMssrSqliteSchema(database);
}

export function initializeObservabilitySqliteSchema(sqlitePath: string): void {
  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  const sqlite = loadObservabilitySqlite();
  if (!sqlite) throw new Error("node:sqlite is unavailable");
  const database = new sqlite.DatabaseSync(sqlitePath);
  try {
    database.exec(`
      PRAGMA busy_timeout = 100;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA wal_autocheckpoint = 0;
    `);
    ensureObservabilitySqliteSchema(database);
  } finally {
    database.close();
  }
}
