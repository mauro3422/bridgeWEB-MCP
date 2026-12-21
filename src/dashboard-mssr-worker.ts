import { readdir } from "node:fs/promises";
import path from "node:path";
import { parentPort } from "node:worker_threads";

import { buildCapabilityInventory, buildHumanCockpitSnapshot, collectCockpitGitStates, collectWeeklyGitStates } from "./dashboard-cockpit.js";
import {
  buildContextInventoryCacheState,
  buildContextInventoryRollingWindow,
  contextInventoryRefreshDecision,
  loadContextInventoryCacheState,
  persistContextInventoryCacheState,
  type ContextInventoryCacheState,
} from "./context-inventory-cache.js";
import { compactMssrSummaryForDashboard } from "./dashboard-snapshot.js";
import {
  getMetricsDashboardSnapshot,
  getMetricsErrors,
  getMetricsOverview,
  getMetricsSummary,
  getMetricsTimeline,
  getRecentMetrics,
} from "./metrics.js";
import { queryMssrObservatory } from "./mssr-observatory.js";
import { refreshMssrObservabilityEpochCache } from "./mssr-observability-epoch.js";
import { queryCodexObservationProjection } from "./codex-observation-projection.js";
import type { BridgeToolSchema } from "./tools/types.js";
import type { ToolAuditView } from "./tool-audit.js";
import { getMetricsVisualization, type MetricsVisualizationKind } from "./visualizations.js";
import { getSkillHealthReport } from "./skill-health.js";
import { getProjectHealthReport } from "./project-health.js";
import { getRuntimeHealthReport } from "./runtime-health.js";
import { buildRegisteredToolAudit, getDefaultToolAudit, getDefaultToolCatalog } from "./tool-registry.js";

const CONTEXT_INVENTORY_STATE_PATH = path.resolve(
  process.env.BRIDGE_MCP_CONTEXT_INVENTORY_STATE
    || path.join(process.env.BRIDGE_MCP_METRICS_DIR || path.join(process.cwd(), "data"), "context-inventory-state.json"),
);
const parsedContextInventoryMaxAgeMs = Number(process.env.BRIDGE_MCP_CONTEXT_INVENTORY_MAX_AGE_MS ?? 60 * 60 * 1000);
const CONTEXT_INVENTORY_MAX_AGE_MS = Number.isFinite(parsedContextInventoryMaxAgeMs)
  ? Math.max(60_000, Math.floor(parsedContextInventoryMaxAgeMs))
  : 60 * 60 * 1000;
let contextInventoryState: ContextInventoryCacheState | null | undefined;

async function getContextInventoryState(): Promise<ContextInventoryCacheState | null> {
  if (contextInventoryState !== undefined) return contextInventoryState;
  contextInventoryState = await loadContextInventoryCacheState(CONTEXT_INVENTORY_STATE_PATH);
  return contextInventoryState;
}

async function countWorkflowGuides(): Promise<number> {
  try {
    const entries = await readdir(path.join(process.cwd(), "integrations", "workflow-guides"), { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).length;
  } catch {
    return 0;
  }
}

async function buildSnapshot() {
  const metrics = getMetricsDashboardSnapshot(12, "active");
  const mssrSummary = queryMssrObservatory({ kind: "summary", days: 30, scope: "active", dashboardProjection: true });
  const mssrRecent = queryMssrObservatory({ kind: "recent", days: 3, scope: "active", limit: 200, dashboardProjection: true });
  const [projectHealth, skillHealth, runtimeHealth, workflowGuideCount, cachedInventory, codexObservations] = await Promise.all([
    getProjectHealthReport(),
    getSkillHealthReport(),
    getRuntimeHealthReport(),
    countWorkflowGuides(),
    getContextInventoryState(),
    queryCodexObservationProjection({ scope: "active", days: 30, limit: 12 }),
  ]);

  const inventoryDecision = contextInventoryRefreshDecision({
    state: cachedInventory,
    recent: mssrRecent,
    maxAgeMs: CONTEXT_INVENTORY_MAX_AGE_MS,
  });
  let inventoryState = cachedInventory;
  if (inventoryDecision.refresh) {
    const rebuiltWeeklySummary = queryMssrObservatory({ kind: "summary", days: 7, scope: "all", dashboardProjection: true });
    const rebuiltWeeklyGitStates = await collectWeeklyGitStates({ projectHealth, weeklySummary: rebuiltWeeklySummary, maxProjects: 12 });
    inventoryState = buildContextInventoryCacheState({
      weeklySummary: rebuiltWeeklySummary,
      weeklyGitStates: rebuiltWeeklyGitStates,
      recent: mssrRecent,
      previous: cachedInventory,
      refreshReason: inventoryDecision.reason,
    });
    contextInventoryState = inventoryState;
    await persistContextInventoryCacheState(CONTEXT_INVENTORY_STATE_PATH, inventoryState);
  }
  if (!inventoryState) throw new Error("context inventory cache unavailable after refresh");

  const weeklySummary = inventoryState.weeklySummary;
  const weeklyGitStates = inventoryState.weeklyGitStates as Awaited<ReturnType<typeof collectWeeklyGitStates>>;
  const gitStates = await collectCockpitGitStates({ projectHealth, observatoryRecent: mssrRecent, maxProjects: 6 });
  const capabilityInventory = buildCapabilityInventory({
    toolCatalog: getDefaultToolCatalog(),
    skillHealth,
    workflowGuideCount,
  });
  const rolling30d = buildContextInventoryRollingWindow({
    dailySnapshots: inventoryState.dailySnapshots,
    days: 30,
  });
  const contextInventory = {
    schemaVersion: 1,
    mode: inventoryDecision.refresh ? "refreshed" : "cached",
    refreshReason: inventoryDecision.refresh ? inventoryDecision.reason : inventoryState.refreshReason,
    refreshedAt: inventoryState.refreshedAt,
    sourceLatestAt: inventoryState.sourceLatestAt,
    maxAgeMs: CONTEXT_INVENTORY_MAX_AGE_MS,
    dailySnapshotCount: inventoryState.dailySnapshots.length,
    oldestDailySnapshot: inventoryState.dailySnapshots.at(-1)?.date ?? null,
    rolling30d,
    newestDailySnapshot: inventoryState.dailySnapshots[0]?.date ?? null,
    recoveryMode: "scope-all-rebuild",
  };

  return {
    overview: metrics.overview,
    summary: metrics.summary,
    recent: getRecentMetrics(20, "active"),
    errors: getMetricsErrors(20, "active"),
    timeline: getMetricsTimeline(500, "active"),
    toolAudit: getDefaultToolAudit({ view: "all", scope: "active", days: 30, limit: 200 }),
    mssr: { ...compactMssrSummaryForDashboard(mssrSummary), codexObservations },
    skillHealth,
    projectHealth,
    runtimeHealth,
    capabilities: capabilityInventory,
    contextInventory,
    cockpit: buildHumanCockpitSnapshot({
      observatoryRecent: mssrRecent,
      projectHealth,
      gitStates,
      weeklySummary,
      weeklyGitStates,
      capabilityInventory,
      contextInventory,
    }),
  };
}

type WorkerRequestType = "snapshot" | "mssr-summary" | "tool-audit" | "metrics-api" | "metrics-tool" | "observatory-query";

type WorkerRequestArgs = {
  days?: number;
  scope?: "active" | "all";
  view?: ToolAuditView;
  toolName?: string;
  limit?: number;
  metricsKind?: "overview" | "summary" | "recent" | "errors" | "timeline";
  kind?: "status" | "summary" | "benchmark" | "recent";
  detail?: "compact" | "full";
  read?: "summary" | "recent" | "visualize";
  chartKind?: MetricsVisualizationKind;
  tools?: readonly BridgeToolSchema[];
};

const workerRequestTypes: readonly WorkerRequestType[] = [
  "snapshot",
  "mssr-summary",
  "tool-audit",
  "metrics-api",
  "metrics-tool",
  "observatory-query",
];

function parseWorkerRequest(payload: Record<string, unknown>): { type: WorkerRequestType; args: WorkerRequestArgs } {
  const type = workerRequestTypes.includes(payload.type as WorkerRequestType)
    ? payload.type as WorkerRequestType
    : "snapshot";
  const scope = payload.scope === "all" ? "all" : payload.scope === "active" ? "active" : undefined;
  const days = typeof payload.days === "number" && Number.isFinite(payload.days) ? payload.days : undefined;
  const view = typeof payload.view === "string" ? payload.view as ToolAuditView : undefined;
  const toolName = typeof payload.toolName === "string" ? payload.toolName : undefined;
  const limit = typeof payload.limit === "number" && Number.isFinite(payload.limit) ? payload.limit : undefined;
  const metricsKind = payload.metricsKind === "overview" || payload.metricsKind === "summary" || payload.metricsKind === "recent" || payload.metricsKind === "errors" || payload.metricsKind === "timeline"
    ? payload.metricsKind
    : undefined;
  const kind = payload.kind === "status" || payload.kind === "summary" || payload.kind === "benchmark" || payload.kind === "recent"
    ? payload.kind
    : undefined;
  const detail = payload.detail === "compact" || payload.detail === "full" ? payload.detail : undefined;
  const read = payload.read === "summary" || payload.read === "recent" || payload.read === "visualize"
    ? payload.read
    : undefined;
  const chartKind = typeof payload.chartKind === "string" ? payload.chartKind as MetricsVisualizationKind : undefined;
  const tools = Array.isArray(payload.tools) ? payload.tools as BridgeToolSchema[] : undefined;
  return {
    type,
    args: { days, scope, view, toolName, limit, metricsKind, kind, detail, read, chartKind, tools },
  };
}

async function handleRequest(
  requestId: string | null,
  type: WorkerRequestType = "snapshot",
  args: WorkerRequestArgs = {},
) {
  try {
    refreshMssrObservabilityEpochCache();
    let value: Record<string, unknown>;
    if (type === "observatory-query") {
      value = queryMssrObservatory({
        kind: args.kind ?? "summary",
        detail: args.detail ?? "compact",
        days: args.days ?? 30,
        limit: args.limit ?? 50,
        scope: args.scope ?? "active",
      }) as Record<string, unknown>;
    } else if (type === "metrics-tool") {
      if (args.read === "visualize") {
        value = getMetricsVisualization(
          args.chartKind ?? "calls_by_tool",
          Math.min(args.limit ?? 10, 20),
          args.scope ?? "active",
        ) as Record<string, unknown>;
      } else if (args.read === "recent") {
        value = getRecentMetrics(args.limit ?? 25, args.scope ?? "active") as Record<string, unknown>;
      } else if (args.read === "summary") {
        value = getMetricsSummary(args.limit ?? 50, args.scope ?? "active") as Record<string, unknown>;
      } else {
        throw new Error("metrics-tool read must be summary, recent, or visualize.");
      }
    } else if (type === "mssr-summary") {
      value = { ...queryMssrObservatory({ kind: "summary", days: args.days, scope: args.scope, dashboardProjection: true }), codexObservations: await queryCodexObservationProjection({ days: args.days, scope: args.scope, limit: 12 }) };
    } else if (type === "tool-audit") {
      const auditArgs = {
        view: args.view ?? "all",
        ...(args.toolName ? { toolName: args.toolName } : {}),
        scope: args.scope ?? "active",
        days: args.days ?? 30,
        limit: args.limit ?? 127,
      };
      value = (Array.isArray(args.tools)
        ? buildRegisteredToolAudit(args.tools, auditArgs)
        : getDefaultToolAudit(auditArgs)) as Record<string, unknown>;
    } else if (type === "metrics-api") {
      value = args.metricsKind === "overview"
        ? getMetricsOverview(args.scope ?? "active") as Record<string, unknown>
        : args.metricsKind === "summary"
          ? getMetricsSummary(args.limit ?? 50, args.scope ?? "active") as Record<string, unknown>
          : args.metricsKind === "recent"
            ? getRecentMetrics(args.limit ?? 25, args.scope ?? "active") as Record<string, unknown>
            : args.metricsKind === "errors"
              ? getMetricsErrors(args.limit ?? 25, args.scope ?? "active") as Record<string, unknown>
              : args.metricsKind === "timeline"
                ? getMetricsTimeline(args.limit ?? 500, args.scope ?? "active") as Record<string, unknown>
                : (() => { throw new Error("metricsKind must identify a supported metrics read endpoint."); })();
    } else {
      value = await buildSnapshot();
    }
    return { ok: true, requestId, value };
  } catch (error) {
    return { ok: false, requestId, error: error instanceof Error ? error.message : String(error) };
  }
}

if (parentPort) {
  const workerPort = parentPort;
  workerPort.on("message", (message: unknown) => {
    const payload = message && typeof message === "object" ? message as Record<string, unknown> : {};
    const requestId = typeof payload.requestId === "string" ? payload.requestId : null;
    const { type, args } = parseWorkerRequest(payload);
    workerPort.postMessage({ type: "dashboard-worker-request-accepted", requestId });
    void handleRequest(requestId, type, args).then((result) => workerPort.postMessage(result));
  });
  workerPort.postMessage({ type: "dashboard-worker-ready" });
} else if (typeof process.send === "function") {
  process.on("message", (message: unknown) => {
    const payload = message && typeof message === "object" ? message as Record<string, unknown> : {};
    if (!workerRequestTypes.includes(payload.type as WorkerRequestType)) return;
    const requestId = typeof payload.requestId === "string" ? payload.requestId : null;
    const { type, args } = parseWorkerRequest(payload);
    if (typeof process.send === "function") process.send({ type: "dashboard-worker-request-accepted", requestId });
    void handleRequest(requestId, type, args).then((result) => {
      if (process.connected && typeof process.send === "function") process.send(result);
    });
  });
  process.send({ type: "dashboard-worker-ready" });
  process.on("disconnect", () => process.exit(0));
} else {
  void handleRequest(null).then((result) => {
    process.stdout.write(`${JSON.stringify(result)}\n`);
  });
}
