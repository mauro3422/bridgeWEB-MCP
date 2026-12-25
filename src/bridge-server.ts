import {registerEvents} from "./http-events.js";
import type {EventHandler} from "./http-events.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { Server as ModernServer } from "@modelcontextprotocol/server";
import { dotAlerts } from "./dot-alerts.js";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { evaluateMssrCrossRepoAssetOwnership, mssrCrossRepoAssetOwnershipInputSchema } from "@mssr/core";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { SERVER_NAME, SERVER_VERSION } from "./config.js";
import { trackRuntimeTool } from "./runtime-stall-diagnostics.js";
import { serializeSkillContextPayload } from "./skill-context-response.js";
import { createBridgeToolCallContext } from "./mcp-progress.js";
import { beginToolMetric, classifyMssrRoutingStatus, classifyToolAuditError, extractToolResultMetric, finishToolMetric, type BridgeMetricProfile } from "./metrics.js";
import {
  bridgeOwnerWorkflowCorrelationKey,
  drainBridgeNoticesWithinBudget,
  emitBridgeNotice,
  type BridgeNoticeAction,
  type BridgeNoticeDeliveryBatch,
  type BridgeNoticeInput,
} from "./notices.js";
import { createDefaultToolRegistry } from "./tool-registry.js";
import { getBridgeToolProfile } from "./tool-portability.js";
import { createLocalFileResourceRegistry } from "./local-resource-registry.js";
import { bridgeMcpAppResources, mcpAppStructuredContent } from "./mcp-app-resources.js";
import {
  evaluatePreparedBridgeArchitectureImpact,
  prepareBridgeArchitectureImpactHostAdoption,
  type BridgeArchitectureImpactEvaluationResult,
} from "./architecture-impact-host-adapter.js";
import type { BridgeToolSchema } from "./tools/types.js";
import { createMssrTraceSessionCoordinator, getSharedMssrTraceProjectRootHint } from "./mssr-trace-context.js";
import { readPersistedMssrTraceState, recordMssrEvent } from "./mssr-observatory.js";
import { readCrossRepoTransactionJournal } from "./tools/cross-repo-transaction-tools.js";
import { createMssrRoutingComplianceNoticeTracker } from "./mssr-routing-compliance.js";
import { evaluateBridgeMssrLifecyclePreflight, buildBridgeMssrTraceRetry } from "./mssr-lifecycle-coverage.js";
import { RUNTIME_BOOT_ID, normalizeModelIdentifier, normalizeWorkflowKey, resolveMetricTaskKey, resolveMetricWorkflowKey } from "./runtime-identity.js";

export { SERVER_NAME, SERVER_VERSION } from "./config.js";
export { bridgeRestartStatus } from "./tools/bridge-ops.js";

type JsonValue = Record<string, unknown> | unknown[] | string | number | boolean | null;
type BridgeImageAttachment = { type: "image"; data: string; mimeType: string };
type BridgeResourceLink = {
  type: "resource_link";
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
  size?: number;
  annotations?: Record<string, unknown>;
};
type BridgeEmbeddedResource = {
  type: "resource";
  resource: { uri: string; mimeType?: string; blob: string };
  annotations?: Record<string, unknown>;
};
type BridgeSupplementalContent = BridgeResourceLink | BridgeEmbeddedResource;
type ToolContentPart = { type: "text"; text: string } | BridgeImageAttachment | BridgeSupplementalContent;

const slowToolThresholdMs = Math.max(1000, Number(process.env.BRIDGE_MCP_NOTICE_SLOW_TOOL_MS || 45_000));
const slowRoutingThresholdMs = Math.max(250, Number(process.env.BRIDGE_MCP_NOTICE_SLOW_ROUTING_MS || 1_500));
const largeOutputThresholdChars = Math.max(10_000, Number(process.env.BRIDGE_MCP_NOTICE_LARGE_OUTPUT_CHARS || 250_000));
const largeOutputExemptTools = new Set([
  "image_file_attach",
  "image_chat_preview_prepare",
  "whiteboard_capture_pc_view",
  "whiteboard_latest_capture",
  "blender_review_bundle",
]);
const noticeInspectionTools = new Set(["bridge_notice_status", "bridge_notice_history", "bridge_notice_drain"]);
const mssrRouteTools = new Set([
  "skill_recommend",
  "skill_route_plan",
  "skill_bootstrap",
]);
const latencyMetadataTools = new Set([
  "project_context_load",
  "workflow_guide_recommend",
  "skill_recommend",
  "skill_route_plan",
  "skill_bootstrap",
  "skill_context_next",
]);
const compactContextEnvelopeTools = new Set(["skill_bootstrap", "skill_context_next"]);
const sessionProjects = new Map<string, string>();
const sessionProjectRoots = new Map<string, string>();
const sessionTaskKeys = new Map<string, string>();
const sessionWorkflowKeys = new Map<string, string>();
const maxScopedMetricEntries = 2048;

function validNoticeInput(value: unknown): value is BridgeNoticeInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (item.severity === "info" || item.severity === "warning" || item.severity === "error")
    && typeof item.code === "string"
    && typeof item.source === "string"
    && typeof item.message === "string";
}

function extractInternalNotices(data: unknown): { payload: unknown; notices: BridgeNoticeInput[] } {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { payload: data, notices: [] };
  const record = data as Record<string, unknown>;
  const notices = Array.isArray(record.__bridgeNotices)
    ? record.__bridgeNotices.filter(validNoticeInput)
    : [];
  if (!Object.prototype.hasOwnProperty.call(record, "__bridgeNotices")) return { payload: data, notices };
  const { __bridgeNotices: _internalNotices, ...payload } = record;
  return { payload, notices };
}

function validSupplementalContent(value: unknown): value is BridgeSupplementalContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  if (item.type === "resource_link") {
    return typeof item.uri === "string"
      && typeof item.name === "string"
      && (item.description === undefined || typeof item.description === "string")
      && (item.mimeType === undefined || typeof item.mimeType === "string")
      && (item.size === undefined || (typeof item.size === "number" && Number.isFinite(item.size) && item.size >= 0));
  }
  if (item.type === "resource") {
    if (!item.resource || typeof item.resource !== "object" || Array.isArray(item.resource)) return false;
    const resource = item.resource as Record<string, unknown>;
    return typeof resource.uri === "string"
      && typeof resource.blob === "string"
      && (resource.mimeType === undefined || typeof resource.mimeType === "string");
  }
  return false;
}
function toolContent(data: JsonValue | unknown, delivery?: BridgeNoticeDeliveryBatch, toolName?: string) {
  let payload = data;
  let images: BridgeImageAttachment[] = [];
  let supplemental: BridgeSupplementalContent[] = [];
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const record = data as Record<string, unknown>;
    if (Array.isArray(record.__bridgeImages)) {
      images = record.__bridgeImages.filter((item): item is BridgeImageAttachment => {
        if (!item || typeof item !== "object") return false;
        const candidate = item as Record<string, unknown>;
        return candidate.type === "image"
          && typeof candidate.data === "string"
          && typeof candidate.mimeType === "string";
      });
    }
    if (Array.isArray(record.__bridgeContent)) {
      supplemental = record.__bridgeContent.filter(validSupplementalContent);
    }
    const {
      __bridgeImages: _internalImages,
      __bridgeContent: _internalContent,
      __bridgeNotices: _internalNotices,
      ...publicPayload
    } = record;
    payload = publicPayload;
  }

  if (delivery && (delivery.items.length > 0 || delivery.remaining > 0)) {
    const bridgeNotices = {
      delivery: "automatic-drain",
      scope: "contextual",
      count: delivery.items.length,
      remainingPending: delivery.remaining,
      relevantPending: delivery.relevantPending,
      otherPending: delivery.otherPending,
      globalPending: delivery.globalPending,
      globalHistoryTool: "bridge_notice_history",
      items: delivery.items,
    };
    payload = payload && typeof payload === "object" && !Array.isArray(payload)
      ? { ...(payload as Record<string, unknown>), bridgeNotices }
      : { result: payload, bridgeNotices };
  }

  const content: ToolContentPart[] = [
    { type: "text", text: toolName === "skill_bootstrap" || toolName === "skill_context_next"
      ? serializeSkillContextPayload(payload) : JSON.stringify(payload, null, 2) },
    ...images,
    ...supplemental,
  ];
  const structuredContent = mcpAppStructuredContent(toolName, payload);
  return { content, ...(structuredContent ? { structuredContent } : {}) };
}

function toolRecoveryActions(toolName: string, error: string | undefined, toolSchema?: BridgeToolSchema): BridgeNoticeAction[] {
  const category = classifyToolAuditError(error);
  const usage = toolSchema?.metadata?.usage;
  const matching = (usage?.recovery ?? []).filter((rule) => rule.code === category);
  if (matching.length > 0) {
    return matching.slice(0, 4).map((rule) => ({
      label: rule.toolName ? `Usar ${rule.toolName}` : "Aplicar recuperación",
      ...(rule.toolName ? { toolName: rule.toolName } : {}),
      instruction: rule.instruction,
    }));
  }
  if (category === "schema-validation") {
    return [{
      label: `Inspeccionar schema de ${toolName}`,
      toolName: "bridge_tool_schema",
      arguments: { toolName },
      instruction: "Lee el contrato runtime exacto antes de reconstruir los argumentos; no inventes campos ni enums.",
    }];
  }
  if (["script-runtime-error", "timeout"].includes(category)) return [];
  const preflightTool = usage?.preflightTools?.[0];
  return preflightTool ? [{
    label: `Usar ${preflightTool}`,
    toolName: preflightTool,
    instruction: `Ejecuta el preflight recomendado para ${toolName} y reintenta sólo con un target o estado verificado.`,
  }] : [];
}

function metricNoticeScope(event: ReturnType<typeof finishToolMetric>): Record<string, string> {
  const result: Record<string, string> = {};
  if (event.traceId && event.traceId !== "unknown") result.traceId = event.traceId;
  if (event.project && event.project !== "unknown") result.project = event.project;
  if (event.workflowKey && event.workflowKey !== "unknown" && event.workflowKey !== "unscoped") result.workflowKey = event.workflowKey;
  return result;
}

function emitAutomaticMetricNotices(
  toolName: string,
  event: ReturnType<typeof finishToolMetric>,
  toolSchema?: BridgeToolSchema,
  hasImages = false,
  bridgeTiming?: unknown,
) {
  if (noticeInspectionTools.has(toolName)) return;
  if (!event.ok) {
    const errorCategory = classifyToolAuditError(event.error);
    const callerContractError = ["schema-validation", "target-not-found", "permission-or-risk-mismatch", "expected-safety-guard"].includes(errorCategory);
    emitBridgeNotice({
      severity: callerContractError ? "warning" : "error",
      code: "tool-call-failed",
      source: toolName,
      message: event.error || `La herramienta ${toolName} falló.`,
      details: {
        ...metricNoticeScope(event),
        durationMs: event.durationMs,
        inputKeys: event.inputKeys,
        errorCategory,
        prerequisites: toolSchema?.metadata?.usage?.prerequisites ?? [],
        preflightTools: toolSchema?.metadata?.usage?.preflightTools ?? [],
      },
      actions: toolRecoveryActions(toolName, event.error, toolSchema),
      dedupeKey: `${toolName}:tool-call-failed:${errorCategory}:${event.error || "unknown"}`,
    });
  }
  const latencyThresholdMs = latencyMetadataTools.has(toolName) ? slowRoutingThresholdMs : slowToolThresholdMs;
  if (event.durationMs >= latencyThresholdMs) {
    const routingCall = latencyMetadataTools.has(toolName);
    emitBridgeNotice({
      severity: "warning",
      code: routingCall ? "bridge-routing-latency" : "slow-tool-call",
      source: toolName,
      message: `${toolName} tardó ${event.durationMs} ms, por encima del umbral de ${latencyThresholdMs} ms.`,
      details: {
        ...metricNoticeScope(event),
        durationMs: event.durationMs,
        thresholdMs: latencyThresholdMs,
        runtimeBootId: RUNTIME_BOOT_ID,
        ...(bridgeTiming && typeof bridgeTiming === "object" && !Array.isArray(bridgeTiming) ? { bridgeTiming } : {}),
      },
      dedupeKey: `${toolName}:${routingCall ? "bridge-routing-latency" : "slow-tool-call"}`,
    });
  }
  if (!hasImages && event.outputChars >= largeOutputThresholdChars && !largeOutputExemptTools.has(toolName)) {
    emitBridgeNotice({
      severity: "warning",
      code: "large-tool-response",
      source: toolName,
      message: `${toolName} produjo una respuesta de ${event.outputChars} caracteres.`,
      details: { ...metricNoticeScope(event), outputChars: event.outputChars, thresholdChars: largeOutputThresholdChars },
      dedupeKey: `${toolName}:large-tool-response`,
    });
  }
}

function bridgeTimingFromResult(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  return (data as Record<string, unknown>).bridgeTiming;
}

function withBridgeLatencyMetadata(toolName: string, payload: unknown, dispatchMs: number): unknown {
  if (!latencyMetadataTools.has(toolName) || !payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const record = payload as Record<string, unknown>;
  const existingMeta = record.bridgeMeta && typeof record.bridgeMeta === "object" && !Array.isArray(record.bridgeMeta)
    ? record.bridgeMeta as Record<string, unknown>
    : {};
  return {
    ...record,
    bridgeMeta: {
      ...existingMeta,
      latency: {
        schemaVersion: 1,
        boundary: "bridge-dispatch",
        runtimeBootId: RUNTIME_BOOT_ID,
        tool: toolName,
        dispatchMs,
        excludes: ["caller-to-bridge-ingress", "bridge-to-caller-egress"],
      },
    },
  };
}

const profiledMssrTools = new Set([
  "skill_recommend",
  "skill_route_plan",
  "skill_bootstrap",
  "mssr_trace_record",
]);

function withObservableAgentProfile(
  toolName: string,
  args: Record<string, unknown>,
  host: BridgeMetricProfile,
): Record<string, unknown> {
  const delegated = delegatedArgs(toolName, args);
  if (delegated.toolName !== toolName) {
    return {
      ...args,
      arguments: withObservableAgentProfile(delegated.toolName, delegated.args, host),
    };
  }
  if (!profiledMssrTools.has(toolName)) return args;
  return {
    ...args,
    caller: args.caller ?? host.caller,
    model: normalizeModelIdentifier(args.model ?? host.model),
    reasoningEffort: args.reasoningEffort ?? host.reasoningEffort,
  };
}

function hashedSessionKey(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return `session-${createHash("sha256").update(value.trim()).digest("hex").slice(0, 16)}`;
}

function requestAgentProfile(requestMeta: unknown, clientVersion: unknown): BridgeMetricProfile {
  const client = clientVersion && typeof clientVersion === "object"
    ? clientVersion as Record<string, unknown>
    : {};
  const clientName = typeof client.name === "string" ? client.name.trim().slice(0, 120) : undefined;
  const normalizedClient = clientName?.toLowerCase() ?? "";
  const inferredCaller = normalizedClient.includes("codex")
    ? "codex-local"
    : normalizedClient.includes("chatgpt") || normalizedClient.includes("openai")
      ? "chatgpt-web"
      : undefined;
  const envelope = requestMeta && typeof requestMeta === "object"
    ? requestMeta as Record<string, unknown>
    : {};
  const sessionKey = hashedSessionKey(envelope["openai/session"]);
  if (!requestMeta || typeof requestMeta !== "object") {
    return { caller: inferredCaller, clientName, sessionKey };
  }
  const codexMetadata = envelope["x-codex-turn-metadata"];
  if (!codexMetadata || typeof codexMetadata !== "object") {
    return { caller: inferredCaller, clientName, sessionKey };
  }
  const metadata = codexMetadata as Record<string, unknown>;
  return {
    caller: "codex-local",
    model: typeof metadata.model === "string" ? normalizeModelIdentifier(metadata.model) : undefined,
    reasoningEffort: typeof metadata.reasoning_effort === "string" ? metadata.reasoning_effort : undefined,
    clientName,
    sessionKey,
  };
}

function delegatedArgs(toolName: string, args: Record<string, unknown>): { toolName: string; args: Record<string, unknown> } {
  if ((toolName === "bridge_tool_query" || toolName === "bridge_tool_action")
      && typeof args.toolName === "string"
      && args.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments)) {
    return { toolName: args.toolName, args: args.arguments as Record<string, unknown> };
  }
  return { toolName, args };
}

function withInheritedProjectRoot(toolName: string, args: Record<string, unknown>, projectRoot?: string): Record<string, unknown> {
  if (!projectRoot) return args;
  const delegated = delegatedArgs(toolName, args);
  if (!mssrRouteTools.has(delegated.toolName)) return args;
  if (typeof delegated.args.projectRoot === "string" && delegated.args.projectRoot.trim()) return args;
  if (delegated.toolName === toolName) return { ...args, projectRoot };
  if ((toolName === "bridge_tool_query" || toolName === "bridge_tool_action")
      && args.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments)) {
    return {
      ...args,
      arguments: { ...(args.arguments as Record<string, unknown>), projectRoot },
    };
  }
  return args;
}

function emittedTraceId(value: unknown): string | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.traceId === "string") return record.traceId;
  return record.result && typeof record.result === "object" && !Array.isArray(record.result)
    && typeof (record.result as Record<string, unknown>).traceId === "string"
    ? (record.result as Record<string, unknown>).traceId as string
    : undefined;
}

function projectFromArgs(toolName: string, args: Record<string, unknown>): string | undefined {
  const delegated = delegatedArgs(toolName, args);
  const wrapperRoot = toolName === "bridge_tool_action" ? args.projectRoot : undefined;
  const candidates = [wrapperRoot, delegated.args.projectRoot, delegated.args.cwd, delegated.args.path];
  for (const value of candidates) {
    if (typeof value !== "string" || !value.trim()) continue;
    const normalized = value.trim().replace(/\//g, "\\");
    const devMatch = normalized.match(/^[A-Za-z]:\\Dev\\([^\\]+)/i);
    if (devMatch) return devMatch[1].toLowerCase().slice(0, 120);
    if (value === delegated.args.projectRoot || value === delegated.args.cwd || value === wrapperRoot) {
      const base = path.win32.basename(normalized).trim().toLowerCase();
      if (base && base !== "." && base !== "\\") return base.slice(0, 120);
    }
  }
  return undefined;
}

function projectRootScopeKey(sessionKey: string | undefined, workflowKey: string | undefined): string | undefined {
  if (!sessionKey) return undefined;
  return `${sessionKey}:${workflowKey ?? ""}`;
}

function resolveProject(toolName: string, args: Record<string, unknown>, host: BridgeMetricProfile): string | undefined {
  const observed = projectFromArgs(toolName, args);
  if (toolName === "project_context_load" && observed && host.sessionKey) {
    sessionProjects.delete(host.sessionKey);
    sessionProjects.set(host.sessionKey, observed);
    while (sessionProjects.size > maxScopedMetricEntries) {
      const oldest = sessionProjects.keys().next().value;
      if (typeof oldest !== "string") break;
      sessionProjects.delete(oldest);
    }
  }
  if (toolName === "project_context_load") return observed;
  // An observed destination is stronger evidence than a cached context lookup.
  return observed ?? (host.sessionKey ? sessionProjects.get(host.sessionKey) : undefined);
}

function routingStatus(
  toolName: string,
  traceId: string | null,
  args: Record<string, unknown>,
): NonNullable<BridgeMetricProfile["routingStatus"]> {
  const effective = delegatedArgs(toolName, args).toolName;
  return classifyMssrRoutingStatus(effective, traceId);
}

function metricProfile(
  toolName: string,
  args: Record<string, unknown>,
  host: BridgeMetricProfile,
  traceSnapshot: ReturnType<ReturnType<typeof createMssrTraceSessionCoordinator>["snapshot"]>,
  project: string | undefined,
  taskKey: string | undefined,
  workflowKey: string | undefined,
  relatedProject: string | undefined,
): BridgeMetricProfile {
  const delegated = delegatedArgs(toolName, args);
  const effectiveToolName = delegated.toolName;
  const effectiveArgs = delegated.args;
  const isNewRoute = profiledMssrTools.has(effectiveToolName) && typeof effectiveArgs.task === "string";
  const delegatedObservatory = effectiveToolName === "mssr_observatory_query" && toolName !== effectiveToolName;
  const metricTraceArgument = delegatedObservatory ? args.traceId : effectiveArgs.traceId;
  const traceId = typeof metricTraceArgument === "string"
    ? metricTraceArgument
    : isNewRoute ? undefined : traceSnapshot.traceId ?? undefined;
  return {
    traceId,
    caller: typeof effectiveArgs.caller === "string"
      ? effectiveArgs.caller
      : isNewRoute ? host.caller : traceSnapshot.caller ?? host.caller,
    model: normalizeModelIdentifier(
      typeof effectiveArgs.model === "string"
        ? effectiveArgs.model
        : isNewRoute ? host.model : traceSnapshot.model ?? host.model,
    ),
    reasoningEffort: typeof effectiveArgs.reasoningEffort === "string"
      ? effectiveArgs.reasoningEffort
      : isNewRoute ? host.reasoningEffort : traceSnapshot.reasoningEffort ?? host.reasoningEffort,
    clientName: host.clientName,
    sessionKey: host.sessionKey,
    project,
    taskKey,
    workflowKey,
    relatedProject,
    routingStatus: routingStatus(toolName, traceId ?? null, args),
  };
}

function emitRoutingComplianceNotice(
  toolName: string,
  metric: ReturnType<typeof beginToolMetric>,
  destructive: boolean,
  tracker: ReturnType<typeof createMssrRoutingComplianceNoticeTracker>,
): void {
  if (metric.routingStatus !== "traced" && metric.routingStatus !== "unrouted") return;
  const subject = `routing-chain:${metric.sessionKey}:${metric.project}:${metric.caller}`;
  const projected = tracker.observe({
    subject,
    source: "mssr-routing-compliance",
    traceId: metric.traceId ?? null,
    observation: {
      trace: metric.routingStatus === "traced" ? "matched" : "not-applicable",
      route: metric.routingStatus === "traced" ? "present" : "missing",
      boundary: destructive ? "substantial-tool" : "ordinary",
    },
    details: {
      toolName,
      caller: metric.caller,
      project: metric.project,
      sessionKey: metric.sessionKey,
      destructive,
      routingStatus: metric.routingStatus,
      policy: "portable projection + host delivery; advisory only",
    },
    message: `${toolName} inició trabajo ${destructive ? "sustancial" : "observable"} sin routing MSSR activo. La llamada no fue bloqueada; revisa la ruta antes de continuar si la proyección requiere atención.`,
    resolutionMessage: `La cadena ${subject} volvió a tener routing MSSR compatible.`,
  });
  if (projected.notice) emitBridgeNotice(projected.notice);
}

function architectureImpactErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function emitArchitectureImpactEvaluation(result: BridgeArchitectureImpactEvaluationResult): void {
  for (const item of result.items) {
    if (item.state === "baseline-review-required") {
      emitBridgeNotice({
        severity: "warning",
        code: "mssr-architecture-impact-baseline-review-due",
        source: "bridge-architecture-impact-host-adapter",
        message: `Architecture Impact requiere baseline revisado para '${item.architectureId}' antes de evaluar cambios automáticamente.`,
        details: {
          architectureId: item.architectureId,
          matchedRefs: item.matchedRefs,
          ...(item.contextRef ? { contextRef: item.contextRef } : {}),
          semanticOwner: "mssr",
          canonicalRewriteAllowed: false,
        },
        actions: [{
          label: "Revisar baseline Architecture Impact",
          instruction: "Revisa explícitamente la arquitectura declarada y crea el baseline host-local sólo con reviewed=true; no autoactualices ADRs ni autoridad canónica.",
        }],
        dedupeKey: `architecture-impact:baseline:${item.architectureId}`,
      });
      continue;
    }
    const evaluation = item.evaluation;
    if (evaluation.attentionLevel !== "review") continue;
    emitBridgeNotice({
      severity: "warning",
      code: "mssr-architecture-impact-review",
      source: "bridge-architecture-impact-host-adapter",
      message: `Architecture Impact marcó REVIEW para '${item.architectureId}'; replanifica con el contexto/autoridad indicados antes de persistir una decisión arquitectónica.`,
      details: {
        architectureId: item.architectureId,
        matchedRefs: item.matchedRefs,
        projectionStatus: evaluation.projection.status,
        projectionReasons: evaluation.projection.reasonCodes,
        structuralLevel: evaluation.structuralRefinement?.level ?? null,
        structuralReasons: evaluation.structuralRefinement?.reasonCodes ?? [],
        invariants: evaluation.invariants.map((invariant) => ({
          invariantId: invariant.invariantId,
          status: invariant.status,
          level: invariant.level,
          reasonCode: invariant.reasonCode,
        })),
        contextRequests: evaluation.contextFeedback?.requests.map((request) => ({
          role: request.role,
          ...(request.contextRef ? { contextRef: request.contextRef } : {}),
          kind: request.request.kind,
          resolution: request.request.resolution,
          action: request.request.action,
          reasonCodes: request.request.reasonCodes,
        })) ?? [],
        semanticOwner: evaluation.semanticOwner,
        canonicalRewriteAllowed: evaluation.canonicalRewriteAllowed,
      },
      actions: [{
        label: "Replanificar Architecture Impact",
        instruction: "Replanifica MSSR en el mismo workflow y carga sólo los contextRef/authority solicitados por contextRequests; no reescribas autoridad canónica automáticamente.",
      }],
      dedupeKey: `architecture-impact:review:${item.architectureId}`,
    });
  }
}

function emitArchitectureImpactFailure(projectRoot: string, toolName: string, error: unknown): void {
  emitBridgeNotice({
    severity: "warning",
    code: "mssr-architecture-impact-host-observation-failed",
    source: "bridge-architecture-impact-host-adapter",
    message: `Architecture Impact no pudo completar la observación host para '${toolName}'. La tool autorizada no fue bloqueada; trata esta arquitectura como REVIEW hasta revalidarla.`,
    details: {
      projectRoot,
      toolName,
      error: architectureImpactErrorMessage(error).slice(0, 600),
      semanticOwner: "mssr",
      advisoryOnly: true,
    },
    dedupeKey: `architecture-impact:host-failure:${projectRoot}:${toolName}`,
  });
}

type BridgeServerSurface = {
  setRequestHandler: (...args: any[]) => void;
  getClientVersion: () => { name?: string; version?: string } | undefined;
  oninitialized?: () => void;
  onclose?: () => void;
  sendToolListChanged: () => Promise<void>;
};

function configureBridgeServer(server: BridgeServerSurface, modern: boolean) {
  const localResources = modern ? null : createLocalFileResourceRegistry();
  const modularToolRegistry = createDefaultToolRegistry({
    localResources,
    resourceLinksEnabled: !modern,
  });
  const routingCompliance = createMssrRoutingComplianceNoticeTracker();
  const pendingContextProjects = new Set<string>();
  const pendingContextRoots = new Set<string>();
  let localTaskKey: string | undefined;
  let localWorkflowKey: string | undefined;

  const previousOnClose = server.onclose;
  server.onclose = () => {
    localResources?.clear();
    previousOnClose?.();
  };

  server.oninitialized = () => {
    void server.sendToolListChanged().catch((error) => {
      emitBridgeNotice({
        severity: "warning",
        code: "tool-catalog-refresh-notification-failed",
        source: "bridge-server",
        message: "Bridge could not notify the MCP client that its tool catalog should be refreshed after initialization.",
        details: {
          error: error instanceof Error ? error.message : String(error),
          runtimeBootId: RUNTIME_BOOT_ID,
          modern,
        },
        dedupeKey: `bridge-server:tool-catalog-refresh:${modern ? "modern" : "legacy"}`,
      });
    });
  };
  const mssrTraceSession = createMssrTraceSessionCoordinator(modularToolRegistry.tools, {
    onClosureReminder: (reminder) => {
      emitBridgeNotice(reminder.notice);
      recordMssrEvent({
        traceId: reminder.traceId,
        eventType: "closure_reminder",
        caller: reminder.caller,
        stage: reminder.stage,
        ok: false,
        details: {
          lastToolName: reminder.toolName,
          idleMs: reminder.idleMs,
          activityVersion: reminder.activityVersion,
          surface: "chatgpt-web",
          limitation: "MCP outcome missing; final UI render is not observable by Bridge.",
        },
      });
    },
  });

  const listResources = async () => ({
    resources: [...bridgeMcpAppResources.list(), ...(localResources?.list() ?? []).map((resource) => ({
      uri: resource.uri,
      name: resource.name,
      description: resource.description,
      mimeType: resource.mimeType,
      size: resource.size,
      annotations: {
        audience: ["user", "assistant"],
        priority: 0.9,
        lastModified: resource.modifiedAt,
      },
    }))],
  });
  const readResource = async (request: { params: { uri: string } }) => {
    const app = bridgeMcpAppResources.read(request.params.uri);
    if (app) return { contents: [app] };
    if (request.params.uri.startsWith("ui://")) throw new McpError(ErrorCode.InvalidParams, "Unknown MCP App resource.");
    if (!localResources) throw new McpError(ErrorCode.InvalidParams, "Deferred MCP resource reads require a stateful session; modern stateless MCP returns embedded resources instead.");
    return { contents: [await localResources.read(request.params.uri)] };
  };

  if (modern) {
    server.setRequestHandler("resources/list", listResources);
    server.setRequestHandler("resources/read", readResource);
  } else {
    server.setRequestHandler(ListResourcesRequestSchema, listResources);
    server.setRequestHandler(ReadResourceRequestSchema, readResource);
  }

  const listTools = async () => ({
    tools: modularToolRegistry.tools,
  });

  if (modern) server.setRequestHandler("tools/list", listTools);
  else server.setRequestHandler(ListToolsRequestSchema, listTools);

  const callTool = async (request: {
    params: {
      name: string;
      arguments?: Record<string, unknown>;
      _meta?: Record<string, unknown>;
    };
  }, extra?: { sendNotification?: (notification: { method: "notifications/progress"; params: { progressToken: string | number; progress: number; total: number; message: string } }) => Promise<void> }) => {
    const name = request.params.name;
    return trackRuntimeTool(modularToolRegistry.tools.some(tool => tool.name === name) ? name : "unknown-tool", async () => {
    const toolCallContext = createBridgeToolCallContext(request.params._meta, extra);
    const hostProfile = requestAgentProfile(request.params._meta, server.getClientVersion());
    const profiledArgs = withObservableAgentProfile(
      name,
      (request.params.arguments ?? {}) as Record<string, unknown>,
      hostProfile,
    );
    const activeTraceBeforeCall = mssrTraceSession.snapshot();
    const rawEffectiveCall = delegatedArgs(name, profiledArgs);
    const explicitControlTraceId = typeof profiledArgs.traceId === "string" && profiledArgs.traceId.trim()
      ? profiledArgs.traceId.trim()
      : !(name !== rawEffectiveCall.toolName && rawEffectiveCall.toolName === "mssr_observatory_query")
        && typeof rawEffectiveCall.args.traceId === "string" && rawEffectiveCall.args.traceId.trim()
        ? rawEffectiveCall.args.traceId.trim()
        : undefined;
    const explicitRootWorkflowKey = normalizeWorkflowKey(rawEffectiveCall.args.workflowKey)
      ?? normalizeWorkflowKey(profiledArgs.workflowKey);
    const rootWorkflowKey = explicitRootWorkflowKey
      ?? (!explicitControlTraceId && hostProfile.sessionKey ? sessionWorkflowKeys.get(hostProfile.sessionKey) : undefined)
      ?? (!explicitControlTraceId && activeTraceBeforeCall.active && !activeTraceBeforeCall.closed
        ? normalizeWorkflowKey(activeTraceBeforeCall.workflowKey)
        : undefined)
      ?? (!explicitControlTraceId ? localWorkflowKey : undefined);
    const rootScopeKey = projectRootScopeKey(hostProfile.sessionKey, rootWorkflowKey);
    const inheritedProjectRoot = explicitControlTraceId
      ? undefined
      : (rootScopeKey ? sessionProjectRoots.get(rootScopeKey) : undefined)
        ?? (pendingContextRoots.size === 1 ? [...pendingContextRoots][0] : undefined);
    const scopedArgs = withInheritedProjectRoot(name, profiledArgs, inheritedProjectRoot);
    const effectiveCall = delegatedArgs(name, scopedArgs);
    // Wrapper root is explicit ownership evidence, not a replacement cwd or a
    // license to redirect the target. Reject contradictory known destinations
    // before adopting a trace. The target's existing path policy still applies.
    if (name === "bridge_tool_action" && typeof scopedArgs.projectRoot === "string") {
      const declaredRoot = scopedArgs.projectRoot;
      const root = path.isAbsolute(declaredRoot) ? path.resolve(declaredRoot) : null;
      const destinations = ["projectRoot", "cwd", "path", "root"].flatMap((key) => {
        const value = effectiveCall.args[key];
        return typeof value === "string" && value.trim() ? [{ key, value }] : [];
      });
      const conflict = !root || destinations.some(({ key, value }) => {
        if (!path.isAbsolute(value)) return true;
        const relative = path.relative(root, path.resolve(value));
        return (key === "projectRoot" && relative !== "") || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
      });
      if (conflict) return toolContent({
        executed: false,
        status: "mssr-delegated-project-root-mismatch",
        instruction: "El projectRoot explícito no concuerda con los destinos declarados. Verifica owner y rutas absolutas; no se adoptó la traza ni se ejecutó la operación.",
      }, undefined, name);
    }
    let architectureImpactPrepared: Awaited<ReturnType<typeof prepareBridgeArchitectureImpactHostAdoption>> = null;
    const observedProject = projectFromArgs(name, scopedArgs);
    if (name === "project_context_load") {
      const nextWorkflowKey = normalizeWorkflowKey(profiledArgs.workflowKey);
      localTaskKey = undefined;
      if (hostProfile.sessionKey) sessionTaskKeys.delete(hostProfile.sessionKey);
      if (nextWorkflowKey) {
        localWorkflowKey = nextWorkflowKey;
        if (hostProfile.sessionKey) {
          sessionWorkflowKeys.delete(hostProfile.sessionKey);
          sessionWorkflowKeys.set(hostProfile.sessionKey, nextWorkflowKey);
          while (sessionWorkflowKeys.size > maxScopedMetricEntries) {
            const oldest = sessionWorkflowKeys.keys().next().value;
            if (typeof oldest !== "string") break;
            sessionWorkflowKeys.delete(oldest);
          }
        }
      } else {
        localWorkflowKey = undefined;
        if (hostProfile.sessionKey) sessionWorkflowKeys.delete(hostProfile.sessionKey);
      }
    }
    const explicitWorkflowKey = normalizeWorkflowKey(effectiveCall.args.workflowKey);
    if (explicitWorkflowKey) {
      localWorkflowKey = explicitWorkflowKey;
      if (hostProfile.sessionKey) {
        sessionWorkflowKeys.delete(hostProfile.sessionKey);
        sessionWorkflowKeys.set(hostProfile.sessionKey, explicitWorkflowKey);
      }
    }
    const startsNewRoute = (effectiveCall.toolName === "skill_recommend"
      || effectiveCall.toolName === "skill_route_plan"
      || effectiveCall.toolName === "skill_bootstrap")
      && (effectiveCall.args.stage === undefined || effectiveCall.args.stage === "start")
      && !explicitControlTraceId;
    const pendingProject = startsNewRoute && pendingContextProjects.size > 0
      ? pendingContextProjects.size === 1
        ? [...pendingContextProjects][0]
        : "multi-project"
      : undefined;
    const activeTraceProject = activeTraceBeforeCall.active
      && !activeTraceBeforeCall.closed
      && activeTraceBeforeCall.project
      && activeTraceBeforeCall.project !== "unknown"
      ? activeTraceBeforeCall.project
      : undefined;
    const activeTraceWorkflowKey = activeTraceBeforeCall.active
      && !activeTraceBeforeCall.closed
      && activeTraceBeforeCall.workflowKey
      && activeTraceBeforeCall.workflowKey !== "unscoped"
      ? activeTraceBeforeCall.workflowKey
      : undefined;
    const requestedWorkflowKey = explicitWorkflowKey
      ?? (!explicitControlTraceId && hostProfile.sessionKey ? sessionWorkflowKeys.get(hostProfile.sessionKey) : undefined)
      ?? (!explicitControlTraceId ? localWorkflowKey : undefined);
    const workflowOwnerChanged = !explicitControlTraceId && Boolean(
      requestedWorkflowKey
      && activeTraceWorkflowKey
      && requestedWorkflowKey !== activeTraceWorkflowKey,
    );
    const workflowOwner = explicitControlTraceId
      ? explicitWorkflowKey
      : workflowOwnerChanged || startsNewRoute
        ? requestedWorkflowKey
        : activeTraceWorkflowKey ?? requestedWorkflowKey;
    const resolvedCallProject = resolveProject(name, scopedArgs, hostProfile);
    // A context load or route with an observed root is an explicit owner
    // selection, even for non-start stages and an unchanged workflow key.
    // Do not let a previously active project's trace migrate to that owner.
    // Ordinary calls retain their existing trace/related-project semantics.
    const routeOwnerProject = (effectiveCall.toolName === "project_context_load"
      || effectiveCall.toolName === "skill_recommend"
      || effectiveCall.toolName === "skill_route_plan"
      || effectiveCall.toolName === "skill_bootstrap") ? observedProject : undefined;
    const project = explicitControlTraceId
      ? observedProject
      : routeOwnerProject ?? (startsNewRoute || workflowOwnerChanged
        ? observedProject ?? pendingProject ?? resolvedCallProject
        : activeTraceProject ?? resolvedCallProject ?? pendingProject);
    const prepared = mssrTraceSession.prepare(name, scopedArgs, {
      caller: hostProfile.caller,
      sessionKey: hostProfile.sessionKey,
      project,
      workflowKey: workflowOwner,
    });
    for (const notice of prepared.notices) emitBridgeNotice(notice);
    const args = prepared.args;
    const effectivePrepared = delegatedArgs(name, args);
    const traceSnapshot = mssrTraceSession.resolveMetricContext({
      caller: typeof effectivePrepared.args.caller === "string" ? effectivePrepared.args.caller : hostProfile.caller,
      sessionKey: hostProfile.sessionKey,
      project,
      workflowKey: workflowOwner,
    });
    const traceMetricProject = traceSnapshot.project && traceSnapshot.project !== "unknown"
      ? traceSnapshot.project
      : undefined;
    const executionProject = startsNewRoute
      ? project ?? traceMetricProject
      : traceMetricProject ?? project;
    // Unrouted auxiliary calls retain their session's primary project in
    // telemetry, without changing the actual execution/authorization owner.
    const sessionPrimary = !traceSnapshot.traceId && !explicitControlTraceId
      && !routeOwnerProject && !startsNewRoute && !workflowOwnerChanged && hostProfile.sessionKey
      ? sessionProjects.get(hostProfile.sessionKey)
      : undefined;
    const metricProject = sessionPrimary ?? executionProject;
    const taskKey = resolveMetricTaskKey({
      startsNewRoute,
      traceId: traceSnapshot.traceId,
      traceTaskKey: traceSnapshot.taskKey,
      explicitTaskKey: effectivePrepared.args.taskKey,
      sessionTaskKey: hostProfile.sessionKey ? sessionTaskKeys.get(hostProfile.sessionKey) : undefined,
      localTaskKey,
    });
    const workflowKey = resolveMetricWorkflowKey({
      startsNewRoute,
      traceId: traceSnapshot.traceId,
      traceWorkflowKey: traceSnapshot.workflowKey,
      explicitWorkflowKey: effectivePrepared.args.workflowKey,
      sessionWorkflowKey: hostProfile.sessionKey ? sessionWorkflowKeys.get(hostProfile.sessionKey) : undefined,
      localWorkflowKey,
    });
    const relatedProject = observedProject && observedProject !== metricProject
      ? observedProject
      : undefined;
    const metric = beginToolMetric(
      name,
      args,
      metricProfile(name, args, hostProfile, traceSnapshot, metricProject, taskKey, workflowKey, relatedProject),
    );
    if (startsNewRoute) {
      localTaskKey = undefined;
      localWorkflowKey = explicitWorkflowKey;
      if (hostProfile.sessionKey) {
        sessionTaskKeys.delete(hostProfile.sessionKey);
        if (explicitWorkflowKey) {
          sessionWorkflowKeys.delete(hostProfile.sessionKey);
          sessionWorkflowKeys.set(hostProfile.sessionKey, explicitWorkflowKey);
        } else {
          sessionWorkflowKeys.delete(hostProfile.sessionKey);
        }
      }
    }
    const toolSchema = modularToolRegistry.tools.find((tool) => tool.name === name);
    const effectiveToolSchema = modularToolRegistry.tools.find((tool) => tool.name === effectivePrepared.toolName) ?? toolSchema;
    const lifecyclePreflight = effectiveToolSchema
      ? evaluateBridgeMssrLifecyclePreflight({
          tool: effectiveToolSchema,
          trace: traceSnapshot,
          projectScoped: Boolean(executionProject && executionProject !== "unknown" && executionProject !== "multi-project"),
        })
      : null;

    const lifecycleProjectRoot = [
      profiledArgs.projectRoot,
      name === "project_context_initialize" ? profiledArgs.root : undefined,
      inheritedProjectRoot,
      profiledArgs.cwd,
    ].find((value): value is string => typeof value === "string" && path.isAbsolute(value));
    const lifecycleOwner = [
      executionProject,
      project,
      observedProject,
      lifecycleProjectRoot ? path.basename(path.resolve(lifecycleProjectRoot)) : undefined,
    ].find((value): value is string => typeof value === "string"
      && value.trim().length > 0
      && !["unknown", "multi-project"].includes(value.trim().toLowerCase()));
    const lifecycleWorkflowKey = [metric.workflowKey, workflowKey, workflowOwner, requestedWorkflowKey]
      .find((value): value is string => typeof value === "string"
        && value.trim().length > 0
        && !["unknown", "unscoped"].includes(value.trim().toLowerCase()));
    const ownerWorkflowCorrelationKey = bridgeOwnerWorkflowCorrelationKey(lifecycleOwner, lifecycleWorkflowKey);

    const dotNotice = !prepared.blocked && !noticeInspectionTools.has(name)
      && rawEffectiveCall.args.traceId === metric.traceId
      ? await dotAlerts(rawEffectiveCall.args.traceId) : undefined;
    const complete = (
      rawData: unknown,
      ok = true,
      error?: string,
      options: { skipNoticeDelivery?: boolean } = {},
    ) => {
      if (rawData && typeof rawData === "object" && !Array.isArray(rawData)) {
        const result = rawData as Record<string, unknown>;
        const delegatedResult = result.result && typeof result.result === "object" && !Array.isArray(result.result)
          ? result.result as Record<string, unknown>
          : undefined;
        const traceIdFromResult = emittedTraceId(rawData);
        // A delegated observatory result echoes its historical filter, not a newly emitted lifecycle trace.
        if (!metric.traceId && traceIdFromResult && !(name !== effectivePrepared.toolName && effectivePrepared.toolName === "mssr_observatory_query")) metric.traceId = traceIdFromResult.slice(0, 128);
        const resultProfile = result.agentProfile ?? delegatedResult?.agentProfile;
        if (resultProfile && typeof resultProfile === "object" && !Array.isArray(resultProfile)) {
          const profile = resultProfile as Record<string, unknown>;
          if (metric.model === "unknown" && typeof profile.model === "string") metric.model = normalizeModelIdentifier(profile.model);
          if (metric.reasoningEffort === "unknown" && typeof profile.reasoningEffort === "string") {
            metric.reasoningEffort = profile.reasoningEffort.slice(0, 20);
          }
        }
      }
      const extracted = extractInternalNotices(rawData);
      for (const notice of extracted.notices) emitBridgeNotice(notice);
      const preview = toolContent(extracted.payload, undefined, name);
      const hasImages = preview.content.some((part) => part.type === "image");
      const outputChars = preview.content.reduce((total, part) => {
        if (part.type === "text") return total + part.text.length;
        if (part.type === "image") return total + part.data.length;
        if (part.type === "resource") return total + part.resource.blob.length;
        return total + part.uri.length + part.name.length;
      }, 0);
      const event = finishToolMetric(metric, ok, outputChars, error, extractToolResultMetric(name, rawData));
      const bridgeTiming = bridgeTimingFromResult(rawData);
      emitAutomaticMetricNotices(name, event, toolSchema, hasImages, bridgeTiming);
      const delivery = options.skipNoticeDelivery || noticeInspectionTools.has(name)
        ? undefined
        : drainBridgeNoticesWithinBudget(
          2,
          compactContextEnvelopeTools.has(name) ? 1_500 : 4_000,
          {
            traceId: metric.traceId,
            project: executionProject && executionProject !== "unknown" ? executionProject : undefined,
            workflowKey: metric.workflowKey && metric.workflowKey !== "unknown" && metric.workflowKey !== "unscoped"
              ? metric.workflowKey
              : undefined,
            ...(ownerWorkflowCorrelationKey ? { ownerWorkflowKey: ownerWorkflowCorrelationKey } : {}),
          },
        );
      const deliveredPayload = withBridgeLatencyMetadata(name, extracted.payload, event.durationMs);
      if (dotNotice && !options.skipNoticeDelivery && !hasImages && deliveredPayload
          && typeof deliveredPayload === "object" && !Array.isArray(deliveredPayload)) {
        return toolContent({ ...deliveredPayload, avisosDot: dotNotice }, delivery, name);
      }
      return toolContent(deliveredPayload, delivery, name);
    };

    try {
      if (prepared.blocked) {
        throw new Error(`${prepared.blocked.code}: ${prepared.blocked.message}`);
      }
      if (!modularToolRegistry.has(name)) throw new Error(`Unknown tool: ${name}`);
      // Local geometry save must never inherit an unrelated session trace.
      // Keep this additional guard limited to the new draft API.
      if (effectivePrepared.toolName === "geometry_topology_local_save") {
        const pin = effectiveCall.args.traceId;
        if (typeof pin !== "string" || !traceSnapshot.active || traceSnapshot.closed || traceSnapshot.traceId !== pin.trim()) {
          return complete({executed:false,status:"geometry-draft-trace-required",instruction:"Open the editor with a valid explicitly authorized saveTraceId, or request review. No draft was written."},true,undefined,{skipNoticeDelivery:true});
        }
      }
      // Break-glass applies ONLY to the exact recovery handler, never to
      // ordinary writes, commands or arbitrary delegated actions. The connector
      // may cache an older tool catalog without this dedicated recovery tool:
      // allow only an explicitly confirmed fallback to the same guarded handler.
      const directCoreRecovery = name === "project_context_recover_core"
        && effectivePrepared.toolName === name;
      const exactDelegatedCoreRecovery = name === "bridge_tool_action"
        && effectivePrepared.toolName === "project_context_recover_core"
        && args.toolName === "project_context_recover_core"
        && args.confirmToolName === "project_context_recover_core";
      const authorizedCoreRecovery = directCoreRecovery || exactDelegatedCoreRecovery;
      if (lifecyclePreflight?.intercepted && !authorizedCoreRecovery) {
        const reasonCodes = lifecyclePreflight.decision.reasonCodes.slice(0, 12);
        const traceRetry = toolSchema ? buildBridgeMssrTraceRetry(toolSchema, lifecyclePreflight) : null;
        const correlationMode = lifecyclePreflight.traceId
          ? "trace"
          : ownerWorkflowCorrelationKey
            ? "owner-workflow"
            : "none";
        const correlationScope = lifecyclePreflight.traceId
          ? `trace:${lifecyclePreflight.traceId}`
          : ownerWorkflowCorrelationKey
            ? `owner-workflow:${ownerWorkflowCorrelationKey}`
            : `unscoped:${metric.id}`;
        emitBridgeNotice({
          severity: "warning",
          code: "mssr-lifecycle-preflight-required",
          source: "mssr-lifecycle-preflight",
          message: `Bridge bloqueó ${name}; no se ejecutó porque requiere preflight MSSR (${reasonCodes.join(", ") || "lifecycle-review"}).`,
          details: {
            status: "mssr-lifecycle-preflight-required",
            originalTool: name,
            effectiveTool: lifecyclePreflight.originalTool,
            effect: lifecyclePreflight.effect,
            scale: lifecyclePreflight.scale,
            routePresent: lifecyclePreflight.routePresent,
            lifecycleAction: lifecyclePreflight.decision.action,
            reasonCodes,
            executed: false,
            traceId: lifecyclePreflight.traceId,
            ...(lifecycleOwner ? { project: lifecycleOwner } : {}),
            ...(lifecycleWorkflowKey ? { workflowKey: lifecycleWorkflowKey } : {}),
            correlation: {
              mode: correlationMode,
              ...(correlationMode === "owner-workflow" && ownerWorkflowCorrelationKey
                ? { ownerWorkflowKey: ownerWorkflowCorrelationKey }
                : {}),
            },
            nextTool: lifecyclePreflight.nextTool,
          },
          actions: lifecyclePreflight.nextTool
            ? [{
                label: "Completar el preflight MSSR",
                toolName: lifecyclePreflight.nextTool,
                instruction: lifecyclePreflight.instruction ?? "Completa el preflight MSSR antes de reintentar; Bridge no ejecutó la operación.",
              }]
            : [],
          dedupeKey: `mssr-lifecycle-preflight-required:${name}:${correlationScope}:${reasonCodes.join(",") || "lifecycle-review"}`,
        });
        return complete({
          executed: false,
          status: "mssr-lifecycle-preflight-required",
          originalTool: name,
          effectiveTool: lifecyclePreflight.originalTool,
          traceId: lifecyclePreflight.traceId,
          effect: lifecyclePreflight.effect,
          scale: lifecyclePreflight.scale,
          routePresent: lifecyclePreflight.routePresent,
          lifecycleDecision: lifecyclePreflight.decision,
          nextAction: lifecyclePreflight.nextTool
            ? {
                toolName: lifecyclePreflight.nextTool,
                ...(lifecyclePreflight.traceId ? { traceId: lifecyclePreflight.traceId } : {}),
                instruction: lifecyclePreflight.instruction,
              }
            : null,
          ...(traceRetry ? { traceRetry } : {}),
          instruction: traceRetry?.instruction ?? "La operación original no se ejecutó. Completa el preflight MSSR indicado, procesa su contexto/skills y reintenta la misma operación.",
        }, true, undefined, { skipNoticeDelivery: true });
      }
      const crossRepoOwnershipInput = name === "bridge_tool_action"
        && args.crossRepoOwnership !== null
        && typeof args.crossRepoOwnership === "object"
        && !Array.isArray(args.crossRepoOwnership)
        ? args.crossRepoOwnership
        : undefined;
      if (crossRepoOwnershipInput) {
        const parsedOwnership = mssrCrossRepoAssetOwnershipInputSchema.safeParse(crossRepoOwnershipInput);
        const ownershipDecision = parsedOwnership.success
          ? evaluateMssrCrossRepoAssetOwnership(parsedOwnership.data)
          : null;
        const blockedReasons: string[] = parsedOwnership.success
          ? []
          : parsedOwnership.error.issues.slice(0, 8).map((issue) => `invalid:${issue.path.join(".") || "transaction"}`);
        const transaction = parsedOwnership.success ? parsedOwnership.data : null;
        const currentTraceId = traceSnapshot.traceId;
        const currentTraceState = currentTraceId ? readPersistedMssrTraceState(currentTraceId) : null;
        const relatedTraceState = transaction?.relatedTraceId
          ? readPersistedMssrTraceState(transaction.relatedTraceId)
          : null;
        const actualTargetProject = currentTraceState?.project ?? traceSnapshot.project ?? executionProject;
        const normalizeProjectId = (value: string | undefined) => value?.trim().toLocaleLowerCase("en-US");
        const targetRoot = inheritedProjectRoot ?? lifecycleProjectRoot;
        const resolvedTargetRoot = targetRoot ? path.resolve(targetRoot) : undefined;
        const requestedWritePath = typeof effectivePrepared.args.path === "string"
          ? path.resolve(effectivePrepared.args.path)
          : undefined;
        const targetRelativePath = resolvedTargetRoot && requestedWritePath
          ? path.relative(resolvedTargetRoot, requestedWritePath)
          : undefined;
        const targetPathIsWithinProject = typeof targetRelativePath === "string"
          && targetRelativePath.length > 0
          && targetRelativePath !== ".."
          && !targetRelativePath.startsWith(`..${path.sep}`)
          && !path.isAbsolute(targetRelativePath);
        const normalizedTargetRef = targetRelativePath?.replace(/\\/g, "/").toLocaleLowerCase("en-US");

        if (effectivePrepared.toolName !== "write_text_file") blockedReasons.push("unsupported-write-target");
        if (ownershipDecision?.hostWriteGate !== "host-preflight-required") blockedReasons.push(`ownership-gate:${ownershipDecision?.hostWriteGate ?? "invalid"}`);
        if (!transaction?.expectedOwnerProject || !transaction.ownerClaim
          || normalizeProjectId(transaction.expectedOwnerProject) !== normalizeProjectId(transaction.ownerClaim.ownerProject)) {
          blockedReasons.push("owner-claim-does-not-match-expected-owner");
        }
        if (!currentTraceId || transaction?.currentTraceId !== currentTraceId || !currentTraceState || currentTraceState.closed) {
          blockedReasons.push("current-target-trace-not-active");
        }
        if (transaction && normalizeProjectId(actualTargetProject) !== normalizeProjectId(transaction.targetProject)) {
          blockedReasons.push("target-project-does-not-match-current-trace");
        }
        if (transaction && resolvedTargetRoot
          && normalizeProjectId(path.basename(resolvedTargetRoot)) !== normalizeProjectId(transaction.targetProject)) {
          blockedReasons.push("target-root-project-mismatch");
        }
        if (transaction && normalizeProjectId(currentTraceState?.project ?? undefined) !== normalizeProjectId(transaction.targetProject)) {
          blockedReasons.push("current-trace-owner-mismatch");
        }
        if (transaction && transaction.sourceProject !== transaction.targetProject
          && (!relatedTraceState
            || relatedTraceState.traceId !== transaction.relatedTraceId
            || normalizeProjectId(relatedTraceState.project) !== normalizeProjectId(transaction.sourceProject))) {
          blockedReasons.push("related-source-trace-owner-mismatch");
        }
        if (transaction && transaction.sourceProject !== transaction.targetProject) {
          blockedReasons.push("dedicated-bridge-cross-repo-transaction-required");
        }
        if (transaction && transaction.sourceProject !== transaction.targetProject && transaction.sourceRefs.length === 0) {
          blockedReasons.push("source-artifact-ref-required");
        }
        if (!resolvedTargetRoot || !targetPathIsWithinProject) blockedReasons.push("destination-outside-observed-target-project");
        if (!normalizedTargetRef || !transaction?.targetRefs.some((ref) => ref.replace(/\\/g, "/").toLocaleLowerCase("en-US") === normalizedTargetRef)) {
          blockedReasons.push("destination-ref-not-declared");
        }
        if (transaction?.destinationState !== "absent" || !requestedWritePath || fs.existsSync(requestedWritePath)) {
          blockedReasons.push("destination-not-confirmed-absent");
        }

        if (blockedReasons.length > 0) {
          return complete({
            executed: false,
            status: "mssr-cross-repo-write-preflight-required",
            transactionId: transaction?.transactionId ?? null,
            ownershipDecision,
            blockedReasons: [...new Set(blockedReasons)],
            traceId: currentTraceId,
            targetProject: actualTargetProject ?? null,
            relatedTraceId: transaction?.relatedTraceId ?? null,
            instruction: "Bridge no ejecutó la escritura. Resuelve las evidencias de propiedad, trazas y destino indicadas antes de reintentar.",
          }, true, undefined, { skipNoticeDelivery: true });
        }
      }
      if (name === "bridge_cross_repo_transaction") {
        const action = effectivePrepared.args.action;
        const normalizeProjectId = (value: unknown) => typeof value === "string" ? value.trim().toLocaleLowerCase("en-US") : "";
        const normalizeRoot = (value: unknown) => typeof value === "string" && value.trim()
          ? (process.platform === "win32" ? path.resolve(value).toLocaleLowerCase("en-US") : path.resolve(value))
          : "";
        const blockedReasons: string[] = [];
        const currentTraceId = traceSnapshot.traceId;
        const currentTraceState = currentTraceId ? readPersistedMssrTraceState(currentTraceId) : null;
        if (!currentTraceId || !currentTraceState) blockedReasons.push("active-target-trace-required");

        let transactionId: string | null = typeof effectivePrepared.args.transactionId === "string"
          ? effectivePrepared.args.transactionId
          : null;
        if (action === "stage") {
          const parsedOwnership = mssrCrossRepoAssetOwnershipInputSchema.safeParse(effectivePrepared.args.ownership);
          const transaction = parsedOwnership.success ? parsedOwnership.data : null;
          transactionId = transaction?.transactionId ?? null;
          if (!parsedOwnership.success) blockedReasons.push(...parsedOwnership.error.issues.slice(0, 8).map((issue) => `invalid:${issue.path.join(".") || "transaction"}`));
          const relatedTraceState = transaction?.relatedTraceId ? readPersistedMssrTraceState(transaction.relatedTraceId) : null;
          const targetRootHint = currentTraceId ? getSharedMssrTraceProjectRootHint(currentTraceId) : null;
          const sourceRootHint = transaction?.relatedTraceId ? getSharedMssrTraceProjectRootHint(transaction.relatedTraceId) : null;
          const suppliedTargetRoot = normalizeRoot(effectivePrepared.args.targetRoot);
          const suppliedSourceRoot = normalizeRoot(effectivePrepared.args.sourceRoot);
          if (!transaction?.explicitCopyReview || !["copy", "export"].includes(transaction.operation)) blockedReasons.push("explicit-reviewed-copy-required");
          if (!transaction?.expectedOwnerProject || !transaction.ownerClaim
            || normalizeProjectId(transaction.expectedOwnerProject) !== normalizeProjectId(transaction.ownerClaim.ownerProject)) blockedReasons.push("owner-claim-does-not-match-expected-owner");
          if (!currentTraceId || transaction?.currentTraceId !== currentTraceId || !currentTraceState || currentTraceState.closed) blockedReasons.push("current-target-trace-not-active");
          if (transaction && normalizeProjectId(currentTraceState?.project ?? traceSnapshot.project) !== normalizeProjectId(transaction.targetProject)) blockedReasons.push("current-trace-owner-mismatch");
          if (!transaction?.relatedTraceId || transaction.relatedTraceId === transaction.currentTraceId || !relatedTraceState
            || normalizeProjectId(relatedTraceState.project) !== normalizeProjectId(transaction.sourceProject)) blockedReasons.push("related-source-trace-owner-mismatch");
          if (!targetRootHint || suppliedTargetRoot !== normalizeRoot(targetRootHint)) blockedReasons.push("target-root-not-observed-for-active-trace");
          if (!sourceRootHint || suppliedSourceRoot !== normalizeRoot(sourceRootHint)) blockedReasons.push("source-root-not-observed-for-related-trace");
          if (inheritedProjectRoot && normalizeRoot(inheritedProjectRoot) !== suppliedTargetRoot) blockedReasons.push("target-root-differs-from-session-context");
          if (transaction && normalizeProjectId(path.basename(path.resolve(String(effectivePrepared.args.sourceRoot ?? "")))) !== normalizeProjectId(transaction.sourceProject)) blockedReasons.push("source-root-project-mismatch");
          if (transaction && normalizeProjectId(path.basename(path.resolve(String(effectivePrepared.args.targetRoot ?? "")))) !== normalizeProjectId(transaction.targetProject)) blockedReasons.push("target-root-project-mismatch");
          if (effectivePrepared.args.confirmTransactionId !== transaction?.transactionId) blockedReasons.push("transaction-id-confirmation-mismatch");
        } else if (["commit", "recover", "rollback"].includes(String(action))) {
          if (!transactionId || effectivePrepared.args.confirmTransactionId !== transactionId) blockedReasons.push("transaction-id-confirmation-mismatch");
          let journal = null;
          if (transactionId) {
            try { journal = await readCrossRepoTransactionJournal(transactionId); }
            catch (error) { blockedReasons.push(`journal-invalid:${error instanceof Error ? error.message : "read-failed"}`); }
          }
          if (!journal) blockedReasons.push("durable-transaction-journal-not-found");
          if (journal && normalizeProjectId(currentTraceState?.project ?? traceSnapshot.project) !== normalizeProjectId(journal.ownership.targetProject)) blockedReasons.push("current-trace-owner-mismatch");
          const rootHint = currentTraceId ? getSharedMssrTraceProjectRootHint(currentTraceId) : null;
          if (journal && (!rootHint || normalizeRoot(rootHint) !== normalizeRoot(journal.targetRoot))) blockedReasons.push("target-root-not-observed-for-active-trace");
          const relatedId = journal && typeof journal.ownership.relatedTraceId === "string" ? journal.ownership.relatedTraceId : null;
          const relatedState = relatedId ? readPersistedMssrTraceState(relatedId) : null;
          if (journal && (!relatedState || normalizeProjectId(relatedState.project) !== normalizeProjectId(journal.ownership.sourceProject))) blockedReasons.push("related-source-trace-owner-mismatch");
          const sourceRootHint = relatedId ? getSharedMssrTraceProjectRootHint(relatedId) : null;
          if (journal && sourceRootHint && normalizeRoot(sourceRootHint) !== normalizeRoot(journal.sourceRoot)) blockedReasons.push("source-root-differs-from-related-trace");
          if (journal && action === "commit") {
            const expectedPointerRef = path.relative(journal.targetRoot, journal.pointerPath).replace(/\\/g, "/").toLocaleLowerCase("en-US");
            if (typeof effectivePrepared.args.pointerRef !== "string" || effectivePrepared.args.pointerRef.replace(/\\/g, "/").toLocaleLowerCase("en-US") !== expectedPointerRef) blockedReasons.push("pointer-ref-differs-from-transaction-journal");
          }
        } else {
          blockedReasons.push("unsupported-transaction-action");
        }

        if (blockedReasons.length > 0) {
          return complete({
            executed: false,
            status: "mssr-cross-repo-write-preflight-required",
            transactionId,
            traceId: currentTraceId,
            targetProject: currentTraceState?.project ?? traceSnapshot.project ?? null,
            blockedReasons: [...new Set(blockedReasons)],
            instruction: "Bridge no ejecutó la transacción. Carga ambos proyectos, conserva las trazas observadas y corrige cada evidencia antes de reintentar.",
          }, true, undefined, { skipNoticeDelivery: true });
        }
      }
      emitRoutingComplianceNotice(name, metric, effectiveToolSchema?.annotations?.destructiveHint === true, routingCompliance);
      if (inheritedProjectRoot) {
        try {
          architectureImpactPrepared = await prepareBridgeArchitectureImpactHostAdoption({
            projectRoot: inheritedProjectRoot,
            toolName: effectivePrepared.toolName,
            args: effectivePrepared.args,
          });
        } catch (error) {
          emitArchitectureImpactFailure(inheritedProjectRoot, effectivePrepared.toolName, error);
        }
      }
      const result = await modularToolRegistry.call(name, args, toolCallContext);
      if (architectureImpactPrepared) {
        try {
          emitArchitectureImpactEvaluation(await evaluatePreparedBridgeArchitectureImpact(architectureImpactPrepared));
        } catch (error) {
          emitArchitectureImpactFailure(architectureImpactPrepared.projectRoot, effectiveCall.toolName, error);
        }
      }
      if (name === "project_context_load") {
        const loadedRoot = typeof profiledArgs.projectRoot === "string" ? profiledArgs.projectRoot.trim() : "";
        if (loadedRoot) {
          pendingContextRoots.add(loadedRoot);
          const scopeKey = projectRootScopeKey(hostProfile.sessionKey, normalizeWorkflowKey(profiledArgs.workflowKey));
          if (scopeKey) {
            sessionProjectRoots.delete(scopeKey);
            sessionProjectRoots.set(scopeKey, loadedRoot);
            while (sessionProjectRoots.size > maxScopedMetricEntries) {
              const oldest = sessionProjectRoots.keys().next().value;
              if (typeof oldest !== "string") break;
              sessionProjectRoots.delete(oldest);
            }
          }
        }
        if (observedProject) pendingContextProjects.add(observedProject);
      }
      for (const notice of mssrTraceSession.observe(name, args, result)) emitBridgeNotice(notice);
      // A successful explicit route selects its owner, not the last repository
      // inspected by project_context_load. Keep only a project hint, never a
      // trace choice: ambiguous candidates still require explicit identity.
      if (hostProfile.sessionKey && observedProject
          && (effectivePrepared.toolName === "skill_bootstrap" || effectivePrepared.toolName === "skill_route_plan")
          && typeof effectivePrepared.args.projectRoot === "string" && effectivePrepared.args.projectRoot.trim()) {
        const routed = mssrTraceSession.snapshot();
        if (routed.active && !routed.closed && routed.traceId === emittedTraceId(result)
            && routed.routeCount > 0 && routed.project?.toLowerCase() === observedProject.toLowerCase()) {
          sessionProjects.delete(hostProfile.sessionKey);
          sessionProjects.set(hostProfile.sessionKey, observedProject);
          while (sessionProjects.size > maxScopedMetricEntries) {
            const oldest = sessionProjects.keys().next().value;
            if (typeof oldest !== "string") break;
            sessionProjects.delete(oldest);
          }
          const scopeKey = projectRootScopeKey(hostProfile.sessionKey, normalizeWorkflowKey(effectivePrepared.args.workflowKey) ?? normalizeWorkflowKey(routed.workflowKey));
          if (scopeKey) {
            sessionProjectRoots.delete(scopeKey);
            sessionProjectRoots.set(scopeKey, effectivePrepared.args.projectRoot);
            while (sessionProjectRoots.size > maxScopedMetricEntries) {
              const oldest = sessionProjectRoots.keys().next().value;
              if (typeof oldest !== "string") break;
              sessionProjectRoots.delete(oldest);
            }
          }
        }
      }
      if (startsNewRoute && emittedTraceId(result)) {
        pendingContextProjects.clear();
        pendingContextRoots.clear();
      }
      return complete(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/^Project-context selection exceeds \d+ bytes: |^Project context source '[^']+' exceeds \d+ bytes after selection\./.test(message)) {
        return complete({
          error: message,
          code: "mssr-core-budget-blocked",
          ordinaryWritesRemainProtected: true,
          nextAction: {
            toolName: "project_context_load",
            instruction: "Revisa el proyecto con includeProjectContext=false y herramientas de lectura. Recupera únicamente el core indexado con project_context_recover_core, SHA-256 y texto revisado. Si el catálogo del conector no muestra esa herramienta, consulta bridge_tool_schema y usa bridge_tool_action con toolName=confirmToolName=project_context_recover_core y los argumentos exactos. Después repite project_context_load y skill_bootstrap.",
          },
          emergencyTool: "project_context_recover_core",
        }, false, message);
      }
      return complete({ error: message }, false, message);
    }
    });
  };

  if (modern) server.setRequestHandler("tools/call", callTool);
  else server.setRequestHandler(CallToolRequestSchema, callTool);
}

function bridgeServerOptions(events?:EventHandler) {
  const profile = getBridgeToolProfile();
  if (profile === "portable") return {
    capabilities: { ...(events?{events:{}}:{}), tools: { listChanged: true }, resources: {}, logging: {} },
    instructions: "Bridge MCP portable profile. Operate only on the authorized local host and roots. Discover tools from the current catalog; use bridge_tool_schema before unfamiliar calls, and prefer the smallest specific tool. For substantial work resolve the project root and call project_context_load; respect AGENTS.md. For a new or uninitialized project, inspect project_context_load.onboarding for an AGENTS draft and explicit initialization arguments. Confirm scope, bootstrap before mutation, preserve existing instructions, and initialize only with authorization and cleanupLegacyArtifacts=false. Verify health and reload context afterward. Bundled MSSR supports structured intent, phase-specific skill_bootstrap, exact continuation pages, verification and outcome checkpoints. Read before writing, preserve unrelated changes, verify persisted output and use explicit Git destinations. Only explicitly configured optional providers are registered in addition to local tools; registration does not prove provider readiness. Inspect the live catalog and provider status before use; do not infer availability or bypass missing tools. Existing Godot scene/config write protection remains in force. Never claim success without observable results.",
  };
  return {
    capabilities: { ...(events?{events:{}}:{}), tools: { listChanged: true }, resources: {}, logging: {} },
    instructions: [
      "This server controls the authorized local host. When substantial work begins in a known repository, call project_context_load once with the project root and current task so project rules, context, state, and workflow guides become active.",
      "When a user describes a repeatable multi-step process, says it should happen every time or in future, asks for a skill/pipeline/template/hook, or an existing reusable workflow may apply, call workflow_guide_recommend. Uploaded audio/video requests to listen, transcribe, inspect, or understand also require workflow-guide discovery before any generic ASR fallback; when narrated-media-review matches, load it and use media_review_ingest rather than improvising Whisper while the canonical pipeline is healthy. Follow load_existing with workflow_guide_load, follow use_existing_skill with skill_load, and propose a new guide only when neither a guide nor an existing skill owns the procedure. Call workflow_guide_create only when the user asks or approves.",
      "At the close of substantial or long-running work, when an observable error, incident, repeated friction, manual workaround, routing defect, stale runtime, lifecycle problem, or missing capability occurred, load skill-maintenance-loop for the close phase and persist a concise incident in the canonical owner ledger. Record symptom, reproduction/evidence, cause or unresolved status, correction, regression and follow-up; never record private chain-of-thought.",
      "For Blender modeling references, distinguish a perspective design master from the orthographic geometric master. Persist ChatGPT-generated references through image_asset_import_files using authorized file parameters, then normalize with image_reference_pack_prepare, require semantic visual QA, validate with blender_validate_reference_pack, and install with blender_install_reference_pack. Keep blender_setup_character_references only as the four-view compatibility path. Use blender_review_bundle for comparable model evidence before editing.",
      "For images generated or edited by ChatGPT, image_asset_import_files is the default ChatGPT-to-PC transport. If its dedicated connector schema is missing, inspect the runtime schema and use bridge_tool_action with toolName/confirmToolName=image_asset_import_files and the ChatGPT-authorized image files in the wrapper's top-level files parameter; never put those files inside arguments or convert/reconstruct them as Base64. If the current bridge_tool_action schema itself lacks top-level files, treat the connector catalog as stale: preserve the already-generated image, refresh/reopen the connector or start a new chat, and do not regenerate merely to change transport shape. image_asset_save is compatibility-only when direct authorized file transport is genuinely unavailable and actual image bytes already exist natively.",
      "For existing local binary evidence that must cross from the local host into the MCP client, prefer binary_file_attach for bounded files: it verifies the source, registers an opaque read-only MCP resource, and returns standard embedded-resource/resource_link content without exposing Base64 in the text payload. Use binary_file_read_chunk only when the client cannot consume MCP resources or the file exceeds the bounded resource limit. For ChatGPT-to-PC writes, use binary_file_write for small payloads or binary_upload_begin/append/status/finish for resumable large transfers, then verify with binary_file_info.",
      "When ChatGPT must visually inspect existing local PNG, JPEG, or WebP files for its own reasoning, use image_file_attach so the original bytes reach the model unchanged. When the user explicitly needs the same local evidence rendered visibly in ChatGPT, first prepare a bounded high-resolution copy with image_chat_preview_prepare and expose that preview with binary_file_attach mode=both so the client can render or materialize standard MCP resource content in one call. If the current host does not surface MCP resources to the user or sandbox, fall back to binary_file_read_chunk plus host-side reconstruction, or an MCP App UI when available. Verify SHA-256 across any reconstruction and do not claim UI visibility merely because the model received the bytes.",
      "When the user asks you to look at, inspect, read, or review the current TabletWhiteboard view, call whiteboard_capture_pc_view so the connected PC creates a fresh viewport PNG at its exact pan and zoom and the image is attached to the result. Use whiteboard_latest_capture only when the user explicitly wants the last saved image without taking a new one.",
      "When the user asks you to write, explain, diagram, annotate, or place an existing image inside TabletWhiteboard, use whiteboard_add_text for structured prose, whiteboard_add_diagram for safe shapes, arrows, polylines and Bezier paths, whiteboard_add_svg only for sanitized SVG markup, and whiteboard_insert_image only for an existing local PNG, JPEG, or WebP. These tools write to ChatGPT's separate locked layer; do not claim an object exists until the tool confirms it.",
      "Bridge anomaly notices are delivered inside normal tool responses as bridgeNotices and are removed from the pending queue after delivery. Their bounded actions are suggested preflights or recovery steps, never authorization. Delivered notices remain visible in the dashboard recent-history view for 24 hours so unresolved triggers are not lost.",
      "Bridge automatically propagates an MSSR trace inside the current MCP session, through a bounded process-shared lease and, after coordinator-memory loss, from persisted SQLite state. Exact anonymized-session or project matches win; when connector metadata rotates across related repositories, Bridge may adopt only the single open trace for the same caller and never uses a skill name to choose between concurrent tasks. Keep explicit traceId for ambiguous, historical or deliberately selected resumes; treat ambiguous trace, mismatch, orphan load, missing required skill, and outcome-without-route notices as control evidence that may require replanning.",
      "Use skill_route_plan for inspection. When applying a route, follow its nextAction and call skill_bootstrap. If bootstrap returns mustContinue=true, call its exact skill_context_next action repeatedly on the same trace until status=complete before dependent work; notices are recovery reminders, not context transport. A complete response exposes lifecycleGate: execute any exact postContextAction first, then finish the real phase and checkpoint/replan/close explicitly; context delivery never proves use or success. Oversized workflow guides are deliberately split into workflow_guide_load instead of consuming the compact bootstrap envelope. Required obligations and accepted optional roots remain distinct across every page. Use mssr_context_proposal_review before considering a delivered persistence proposal; review-ready is not write authorization. Use individual skill_load only for focused recovery. Before tools that consume runtime ids, follow metadata.usage preflights and never invent sessions, snapshots, uploads, Studios or provider tool names.",
      "Bridge correlates ChatGPT tool calls with the anonymized openai/session metadata when the host provides it. An mssr-unrouted-tool-call notice means an eligible tool ran without a compatible route; continue safely, but bootstrap MSSR before the next substantial chain. Bootstrap and diagnostic tools are excluded from trace-coverage denominators.",
      "For long or multi-phase chatgpt-web work, keep the user-visible host alive with bounded progress checkpoints at scope/owner resolution, before another opaque tool phase, after material results or delegated handoffs, after classified failures/replans, before persistence, and at closure. Report only observable facts, active phase/owner, and the next gate; never private chain-of-thought. Record an MSSR outcome and return a concise result or concrete blocker when the task ends. Bridge may emit mssr-web-outcome-missing-after-idle after substantive tool activity without an observable outcome; treat it as an in-band lifecycle reminder to communicate before another long chain, not proof that the UI failed to render. Bridge notices cannot interrupt an active opaque tool call or push directly to the user outside a later tool response.",
      "Never claim that a guide, file, image, build, Blender scene, or other side effect exists until a tool result confirms it.",
    ].join(" "),
  };
}

export function createBridgeServer(events?:EventHandler) {
  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    bridgeServerOptions(events),
  );
  configureBridgeServer(server as unknown as BridgeServerSurface, false);
  if(events) registerEvents(server,server instanceof ModernServer,events);
  return server;
}

export function createModernBridgeServer(events?:EventHandler) {
  const server = new ModernServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    bridgeServerOptions(events),
  );
  configureBridgeServer(server as unknown as BridgeServerSurface, true);
  if(events) registerEvents(server,server instanceof ModernServer,events);
  return server;
}
