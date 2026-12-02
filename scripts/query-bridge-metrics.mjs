#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const command = process.argv[2] || "summary";
const limit = Math.max(1, Math.min(Number.parseInt(process.argv[3] || "25", 10) || 25, 200));
if (command === "codex-cohort" || command === "codex-retention") {
  const {observationPaths,readObservationEpoch}=await import("./codex-observation-store.mjs");
  const {queryCohort,retentionReview}=await import("./codex-observation-cohorts.mjs");
  const paths=observationPaths();
  const result=command==="codex-cohort"
    ?queryCohort(process.argv[3],{paths})
    :retentionReview({paths,epoch:readObservationEpoch(paths),days:process.argv[3]===undefined?180:Number(process.argv[3]),softBytes:process.argv[4]===undefined?64*1024*1024:Number(process.argv[4])*1024*1024});
  console.log(JSON.stringify(result));process.exit(0);
}
if(command==="codex-native"){
  const {queryNativeObservations}=await import("./codex-native-observation-store.mjs");
  console.log(JSON.stringify(queryNativeObservations({scope:process.argv[4]||"active",days:process.argv[5]===undefined?30:Number(process.argv[5]),limit:Math.min(limit,100),traceId:process.argv[6]||null})));
  process.exit(0);
}
if (command === "codex") {
  const {queryCodexObservations}=await import("./codex-observation-store.mjs");
  const scope=process.argv[4]||"active";
  const days=process.argv[5]===undefined?30:Number(process.argv[5]);
  const threshold=process.argv[6]===undefined||process.argv[6]===""?null:Number(process.argv[6]);
  const traceId=process.argv[7]||null;
  console.log(JSON.stringify(queryCodexObservations({scope,days,limit:Math.min(limit,100),uncachedThreshold:threshold,traceId})));
  process.exit(0);
}
const dbPath = path.resolve(process.env.BRIDGE_MCP_METRICS_SQLITE || "data/bridge-metrics.sqlite");

if (!fs.existsSync(dbPath)) {
  console.error(`Metrics database not found: ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
const operationalWhere = "tool NOT LIKE '__test_%' AND tool <> 'metrics_regression'";

if (command === "status") {
  const row = db.prepare(`SELECT COUNT(*) AS calls, MIN(started_at) AS first_started_at, MAX(started_at) AS last_started_at FROM tool_calls WHERE ${operationalWhere}`).get();
  console.log(JSON.stringify({ dbPath, ...row }, null, 2));
} else if (command === "recent") {
  const rows = db.prepare(`
    SELECT started_at, duration_ms, tool, ok, error, input_keys, output_chars, pid
    FROM tool_calls
    WHERE ${operationalWhere}
    ORDER BY started_at DESC
    LIMIT ?
  `).all(limit);
  console.table(rows);
} else if (command === "errors") {
  const rows = db.prepare(`
    SELECT started_at, duration_ms, tool, error, input_keys, pid
    FROM tool_calls
    WHERE ok = 0 AND ${operationalWhere}
    ORDER BY started_at DESC
    LIMIT ?
  `).all(limit);
  console.table(rows);
} else {
  const rows = db.prepare(`
    SELECT tool, calls, ok_calls, error_calls, avg_duration_ms, max_duration_ms, last_started_at
    FROM tool_call_summary
    WHERE ${operationalWhere}
    ORDER BY calls DESC, tool ASC
    LIMIT ?
  `).all(limit);
  console.table(rows);
}
