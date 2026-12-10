import { appendFileSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RUNTIME_BOOT_ID } from "./runtime-identity.js";

// Startup receipts deliberately carry phase names and bounded categories only.
// Never persist arguments, environment contents, errors, tokens or payloads here.
const phases = [
  "module-graph-ready", "main-enter", "telemetry-token-ready",
  "snapshot-cache-restored", "schedulers-configured", "listen-ready",
  "storage-initializing", "storage-ready", "storage-failed",
  "listen-failed", "startup-failed",
] as const;
type Phase = typeof phases[number];
const MAX_RECEIPTS = 32;
const MAX_PHASES = phases.length;
const FILE_PATTERN = /^http-startup-[a-f0-9-]{36}\.jsonl$/;
let file: string | undefined;
let unavailable = false;
const seen = new Set<Phase>();

function category(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String(error.code) : "";
  if (["EACCES","EPERM","EADDRINUSE","ENOENT","ENOSPC","EMFILE","ENOMEM","EBUSY"].includes(code)) return code;
  const msg = error instanceof Error ? error.message : "";
  if (/sqlite_busy|database is (?:busy|locked)|database table is locked/i.test(msg)) return "sqlite-contention";
  if (/timeout|timed out|exceeded \d+ms/i.test(msg)) return "timeout";
  return "other";
}

function prune(dir: string, current: string): void {
  try {
    const entries = readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isFile() && FILE_PATTERN.test(e.name))
      .map(e => ({ name: e.name, time: statSync(path.join(dir, e.name)).mtimeMs }))
      .sort((a,b) => b.time-a.time);
    for (const entry of entries.filter(e => e.name !== current).slice(MAX_RECEIPTS - 1)) {
      try { unlinkSync(path.join(dir, entry.name)); } catch { /* best effort */ }
    }
  } catch { /* telemetry must never block readiness */ }
}

export function recordHttpStartupPhase(phase: Phase, error?: unknown): void {
  if (unavailable || !phases.includes(phase) || seen.has(phase) || seen.size >= MAX_PHASES) return;
  try {
    const row = JSON.stringify({
      schemaVersion: 1, bootId: RUNTIME_BOOT_ID, pid: process.pid,
      observedAt: new Date().toISOString(), uptimeMs: Math.round(process.uptime() * 1000),
      phase, ...(error === undefined ? {} : { errorCategory: category(error) }),
    }) + "\n";
    if (!file) {
      const dir = path.resolve(process.env.BRIDGE_MCP_LOG_DIR || path.join(process.cwd(), "logs"), "http-startup");
      mkdirSync(dir, { recursive: true });
      const name = "http-startup-" + RUNTIME_BOOT_ID + ".jsonl";
      const target = path.join(dir, name);
      writeFileSync(target, row, { flag: "wx", encoding: "utf8" });
      file = target;
      prune(dir, name);
    } else {
      appendFileSync(file, row, { encoding: "utf8" });
    }
    seen.add(phase);
  } catch {
    unavailable = true;
    // Preserve runtime behavior even if the log directory is inaccessible.
  }
}
