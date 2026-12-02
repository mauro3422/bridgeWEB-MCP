import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-friction-identity-"));
process.env.BRIDGE_MCP_METRICS_DIR = sandbox;
process.env.BRIDGE_MCP_METRICS_SQLITE = path.join(sandbox, "bridge-metrics.sqlite");
process.env.BRIDGE_MCP_LOG_DIR = sandbox;
process.env.BRIDGE_MCP_MSSR_EVENTS_JSONL = path.join(sandbox, "mssr-events.jsonl");
const metrics = await import("../dist/metrics.js");
const observatory = await import("../dist/mssr-observatory.js");
const persistence = await import("../dist/observability-persistence.js");
const { DatabaseSync } = await import("node:sqlite");
const { buildBridgeToolFrictionProjection } = await import("../dist/mssr-tool-friction.js");
const { buildToolAudit } = await import("../dist/tool-audit.js");
const longKey = "job-" + "x".repeat(100) + "-exact";
const route = (traceId, taskKey) => observatory.recordMssrRoute({
  traceId, action: "plan", task: "Isolated identity fixture",
  route: { caller: "chatgpt-web", stage: "start", workflowKey: "fixture", taskKey },
});
const fail = (tool, traceId, taskKey) => {
  const metric = metrics.beginToolMetric(tool, {}, { traceId, taskKey, workflowKey: "fixture" });
  metrics.finishToolMetric(metric, false, 0, "Unknown terminal session: fixture");
  return metric;
};
try {
  route("fixture-exact-trace", longKey);
  const exact = fail("fixture_exact", "fixture-exact-trace", longKey);
  assert.equal(exact.taskKey, longKey);
  route("fixture-truncated-trace", longKey);
  fail("fixture_truncated", "fixture-truncated-trace", longKey.slice(0,80));
  fail("fixture_unrouted", "fixture-unrouted-trace", "task-unrouted");
  route("fixture-mismatch-trace", "task-original");
  fail("fixture_mismatch", "fixture-mismatch-trace", "task-other");
  route("fixture-conflict-trace", "task-conflict-a");
  route("fixture-conflict-trace", "task-conflict-b");
  fail("fixture_conflict", "fixture-conflict-trace", "task-conflict-a");
  const censoredKey = "task-" + "x".repeat(100);
  route("fixture-censored-trace", censoredKey);
  fail("fixture_censored", "fixture-censored-trace", censoredKey);
  route("fixture-unknown-trace", "unknown");
  fail("fixture_unknown", "fixture-unknown-trace", "unknown");
  route("fixture-late-trace", "task-late");
  const late = fail("fixture_late", "fixture-late-trace", "task-late");
  for (let i = 0; i < 25; i++) {
    route("fixture-shared-" + i, "job-shared");
    fail("fixture_shared", "fixture-shared-" + i, "job-shared");
    route("fixture-independent-" + i, "job-independent-" + i);
    fail("fixture_independent", "fixture-independent-" + i, "job-independent-" + i);
    fail("fixture_legacy", "fixture-legacy-" + i, undefined);
  }
  assert.equal(persistence.closeObservabilityPersistenceForTests(30000), true, "flush durable fixtures");
  const db = new DatabaseSync(process.env.BRIDGE_MCP_METRICS_SQLITE);
  try {
    db.prepare("UPDATE mssr_events SET occurred_at = ? WHERE trace_id = ?").run(
      new Date(late.startedAtMs + 1000).toISOString(), "fixture-late-trace");
  } finally { db.close(); }
  const rows = metrics.getToolFrictionMetrics(30, "all").rows;
  const byTool = new Map(rows.map(row => [row.toolName,row]));
  for (const name of ["exact","truncated","unrouted","mismatch","conflict","unknown","late","censored"]) {
    assert.ok(byTool.has("fixture_" + name), "fixture must exist: " + name);
    assert.equal(byTool.get("fixture_" + name).taskKey, name === "exact" ? longKey : undefined, name);
  }
  const friction = buildBridgeToolFrictionProjection(metrics.getToolFrictionMetrics(30, "all"));
  const toolNames = ["fixture_shared", "fixture_independent", "fixture_legacy"];
  const audit = buildToolAudit(toolNames.map(name => ({
    name, description: "Isolated fixture", inputSchema: {}, annotations: {readOnlyHint:true},
    metadata: {role:"dedicated",family:"fixture",lifecycle:"stable"},
  })), metrics.getToolAuditMetrics(30, "all"), {view:"needs-attention",limit:20}, friction);
  const clusters = new Map(audit.maintenanceFriction.clusters.map(row => [row.toolName,row]));
  for (const [name, tasks, unknown, level] of [
    ["fixture_shared",1,0,"review"], ["fixture_independent",25,0,"error"], ["fixture_legacy",0,25,"review"],
  ]) {
    const row = clusters.get(name);
    assert.ok(row, name);
    assert.equal(row.occurrenceCount,25,name);
    assert.equal(row.distinctTraceCount,25,name);
    assert.equal(row.distinctTaskCount,tasks,name);
    assert.equal(row.taskUnknownOccurrenceCount,unknown,name);
    assert.equal(row.taskIdentifiedOccurrenceCount,25-unknown,name);
    assert.equal(row.distinctUnattributedTraceCount,unknown,name);
    assert.equal(row.level,level,name);
    assert.equal(row.reasonCodes.includes("high-recurrence"),name==="fixture_independent",name);
  }
  assert.ok(!JSON.stringify(audit).includes("job-independent-"), "public audit exposes counts, not task keys");
  console.log("Bridge friction task identity: 8 isolated SQLite cases and 3 end-to-end recurrence cohorts PASS");
} finally {
  observatory.closeMssrObservatoryForTests();
  metrics.closeMetricsForTests();
  fs.rmSync(sandbox,{recursive:true,force:true});
}
