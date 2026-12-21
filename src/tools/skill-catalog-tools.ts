import { compactRouteContextPlane, compactRouteNearMatches } from "../compact-route-context.js";
import { isToolEnabled, getBridgeToolProfile } from "../tool-portability.js";
import { createHash } from "node:crypto";
import { watch, type Dirent, type FSWatcher } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import type { BridgeToolModule } from "./types.js";
import { assertPathAllowedAsync, prepareToolPathPolicy } from "./shared/path.js";
import { BridgeTimingCollector, compactBridgeTimingEnvelope } from "./shared/timing.js";
import {
  callRobloxMcpTool,
  callRobloxMcpToolForStudio,
  inspectRobloxMcpTools,
  inspectRobloxMcpToolsForDiscovery,
  inspectRobloxStudioState,
  parseRobloxStudios,
  robloxMcpConnectionStatus,
  type RobloxMcpTool,
  type RobloxMcpToolCatalogHealth,
} from "../integrations/roblox-mcp-client.js";
import {
  SKILL_ACTIONS,
  SKILL_ARTIFACTS,
  SKILL_CALLERS,
  SKILL_DOMAINS,
  SKILL_NEEDS,
  SKILL_PHASES,
  SKILL_RISKS,
  SKILL_SIGNALS,
  SKILL_STAGES,
  auditSkillRouting,
  canonicalizeSkillEntries,
  normalizeMssrIntent,
  planSkillRoute,
  structuredSkillIntentSchema,
  type IntentNormalizationResult,
  type SkillEntry,
  type SkillSource,
} from "./skill-routing.js";
import {
  MAX_HOST_CONTEXT_MESSAGE_CHARS,
  MAX_HOST_PROJECT_CONTEXT_CHARS,
  MAX_HOST_PROJECT_CONTEXT_MODULES,
  MSSR_FIRST_PARTY_SKILL_MANIFEST,
  MSSR_FIRST_PARTY_SKILL_NAMES,
  MSSR_SKILL_DECISIONS,
  MSSR_SKILL_DECISION_REASONS,
  acknowledgeProjectContextInbox,
  isMssrFirstPartySkillName,
  loadProjectContextHost,
  mssrFirstPartySkillsRoot,
  mssrSkillDecisionSchema,
  continueSkillContextPage,
  planSkillContextPage,
  planMssrContextPersistenceReviews,
  projectContextAcknowledgeInputSchema,
  resolveMssrHostSkillSelection,
  shouldLoadProjectChangeHistory,
  type SkillContextMode,
  type PlannedSkillContext,
  type SkillContextRetentionReceipt,
  type SkillReferenceMode,
} from "@mssr/core";
import {
  MSSR_CONTEXT_MESSAGE_INPUT_SCHEMA,
  mssrContextMessageToBridgeNotice,
  selectBridgeMssrContextMessages,
} from "../mssr-context-messages.js";
import {
  hashMssrTask,
  recordMssrEvent,
  recordMssrContextAssembly,
  recordMssrProjectContextSelection,
  recordMssrRoute,
  recordMssrSkillDecision,
  recordMssrSkillLoad,
  resolveMssrTraceId,
} from "../mssr-observatory.js";
import { requireWorkflowKey } from "../runtime-identity.js";
import { buildMssrSystemAwareness, isRobloxMssrRoute } from "../mssr-system-awareness.js";
import { filterAcknowledgedContextMessages } from "../mssr-context-plane.js";
import { assembleProjectContext } from "../project-context-assembler.js";
import {
  clearSkillContextContinuation,
  readSkillContextContinuation,
  rememberSkillContextContinuation,
  type BridgeSkillContextContinuationEntry,
} from "../skill-context-continuation-state.js";
import { bootstrapDiagnosticSections, projectBootstrapPresentation, jsonCharacterLength, skillContextCompletionGate, skillContextNextAction, withBestEffortOptionalResponseField, withResponseChars } from "../skill-context-response.js";

const MAX_SKILL_FILE_CHARS = 160_000;
const MAX_DISCOVERED_SKILLS = 600;
const MAX_INLINE_WORKFLOW_GUIDE_CHARS = 6_000;
const routeResponseModes = ["compact", "debug"] as const;
const reasoningEfforts = ["low", "medium", "high", "xhigh", "max", "ultra", "unknown"] as const;

type SkillEntryCacheRecord = {
  size: number;
  mtimeMs: number;
  ctimeMs: number;
  entry: SkillEntry;
};

const skillEntryCache = new Map<string, SkillEntryCacheRecord>();
const MAX_SKILL_ENTRY_CACHE = 1_024;

function skillEntryCacheKey(skillPath: string, source: SkillSource, origin?: string): string {
  return `${source}\u0000${origin ?? ""}\u0000${path.resolve(skillPath)}`;
}

function rememberSkillEntryCache(key: string, record: SkillEntryCacheRecord): void {
  skillEntryCache.delete(key);
  skillEntryCache.set(key, record);
  while (skillEntryCache.size > MAX_SKILL_ENTRY_CACHE) {
    const oldest = skillEntryCache.keys().next().value;
    if (typeof oldest !== "string") break;
    skillEntryCache.delete(oldest);
  }
}

type CodexSkillDiscoveryCacheRecord = {
  capturedAtMs: number;
  skills: SkillEntry[];
  warnings: string[];
};

const CODEX_SKILL_DISCOVERY_TTL_MS = Math.max(1_000, Number(process.env.BRIDGE_MCP_SKILL_CATALOG_TTL_MS || 30_000));
let codexSkillDiscoveryCache: CodexSkillDiscoveryCacheRecord | null = null;
const codexSkillWatchers: FSWatcher[] = [];
const codexSkillWatchedRoots = new Set<string>();
const codexSkillWatcherFallbackRoots = new Set<string>();
let codexSkillDiscoveryScanCount = 0;
let codexSkillDiscoveryCacheHitCount = 0;
let codexSkillWatcherInvalidationCount = 0;

function codexSkillWatcherRootKey(root: string): string {
  const resolved = path.resolve(root);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function invalidateCodexSkillDiscoveryCache(): void {
  codexSkillWatcherInvalidationCount += 1;
  codexSkillDiscoveryCache = null;
  skillEntryCache.clear();
}

function registerCodexSkillWatcher(rootKey: string, watcher: FSWatcher): void {
  codexSkillWatchedRoots.add(rootKey);
  codexSkillWatcherFallbackRoots.delete(rootKey);
  watcher.on("error", () => {
    codexSkillWatchedRoots.delete(rootKey);
    codexSkillWatcherFallbackRoots.add(rootKey);
    try { watcher.close(); } catch { /* best effort */ }
    invalidateCodexSkillDiscoveryCache();
  });
  codexSkillWatchers.push(watcher);
}

function cloneCodexSkillDiscovery(record: CodexSkillDiscoveryCacheRecord): { skills: SkillEntry[]; warnings: string[] } {
  return {
    skills: record.skills.map((skill) => ({ ...skill })),
    warnings: [...record.warnings],
  };
}

async function ensureCodexSkillWatchers(roots: string[]): Promise<void> {
  for (const root of roots) {
    const rootKey = codexSkillWatcherRootKey(root);
    if (codexSkillWatchedRoots.has(rootKey)) continue;
    if (!(await pathExists(root))) {
      codexSkillWatcherFallbackRoots.add(rootKey);
      continue;
    }
    try {
      const watcher = watch(root, { recursive: true, persistent: false }, () => invalidateCodexSkillDiscoveryCache());
      registerCodexSkillWatcher(rootKey, watcher);
    } catch {
      try {
        const watcher = watch(root, { persistent: false }, () => invalidateCodexSkillDiscoveryCache());
        registerCodexSkillWatcher(rootKey, watcher);
      } catch {
        codexSkillWatcherFallbackRoots.add(rootKey);
      }
    }
  }
}

function codexSkillDiscoveryCacheStatus() {
  return {
    mode: codexSkillWatcherFallbackRoots.size > 0 ? "ttl-fallback" as const : "watcher" as const,
    ttlMs: CODEX_SKILL_DISCOVERY_TTL_MS,
    watchedRootCount: codexSkillWatchedRoots.size,
    fallbackRootCount: codexSkillWatcherFallbackRoots.size,
    scanCount: codexSkillDiscoveryScanCount,
    cacheHitCount: codexSkillDiscoveryCacheHitCount,
    invalidationCount: codexSkillWatcherInvalidationCount,
    cacheAgeMs: codexSkillDiscoveryCache ? Math.max(0, Date.now() - codexSkillDiscoveryCache.capturedAtMs) : null,
  };
}

export function closeCodexSkillDiscoveryForTests(): void {
  for (const watcher of codexSkillWatchers.splice(0)) {
    try { watcher.close(); } catch { /* best effort test cleanup */ }
  }
  codexSkillWatchedRoots.clear();
  codexSkillWatcherFallbackRoots.clear();
  codexSkillDiscoveryCache = null;
  skillEntryCache.clear();
}

function contextCursorFingerprint(cursor: string): string {
  return createHash("sha256").update(cursor).digest("base64url");
}

function remainingContextSummary(page: {
  remaining: { required: Array<{ chars: number }>; accepted: Array<{ chars: number }> };
}) {
  const required = page.remaining.required;
  const accepted = page.remaining.accepted;
  const units = [...required, ...accepted];
  return {
    requiredCount: required.length,
    acceptedCount: accepted.length,
    units,
    chars: units.reduce((sum, unit) => sum + unit.chars, 0),
  };
}

function compactContextAssembly(
  page: Awaited<ReturnType<typeof planSkillContextPage>>,
  requestedContextChars: number,
  mode: SkillContextMode,
  references: SkillReferenceMode,
) {
  const remaining = remainingContextSummary(page);
  return {
    mode,
    includeReferences: references,
    maxContextChars: requestedContextChars,
    pageContextChars: page.maxContextChars,
    page: page.page,
    planningMode: page.planningMode,
    deliveredChars: page.deliveredChars,
    totalContextCharsLoaded: page.totalContextCharsLoaded,
    retainedContextCharsSaved: page.retainedContextCharsSaved,
    retained: page.retained,
    selectedChars: page.retainedContextCharsSaved + page.deliveredChars + remaining.chars,
    estimatedCharsSaved: page.estimatedCharsSaved,
    requiredCoreReservedChars: page.requiredCoreReservedChars,
    requiredModuleReservedChars: page.requiredModuleReservedChars,
    requiredOverflowChars: page.requiredOverflowChars,
    acceptedOverflowChars: page.remaining.accepted.reduce((sum, unit) => sum + unit.chars, 0),
    units: page.units,
    blocked: page.blocked,
    globallySelectedModules: {
      count: page.globallySelectedModules.length,
      chars: page.globallySelectedModules.reduce((sum, unit) => sum + unit.chars, 0),
    },
    skills: page.skills.map((item) => ({
      name: item.skill.name,
      required: item.obligation === "required",
      obligation: item.obligation,
      loaded: item.loaded,
      retainedContextCharsSaved: item.contextAssembly.retainedContextCharsSaved,
      contextSatisfied: item.contextAssembly.contextSatisfied,
      retainedUnits: item.contextAssembly.retainedUnits,
      coreCharsLoaded: item.contextAssembly.coreCharsLoaded,
      moduleCharsLoaded: item.contextAssembly.moduleCharsLoaded,
      totalCharsLoaded: item.contextAssembly.totalCharsLoaded,
      contextDeferred: item.contextAssembly.contextDeferred,
      ...(item.contextAssembly.skipped ? { skipped: true, skippedReason: item.contextAssembly.skippedReason } : {}),
    })),
  };
}

function loadedContextItems(page: Awaited<ReturnType<typeof planSkillContextPage>>): Array<Extract<PlannedSkillContext, { loaded: true }>> {
  return page.skills.filter((item): item is Extract<PlannedSkillContext, { loaded: true }> => item.loaded && (
    item.content.length > 0 || (page.page === 1 && item.contextAssembly.retainedUnits.length > 0)
  ));
}

function compactLoadedContextItems(page: Awaited<ReturnType<typeof planSkillContextPage>>) {
  return loadedContextItems(page).map((item) => ({
    skill: { name: item.skill.name, source: item.skill.source },
    obligation: item.obligation,
    loaded: true,
    activationInstruction: item.activationInstruction,
    content: item.content,
    contextAssembly: {
      mode: item.contextAssembly.mode,
      manifestStatus: item.contextAssembly.manifestStatus,
      coreCharsLoaded: item.contextAssembly.coreCharsLoaded,
      moduleCharsLoaded: item.contextAssembly.moduleCharsLoaded,
      totalCharsLoaded: item.contextAssembly.totalCharsLoaded,
      selectedModules: item.contextAssembly.selectedModules,
      retainedContextCharsSaved: item.contextAssembly.retainedContextCharsSaved,
      contextSatisfied: item.contextAssembly.contextSatisfied,
      retainedUnits: item.contextAssembly.retainedUnits,
      contextDeferred: item.contextAssembly.contextDeferred,
      ...(item.contextAssembly.warning ? { warning: item.contextAssembly.warning } : {}),
    },
  }));
}

function compactDecisionSummary(value: unknown) {
  const decisions = Array.isArray(value) ? value.filter((item) => item && typeof item === "object") as Array<Record<string, unknown>> : [];
  const reasons: Record<string, number> = {};
  for (const decision of decisions) {
    const reason = typeof decision.reason === "string" ? decision.reason : "unspecified";
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  }
  return {
    total: decisions.length,
    selected: decisions.filter((decision) => decision.selected === true).length,
    reasons,
  };
}

function compactBootstrapContextMessages(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value ?? null;
  const selection = value as Record<string, unknown>;
  return {
    selected: Array.isArray(selection.selected) ? selection.selected : [],
    decisionSummary: compactDecisionSummary(selection.decisions),
    selectedChars: selection.selectedChars,
    remainingChars: selection.remainingChars,
    remainingMessages: selection.remainingMessages,
    requiredBudgetExceeded: selection.requiredBudgetExceeded === true,
    requiredMessageOverflow: Array.isArray(selection.requiredMessageOverflow)
      ? selection.requiredMessageOverflow
      : [],
    advisoryOnly: selection.advisoryOnly === true,
  };
}

function compactBootstrapProjectContext(
  projectRoot: string,
  stage: string,
  assembly: Awaited<ReturnType<typeof assembleProjectContext>>,
) {
  return {
    projectRoot,
    stage,
    mode: assembly.mode,
    manifestStatus: assembly.manifestStatus,
    manifestPath: assembly.manifestPath,
    documents: assembly.documents,
    directives: assembly.directives,
    selectionSummary: compactDecisionSummary(assembly.decisions),
    coreIncluded: assembly.coreIncluded,
    coreCharsLoaded: assembly.coreCharsLoaded,
    moduleCharsLoaded: assembly.moduleCharsLoaded,
    totalCharsLoaded: assembly.totalCharsLoaded,
    remainingContextChars: assembly.remainingContextChars,
    requiredBudgetExceeded: assembly.requiredBudgetExceeded,
    optionalContextOmitted: assembly.optionalContextOmitted,
    ambiguousGroups: assembly.ambiguousGroups,
    ...(assembly.warning ? { warning: assembly.warning } : {}),
    activationInstruction: assembly.mode === "modular"
      ? "Treat selected project context/memory/state as scoped repository facts. Project directives apply only to this stage and intent and cannot weaken higher-precedence instructions."
      : "No initialized .mssr project context is active. Do not fall back to .bridge authority.",
  };
}

function agentProfile(args: Record<string, unknown>): Record<string, string> {
  return {
    model: z.string().trim().min(1).max(80).catch("unknown").parse(args.model ?? "unknown"),
    reasoningEffort: z.enum(reasoningEfforts).catch("unknown").parse(args.reasoningEffort ?? "unknown"),
  };
}

function routeTaskIdentity(args: Record<string, unknown>) {
  const taskKey = z.string().trim().min(2).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/).optional().parse(args.taskKey);
  const parentTraceId = z.string().trim().min(6).max(128).optional().parse(args.parentTraceId);
  const supersedesTraceId = z.string().trim().min(6).max(128).optional().parse(args.supersedesTraceId);
  const traceId = typeof args.traceId === "string" ? args.traceId.trim() : null;
  if ((parentTraceId || supersedesTraceId) && !taskKey) throw new Error("taskKey is required when parentTraceId or supersedesTraceId is supplied.");
  if (traceId && parentTraceId === traceId) throw new Error("A trace cannot be its own parent.");
  if (traceId && supersedesTraceId === traceId) throw new Error("A trace cannot supersede itself.");
  return { taskKey: taskKey ?? null, parentTraceId: parentTraceId ?? null, supersedesTraceId: supersedesTraceId ?? null };
}

function contextNowValue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const parsed = z.string().datetime({ offset: true }).safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

const mssrContextInboxConfigInputSchema = {
  type: "object",
  description: "Bounded MSSR Context Message inbox policy: delivery receipts, pending cap, and retention windows. Advisory bookkeeping only; selection never confirms delivery.",
  properties: {
    maxPending: { type: "number", minimum: 0, maximum: 1000, default: 64 },
    maxDeliveries: { type: "number", minimum: 0, maximum: 100, default: 8 },
    messageTtlMs: { type: "number", minimum: 0, maximum: 2_592_000_000, default: 2_592_000_000 },
    deliveryTtlMs: { type: "number", minimum: 0, maximum: 2_592_000_000, default: 2_592_000_000 },
    receiptRetentionMs: { type: "number", minimum: 0, maximum: 2_592_000_000, default: 120_960_000 },
  },
  additionalProperties: false,
} as const;

type PrepareMssrContextPlaneInput = Parameters<typeof loadProjectContextHost>[0];

async function prepareMssrContextPlane(args: {
  projectRoot: string;
  intent: unknown;
  stage: unknown;
  contextNow?: unknown;
  includeResearch?: boolean;
  maxProjectContextChars: number;
  maxProjectContextModules: number;
  maxContextMessages: number;
  maxContextMessageChars: number;
  inboxConfig?: unknown;
  contextMessages?: unknown;
}): Promise<Awaited<ReturnType<typeof loadProjectContextHost>>> {
  const input = {
    projectRoot: args.projectRoot,
    intent: structuredSkillIntentSchema.parse(args.intent),
    stage: z.enum(SKILL_STAGES).parse(args.stage),
    maxProjectContextChars: Math.min(Math.max(0, Math.floor(args.maxProjectContextChars)), MAX_HOST_PROJECT_CONTEXT_CHARS),
    maxProjectContextModules: Math.min(Math.max(0, Math.floor(args.maxProjectContextModules)), MAX_HOST_PROJECT_CONTEXT_MODULES),
    maxContextMessages: Math.min(Math.max(0, Math.floor(args.maxContextMessages)), 32),
    maxContextMessageChars: Math.min(Math.max(0, Math.floor(args.maxContextMessageChars)), MAX_HOST_CONTEXT_MESSAGE_CHARS),
    ...(args.contextNow !== undefined ? { now: contextNowValue(args.contextNow) } : {}),
    ...(args.includeResearch !== undefined ? { includeResearch: args.includeResearch } : {}),
    ...(args.inboxConfig !== undefined ? { inboxConfig: args.inboxConfig } : {}),
    ...(args.contextMessages !== undefined
      ? { contextMessages: await filterAcknowledgedContextMessages(args.projectRoot, args.contextMessages) }
      : {}),
  };
  return loadProjectContextHost(input as PrepareMssrContextPlaneInput);
}

async function acknowledgeMssrContextPlane(args: {
  projectRoot: string;
  messageIds: unknown;
  contextNow?: unknown;
}): Promise<Awaited<ReturnType<typeof acknowledgeProjectContextInbox>>> {
  const input = {
    projectRoot: args.projectRoot,
    messageIds: args.messageIds,
    ...(args.contextNow !== undefined ? { now: contextNowValue(args.contextNow) } : {}),
  };
  const parsed = projectContextAcknowledgeInputSchema.parse(input);
  return await acknowledgeProjectContextInbox(parsed);
}

function compactRoutedSkill(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const skill = value as Record<string, unknown>;
  const reasons = [
    ...(Array.isArray(skill.requiredBy) ? skill.requiredBy : []),
    ...(Array.isArray(skill.reasons) ? skill.reasons : []),
  ].filter((item): item is string => typeof item === "string");
  return {
    name: skill.name,
    source: skill.source,
    phase: skill.phase,
    required: skill.required === true,
    reason: reasons.slice(0, 2).join("; "),
  };
}


function compactSkillSourceHealth(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const health = value as Record<string, unknown>;
  const codexValue = health.codex;
  if (!codexValue || typeof codexValue !== "object" || Array.isArray(codexValue)) return health;
  const { discoveryCache: _discoveryCache, ...compactCodex } = codexValue as Record<string, unknown>;
  return { ...health, codex: compactCodex };
}

function compactWorkflowGuideRecommendation(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  const reusable = input.reusablePattern && typeof input.reusablePattern === "object" && !Array.isArray(input.reusablePattern)
    ? input.reusablePattern as Record<string, unknown>
    : null;
  const coverage = input.existingSkillCoverage && typeof input.existingSkillCoverage === "object" && !Array.isArray(input.existingSkillCoverage)
    ? input.existingSkillCoverage as Record<string, unknown>
    : null;
  const compactMatches = (items: unknown, strongOnly = false) => Array.isArray(items)
    ? items
      .filter((item) => item && typeof item === "object" && !Array.isArray(item))
      .map((item) => item as Record<string, unknown>)
      .filter((item) => !strongOnly || item.strongMatch === true)
      .slice(0, 3)
      .map((item) => ({
        name: item.name,
        title: item.title,
        source: item.source,
        score: item.score,
        strongMatch: item.strongMatch === true,
        reasons: Array.isArray(item.reasons) ? item.reasons.filter((reason): reason is string => typeof reason === "string").slice(0, 2) : [],
      }))
    : [];
  return {
    searchedScopes: Array.isArray(input.searchedScopes) ? input.searchedScopes.slice(0, 4) : [],
    guideCount: input.guideCount,
    guideWarnings: Array.isArray(input.guideWarnings) ? input.guideWarnings.slice(0, 3) : [],
    reusablePattern: reusable ? {
      detected: reusable.detected === true,
      score: reusable.score,
      signals: Array.isArray(reusable.signals) ? reusable.signals.slice(0, 4) : [],
    } : null,
    existingSkillCoverage: coverage ? {
      covered: coverage.covered === true,
      threshold: coverage.threshold,
      matches: compactMatches(coverage.matches),
      warningCount: Array.isArray(coverage.warnings) ? coverage.warnings.length : 0,
    } : null,
    matches: compactMatches(input.matches, true),
    recommendation: input.recommendation ?? null,
  };
}
function compactSkillRoute<T extends Record<string, unknown>>(route: T): Record<string, unknown> {
  const compactSkills = (value: unknown) => Array.isArray(value)
    ? value.map(compactRoutedSkill).filter((item): item is Record<string, unknown> => Boolean(item))
    : [];
  return {
    responseMode: "compact",
    traceId: route.traceId,
    workflowKey: route.workflowKey,
    taskKey: route.taskKey,
    parentTraceId: route.parentTraceId,
    supersedesTraceId: route.supersedesTraceId,
    stage: route.stage,
    caller: route.caller,
    agentProfile: route.agentProfile,
    classificationMode: route.classificationMode,
    contextUsed: route.contextUsed,
    contextCharacters: route.contextCharacters,
    classifier: route.classifier,
    semanticSignals: route.semanticSignals,
    intent: route.intent,
    intentResolution: route.intentResolution,
    workflows: route.workflows,
    nearMatches: compactRouteNearMatches(route.nearMatches),
    routingDiagnostics: route.routingDiagnostics,
    activeSkills: compactSkills(route.activeSkills),
    deferredSkills: compactSkills(route.deferredSkills),
    matches: compactSkills(route.matches),
    loadOrder: route.loadOrder,
    deferredLoadOrder: route.deferredLoadOrder,
    selectionBudget: route.selectionBudget,
    coverage: route.coverage,
    selectionPolicy: route.selectionPolicy,
    executionGuidance: route.executionGuidance,
    connectorExecution: route.connectorExecution,
    nextAction: route.nextAction,
    warnings: route.warnings,
    activationInstruction: route.activationInstruction,
    sourceHealth: compactSkillSourceHealth(route.sourceHealth),
    systemAwareness: route.systemAwareness,
    contextPlane: compactRouteContextPlane(route.contextPlane),
    contextMessages: compactBootstrapContextMessages(route.contextMessages),
    workflowGuideRecommendation: compactWorkflowGuideRecommendation(route.workflowGuideRecommendation),
    workflowGuide: route.workflowGuide,
    bridgeTiming: route.bridgeTiming,
    __bridgeNotices: route.__bridgeNotices,
  };
}

function connectorFallback(
  targetToolName: string,
  targetArguments: Record<string, unknown>,
  traceId: string,
  mode: "query" | "action" = "query",
): Record<string, unknown> {
  const wrapper = mode === "query" ? "bridge_tool_query" : "bridge_tool_action";
  return {
    policy: "direct-then-delegated",
    directToolName: targetToolName,
    instruction: `Call ${targetToolName} directly when it is present in the connector catalog. If it is absent, invoke ${wrapper} immediately with the exact fallback below; do not search the filesystem or retry guessed schemas first.`,
    fallback: {
      toolName: wrapper,
      arguments: {
        toolName: targetToolName,
        ...(mode === "action" ? { confirmToolName: targetToolName } : {}),
        traceId,
        arguments: targetArguments,
      },
    },
  };
}

async function resolveWorkflowGuideForTask(args: {
  task: string;
  projectRoot?: string | null;
  load: boolean;
  skillEntries?: SkillEntry[];
  skillWarnings?: string[];
}) {
  // Workflow guides are Bridge-owned orchestration, separate from MSSR skill routing.
  // Load lazily to avoid a static module cycle: workflow-guide-tools uses
  // findExistingSkillCoverage from this module when ranking guide-vs-skill ownership.
  const { recommendGuide, loadGuide } = await import("./workflow-guide-tools.js");
  const existingSkillCoverage = args.skillEntries
    ? findExistingSkillCoverageFromEntries(args.task, args.skillEntries, 5, args.skillWarnings ?? [])
    : undefined;
  const recommendation = await recommendGuide({
    task: args.task,
    projectRoot: args.projectRoot ?? undefined,
    maxResults: 5,
  }, undefined, existingSkillCoverage);
  const selectedGuideName = recommendation.recommendation?.action === "load_existing"
    ? recommendation.recommendation.guide
    : null;
  const workflowGuide = args.load && typeof selectedGuideName === "string" && selectedGuideName
    ? await loadGuide({
        name: selectedGuideName,
        projectRoot: args.projectRoot ?? undefined,
        includeManifest: true,
      })
    : null;
  return { recommendation, workflowGuide };
}

function mssrConnectorPaths(traceId: string): Record<string, unknown> {
  return {
    policy: "direct-then-delegated",
    instruction: "Use a dedicated MSSR tool when the connector exposes it. If absent, dispatch it immediately through the listed wrapper. Wrapper reachability is fallback usage, not direct exposure.",
    query: [
      "skill_route_audit",
      "skill_route_vocabulary",
      "skill_route_plan",
      "skill_bootstrap",
      "mssr_observatory_query",
      "mssr_trace_evidence",
    ],
    action: ["mssr_trace_record", "mssr_observatory_epoch_start", "mssr_skill_maintenance_index"],
    wrapperControl: { traceId },
    schemaPolicy: "The route-produced fallback arguments are authoritative. Call bridge_tool_schema only after schema-validation or when no exact fallback arguments were supplied.",
  };
}

function codexHome(): string {
  return path.resolve(process.env.CODEX_HOME?.trim() || (getBridgeToolProfile() === "portable" ? path.join(process.cwd(), "data", "codex") : path.join(os.homedir(), ".codex")));
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.stat(target);
    return true;
  } catch {
    return false;
  }
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).replace(/\\n/g, "\n").replace(/\\"/g, '"');
  }
  return trimmed;
}

function frontmatterValue(text: string, key: string): string {
  if (!text.startsWith("---")) return "";
  const end = text.indexOf("\n---", 3);
  if (end < 0) return "";
  const block = text.slice(3, end);
  const lines = block.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const prefix = `${key.toLowerCase()}:`;
    const line = lines[index];
    if (!line.toLowerCase().startsWith(prefix)) continue;
    const initial = line.slice(prefix.length).trim();
    if (initial === ">" || initial === ">-" || initial === "|" || initial === "|-") {
      const collected: string[] = [];
      for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
        if (!/^\s+/.test(lines[cursor])) break;
        collected.push(lines[cursor].trim());
      }
      return collected.join(initial.startsWith("|") ? "\n" : " ").trim();
    }
    return unquote(initial);
  }
  return "";
}

async function readSkillEntry(skillPath: string, source: SkillSource, origin?: string): Promise<SkillEntry | null> {
  const cacheKey = skillEntryCacheKey(skillPath, source, origin);
  try {
    const stat = await fs.stat(skillPath);
    if (!stat.isFile() || stat.size > MAX_SKILL_FILE_CHARS * 4) {
      skillEntryCache.delete(cacheKey);
      return null;
    }
    const cached = skillEntryCache.get(cacheKey);
    if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs && cached.ctimeMs === stat.ctimeMs) {
      rememberSkillEntryCache(cacheKey, cached);
      return cached.entry;
    }
    const text = await fs.readFile(skillPath, "utf8");
    const name = frontmatterValue(text, "name") || path.basename(path.dirname(skillPath));
    const description = frontmatterValue(text, "description");
    if (!name) {
      skillEntryCache.delete(cacheKey);
      return null;
    }
    const entry = { name, description, source, path: skillPath, origin, contentHash: createHash("sha256").update(text).digest("hex") } satisfies SkillEntry;
    rememberSkillEntryCache(cacheKey, { size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, entry });
    return entry;
  } catch {
    skillEntryCache.delete(cacheKey);
    return null;
  }
}

type SkillWalkResult = { skills: SkillEntry[]; warnings: string[] };

function isWithinRoot(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

async function walkSkillFiles(root: string, source: SkillSource, maxDepth: number, origin?: string): Promise<SkillWalkResult> {
  if (!(await pathExists(root))) return { skills: [], warnings: [] };
  const results: SkillEntry[] = [];
  const warnings: string[] = [];
  const visitedDirectories = new Set<string>();
  const preparedPathPolicy = source === "codex-plugin" ? undefined : await prepareToolPathPolicy();
  let canonicalRoot: string;
  try {
    canonicalRoot = await fs.realpath(root);
  } catch (error) {
    return { skills: [], warnings: [`Skill root unavailable (${origin ?? source}): ${root}: ${error instanceof Error ? error.message : String(error)}`] };
  }
  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > maxDepth || results.length >= MAX_DISCOVERED_SKILLS) return;
    let realDirectory: string;
    let entries: Dirent[];
    try {
      realDirectory = await fs.realpath(directory);
      // Plugin packages are managed runtime inputs. Permit read-only discovery only
      // while the resolved directory remains inside the exact plugin cache root;
      // do not broaden the Bridge's general filesystem policy to all of .codex.
      if (source === "codex-plugin") {
        if (!isWithinRoot(canonicalRoot, realDirectory)) throw new Error(`plugin directory resolves outside cache root: ${realDirectory}`);
      } else {
        await assertPathAllowedAsync(realDirectory, "read", preparedPathPolicy);
      }
      const visitKey = process.platform === "win32" ? realDirectory.toLowerCase() : realDirectory;
      if (visitedDirectories.has(visitKey)) return;
      visitedDirectories.add(visitKey);
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (depth === 0) warnings.push(`Skill root unreadable (${origin ?? source}): ${root}: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    for (const entry of entries) {
      if (results.length >= MAX_DISCOVERED_SKILLS) break;
      const fullPath = path.join(directory, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === "skill.md") {
        const skill = await readSkillEntry(fullPath, source, origin);
        if (skill) results.push(skill);
        continue;
      }
      if (entry.isSymbolicLink() && source === "codex-local") {
        try {
          const target = await fs.stat(fullPath);
          if (!target.isDirectory()) continue;
          // A directory link placed directly under CODEX_HOME/skills is an explicit
          // skill registration surface. Read only that linked skill's root SKILL.md;
          // do not recursively traverse the external target or broaden Bridge's
          // general path policy to the resolved directory.
          const linkedSkillPath = path.join(fullPath, "SKILL.md");
          const linkedSkillStat = await fs.stat(linkedSkillPath);
          if (!linkedSkillStat.isFile()) continue;
          const linkedSkill = await readSkillEntry(linkedSkillPath, source, origin);
          if (linkedSkill) results.push(linkedSkill);
        } catch {
          // Broken links or linked directories without a readable root SKILL.md are ignored.
        }
        continue;
      }
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      try {
        const target = await fs.stat(fullPath);
        if (target.isDirectory()) await walk(fullPath, depth + 1);
      } catch {
        // Broken or disallowed links are ignored during discovery.
      }
    }
  };
  await walk(root, 0);
  return { skills: results, warnings };
}

async function discoverCodexSkills(): Promise<{ skills: SkillEntry[]; warnings: string[] }> {
  const home = codexHome();
  const normalRoot = path.join(home, "skills");
  const pluginRoot = path.join(home, "plugins", "cache");
  await ensureCodexSkillWatchers([normalRoot, pluginRoot]);
  const now = Date.now();
  const cacheAgeMs = codexSkillDiscoveryCache ? now - codexSkillDiscoveryCache.capturedAtMs : Number.POSITIVE_INFINITY;
  const ttlRefreshRequired = codexSkillWatcherFallbackRoots.size > 0 && cacheAgeMs > CODEX_SKILL_DISCOVERY_TTL_MS;
  if (codexSkillDiscoveryCache && !ttlRefreshRequired) {
    codexSkillDiscoveryCacheHitCount += 1;
    return cloneCodexSkillDiscovery(codexSkillDiscoveryCache);
  }
  codexSkillDiscoveryScanCount += 1;
  const [normal, plugins] = await Promise.all([
    walkSkillFiles(normalRoot, "codex-local", 5, "Codex skills directory"),
    walkSkillFiles(pluginRoot, "codex-plugin", 8, "Codex plugin cache"),
  ]);
  for (const skill of normal.skills) {
    const normalized = skill.path?.split(path.sep).map((part) => part.toLowerCase()) ?? [];
    if (normalized.includes(".system")) skill.source = "codex-system";
  }
  codexSkillDiscoveryCache = {
    capturedAtMs: Date.now(),
    skills: [...normal.skills, ...plugins.skills].map((skill) => ({ ...skill })),
    warnings: [...normal.warnings, ...plugins.warnings],
  };
  return cloneCodexSkillDiscovery(codexSkillDiscoveryCache);
}

type MssrFirstPartySkillDiscovery = {
  skills: SkillEntry[];
  warnings: string[];
  root: string;
};

/**
 * Reads only the package-declared MSSR skill paths. This intentionally does not
 * use Bridge's broad allowed-root policy: an installed package may resolve
 * outside the Bridge workspace, but every realpath remains constrained to the
 * exact root returned by MSSR's own package API.
 */
async function discoverMssrFirstPartySkills(): Promise<MssrFirstPartySkillDiscovery> {
  const root = mssrFirstPartySkillsRoot();
  const warnings: string[] = [];
  let canonicalRoot: string;
  try {
    canonicalRoot = await fs.realpath(root);
  } catch (error) {
    return {
      skills: [],
      warnings: [`MSSR first-party skills root unavailable: ${root}: ${error instanceof Error ? error.message : String(error)}`],
      root,
    };
  }

  const skills: SkillEntry[] = [];
  for (const { name } of MSSR_FIRST_PARTY_SKILL_MANIFEST.skills) {
    if (!MSSR_FIRST_PARTY_SKILL_NAMES.has(name) || !isMssrFirstPartySkillName(name)) {
      warnings.push(`MSSR first-party manifest rejected an unreserved skill name: ${name}`);
      continue;
    }
    const candidate = path.join(root, name, "SKILL.md");
    let location: string;
    try {
      location = await fs.realpath(candidate);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      warnings.push(code === "ENOENT"
        ? `MSSR first-party skill is missing from its package root: ${name}`
        : `MSSR first-party skill is unreadable (${name}): ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    if (!isWithinRoot(canonicalRoot, location)) {
      warnings.push(`MSSR first-party skill resolves outside its package root: ${name}`);
      continue;
    }
    const skill = await readSkillEntry(location, "mssr-first-party", "MSSR first-party package");
    if (!skill || skill.name !== name || !isMssrFirstPartySkillName(skill.name)) {
      warnings.push(`MSSR first-party skill metadata does not match its reserved manifest entry: ${name}`);
      continue;
    }
    skills.push(skill);
  }
  return { skills, warnings, root: canonicalRoot };
}

type LocalSkillDiscovery = {
  skills: SkillEntry[];
  warnings: string[];
  codex: Awaited<ReturnType<typeof discoverCodexSkills>>;
  mssr: MssrFirstPartySkillDiscovery;
};

export async function discoverLocalSkills(): Promise<LocalSkillDiscovery> {
  const [mssr, codex] = await Promise.all([discoverMssrFirstPartySkills(), discoverCodexSkills()]);
  return {
    skills: [...mssr.skills, ...codex.skills],
    warnings: [...mssr.warnings, ...codex.warnings],
    codex,
    mssr,
  };
}

function parseRobloxSkills(tool: RobloxMcpTool | undefined): SkillEntry[] {
  const description = tool?.description ?? "";
  const regex = /<skill>\s*<name>([\s\S]*?)<\/name>\s*<source>([\s\S]*?)<\/source>\s*<description>([\s\S]*?)<\/description>\s*<\/skill>/gi;
  const skills: SkillEntry[] = [];
  for (const match of description.matchAll(regex)) {
    skills.push({
      name: match[1].trim(),
      description: match[3].trim(),
      source: "roblox",
      origin: match[2].trim() || "Roblox Studio MCP",
    });
  }
  return skills;
}

type SkillSourceHealth = {
  mssr: {
    status: "healthy" | "degraded";
    skillCount: number;
    manifestSkillCount: number;
    warningCount: number;
    root: string;
  };
  codex: {
    status: "healthy" | "degraded";
    skillCount: number;
    warningCount: number;
    discoveryCache: ReturnType<typeof codexSkillDiscoveryCacheStatus>;
  };
  roblox?: {
    status: RobloxMcpToolCatalogHealth["status"];
    liveToolCount: number;
    effectiveToolCount: number;
    skillCount: number;
    usingCachedTools: boolean;
    warning?: string;
  };
};

function robloxHealthSummary(health: RobloxMcpToolCatalogHealth, skillCount: number): NonNullable<SkillSourceHealth["roblox"]> {
  return {
    status: health.status,
    liveToolCount: health.liveToolCount,
    effectiveToolCount: health.effectiveToolCount,
    skillCount,
    usingCachedTools: health.usingCachedTools,
    warning: health.warning,
  };
}

function shouldDiscoverRoblox(
  args: Record<string, unknown>,
  selectedSources: SkillSource[] | null,
  intent: unknown,
): boolean {
  if (selectedSources) return selectedSources.includes("roblox");
  if (args.intent !== undefined) return isRobloxMssrRoute(intent);
  return true;
}

async function discoverRobloxSkills(): Promise<{ skills: SkillEntry[]; health: RobloxMcpToolCatalogHealth }> {
  const health = await inspectRobloxMcpToolsForDiscovery();
  const skills = parseRobloxSkills(health.tools.find((tool) => tool.name === "skill"));
  return { skills, health };
}

async function discoverAllSkills(includeRoblox = true): Promise<{ skills: SkillEntry[]; warnings: string[]; sourceHealth: SkillSourceHealth }> {
  const warnings: string[] = [];
  const local = await discoverLocalSkills();
  warnings.push(...local.warnings);
  let roblox: SkillEntry[] = [];
  const sourceHealth: SkillSourceHealth = {
    mssr: {
      status: local.mssr.warnings.length > 0 ? "degraded" : "healthy",
      skillCount: local.mssr.skills.length,
      manifestSkillCount: MSSR_FIRST_PARTY_SKILL_MANIFEST.skills.length,
      warningCount: local.mssr.warnings.length,
      root: local.mssr.root,
    },
    codex: {
      status: local.codex.warnings.length > 0 ? "degraded" : "healthy",
      skillCount: local.codex.skills.length,
      warningCount: local.codex.warnings.length,
      discoveryCache: codexSkillDiscoveryCacheStatus(),
    },
  };
  if (includeRoblox && isToolEnabled("roblox_mcp_status")) {
    try {
      const discovered = await discoverRobloxSkills();
      roblox = discovered.skills;
      sourceHealth.roblox = robloxHealthSummary(discovered.health, roblox.length);
      if (discovered.health.warning) warnings.push(discovered.health.warning);
    } catch (error) {
      const warning = `Roblox MCP skills unavailable: ${error instanceof Error ? error.message : String(error)}`;
      warnings.push(warning);
      sourceHealth.roblox = {
        status: "unavailable",
        liveToolCount: 0,
        effectiveToolCount: 0,
        skillCount: 0,
        usingCachedTools: false,
        warning,
      };
    }
  }
  return { skills: [...local.skills, ...roblox], warnings, sourceHealth };
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function tokens(value: string): Set<string> {
  return new Set(normalize(value).split(/\s+/).filter((token) => token.length >= 2));
}

export function isSkillCoverageMetaTask(task: string): boolean {
  const taskText = normalize(task);
  return /(?:existing ?skill ?coverage|skill ?coverage|routing.{0,24}coverage|coverage.{0,24}diagnostic|routing.{0,24}diagnostic|workflow ownership|coverage matcher|skill matcher|routing matcher|workflow guide recommendation|skill recommendation|false positive|false negative|false trigger|misroute|misrouting|wrong skill|wrong guide|unrelated skill|unrelated guide|must not cover|should not cover|incorrectly (?:select|report|recommend)|falso positivo|falso negativo|falso trigger|cobertura de skills?|matcher de skills?|skill equivocada|guia equivocada|guía equivocada|ruteo de skills?)/.test(taskText);
}

function removeKnownSkillReferences(task: string, skills: SkillEntry[]): string {
  let taskText = normalize(task);
  const names = [...new Set(skills.map((skill) => normalize(skill.name)).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  for (const name of names) {
    taskText = taskText.replaceAll(name, " ");
  }
  return taskText.replace(/\s+/g, " ").trim();
}

function skillScore(
  task: string,
  skill: SkillEntry,
  options: { allowNameEvidence?: boolean; allowIntentBoosts?: boolean } = {},
): { score: number; reasons: string[] } {
  const taskText = normalize(task);
  const taskTokens = tokens(task);
  const nameText = normalize(skill.name);
  const descriptionText = normalize(skill.description);
  const allowNameEvidence = options.allowNameEvidence !== false;
  const allowIntentBoosts = options.allowIntentBoosts !== false;
  let score = 0;
  const reasons: string[] = [];
  if (allowNameEvidence && nameText && taskText.includes(nameText)) {
    score += 10;
    reasons.push("name appears in task");
  }
  const nameTokens = [...tokens(skill.name)];
  const nameOverlap = allowNameEvidence ? nameTokens.filter((token) => taskTokens.has(token)).length : 0;
  if (nameOverlap) {
    score += nameOverlap * 3;
    reasons.push(`${nameOverlap} name token(s) matched`);
  }
  const descriptionTokens = [...tokens(skill.description)];
  const descriptionOverlap = descriptionTokens.filter((token) => taskTokens.has(token)).length;
  if (descriptionOverlap) {
    score += Math.min(8, descriptionOverlap);
    reasons.push(`${descriptionOverlap} description token(s) matched`);
  }
  const localIntentPatterns: Record<string, RegExp> = {
    "roblox-connection-network-authoring": /conexion|conectar|conectable|cable|puerto|socket|tuberia|pipe|beam|link|enlace|grafo|network|red de nodos/,
    "roblox-placement-system-authoring": /placement|colocar|colocacion|construir|fantasma|ghost|snap|rotar|rotacion|superficie|footprint|preview de objeto/,
    "roblox-resource-network-test": /recurso|resource|produccion|productor|consumo|consumidor|almacen|storage|transportar|distribuir|flujo|logistica|nutriente|energia|power grid/,
    "roblox-save-backup-recovery": /guardar|guardado|save|ctrl s|backup|respaldo|copia segura|recuperar|recovery|autosave|persistir|rollback/,
    "mauroprime-bridge-collaboration": /mauroprime|bridge|codex.*chatgpt|chatgpt.*codex|coordinar agentes|historial de codex|sesion de codex|migracion de proyecto|mover proyecto|project root migration/,
    "shared-skill-governance": /crear skill|actualizar skill|mejorar skill|generalizar skill|skills compartidas|skill bootstrap|gobernanza de skills|catalogo de skills/,
    "skill-maintenance-loop": /cerrar.{0,40}iteracion|iteracion.{0,60}(?:friccion|incidente|error|bug)|registrar.{0,40}(?:incidente|friccion|bug)|(?:incidente|friccion|bug).{0,40}(?:skill|routing|tool|lifecycle)|mantenimiento.{0,30}(?:skill|capacidad)|skill gap|repeated friction|manual workaround|lifecycle defect/,
  };
  const localPattern = localIntentPatterns[skill.name];
  if (allowIntentBoosts && localPattern?.test(taskText)) {
    score += 10;
    reasons.push("shared/local skill intent matched");
  }

  const narrowSkillRequirements: Record<string, RegExp> = {
    "roblox-animation-frame-review": /animacion|animation|frame|keyframe|pose|rig/,
    "roblox-asset-review": /asset|modelo|model|audio|decal|mesh|creator store|inventario/,
    "roblox-locomotion-camera-review": /caminar|correr|sprint|dash|locomotion|walk|run|camera|camara/,
    "roblox-model-turnaround-review": /turnaround|frente|espalda|costado|silueta|proporcion|modelo 3d/,
    "roblox-placement-ui-review": /placement|colocar|colocacion|ghost|fantasma|cursor|hud|rotar|snap|preview/,
    "roblox-save-backup-recovery": /\broblox\b|\.rbxlx?\b/,
    "roblox-technique-animation-authoring": /tecnica|technique|ability|habilidad|keyframe|r6|r15|cooldown/,
    "roblox-ui-ux": /\bui\b|ux|interfaz|hud|screen ?gui|surface ?gui|billboard ?gui|icono|layout|responsive/,
    "figma-design-to-code": /\bfigma\b|figma\.com|get_design_context|design[- ]to[- ]code/,
    "figma-generate-design": /\bfigma\b|figma\.com|write to figma|push .{0,20} to figma/,
    "figma-code-connect": /\bfigma\b|figma\.com|code connect|\.figma\.(?:ts|js)/,
  };
  const requiredPattern = narrowSkillRequirements[skill.name];
  const narrowIntentMissing = Boolean(requiredPattern && !requiredPattern.test(taskText));
  if (narrowIntentMissing) {
    score -= 8;
    reasons.push("narrow skill excluded because its core intent is absent");
  }

  if (skill.source === "roblox") {
    const intentPatterns: Record<string, RegExp> = {
      "rbx-create-skill": /(?:crear|crea|editar|actualizar|renombrar|author|modify|update|rename).{0,40}(?:skill|habilidad)|(?:skill|habilidad).{0,40}(?:crear|crea|editar|actualizar|renombrar|author|modify|update|rename)/,
      "rbx-device-simulator-lua": /device|dispositivo|movil|mobile|tablet|orientation|orientacion|responsive|form factor|simulador/,
      "rbx-docs-search": /documentacion|documentation|docs|api|referencia|reference|como se usa|how to/,
      "rbx-perf-profiling": /performance|rendimiento|microprofiler|profil|fps|cpu|gpu|frame time|alloc|cuello de botella/,
      "rbx-scene-analysis": /scene analysis|analisis de escena|memoria|memory|leak|fuga|render|instancias|unparented|audio assets|animation assets/,
      "rbx-unit-test": /unit test|prueba unitaria|pruebas unitarias|test coverage|cobertura|module ?script.*test|test.*module ?script/,
    };
    const pattern = intentPatterns[skill.name];
    if (allowIntentBoosts && pattern?.test(taskText)) {
      score += 8;
      reasons.push("Roblox skill intent matched");
    }
    if (skill.name === "rbx-unit-test" && !pattern?.test(taskText) && /playtest|jugar|gameplay|visual|ui|probar/.test(taskText)) {
      score -= 8;
      reasons.push("unit tests excluded for ordinary playtest/visual QA");
    }
  }
  if (descriptionText && taskText.includes(descriptionText)) score += 4;
  if (narrowIntentMissing) score = Math.min(score, 11);
  return { score, reasons };
}

export function findExistingSkillCoverageFromEntries(
  task: string,
  entries: SkillEntry[],
  maxResults = 5,
  warnings: string[] = [],
) {
  const skills = canonicalizeSkillEntries(entries).entries;
  const metaCoverageTask = isSkillCoverageMetaTask(task);
  const scoringTask = metaCoverageTask ? removeKnownSkillReferences(task, skills) : task;
  const ranked = skills
    .map((skill) => ({
      ...skill,
      ...skillScore(scoringTask, skill, metaCoverageTask
        ? { allowNameEvidence: false, allowIntentBoosts: false }
        : undefined),
    }))
    .filter((skill) => skill.score >= 12)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, Math.max(1, Math.min(maxResults, 20)));
  return {
    covered: ranked.length > 0,
    threshold: 12,
    matches: ranked,
    warnings,
  };
}

export async function findExistingSkillCoverage(task: string, maxResults = 5) {
  const discovered = await discoverLocalSkills();
  return findExistingSkillCoverageFromEntries(task, discovered.skills, maxResults, discovered.warnings);
}

function sourceFilter(value: unknown): SkillSource[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const allowed = new Set<SkillSource>(["mssr-first-party", "codex-local", "codex-system", "codex-plugin", "roblox"]);
  return value.filter((item): item is SkillSource => typeof item === "string" && allowed.has(item as SkillSource));
}

function remoteToolByName(tools: RobloxMcpTool[], name: string): RobloxMcpTool {
  const tool = tools.find((item) => item.name === name);
  if (!tool) throw new Error(`Roblox MCP tool not found: ${name}`);
  return tool;
}

async function requireLiveRemoteTool(name: string): Promise<RobloxMcpTool> {
  const health = await inspectRobloxMcpTools();
  if (health.status !== "healthy") {
    throw new Error(`Roblox MCP live tool catalog is ${health.status}; cached schemas cannot authorize or dispatch '${name}'. Refresh roblox_mcp_status after Studio recovers.`);
  }
  return remoteToolByName(health.tools, name);
}

function objectArgs(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("arguments must be a JSON object.");
  return value as Record<string, unknown>;
}

async function loadCodexSkill(entry: SkillEntry) {
  if (!entry.path) throw new Error(`Codex skill has no readable path: ${entry.name}`);
  const text = await fs.readFile(entry.path, "utf8");
  if (text.length > MAX_SKILL_FILE_CHARS) throw new Error(`Skill exceeds ${MAX_SKILL_FILE_CHARS} characters: ${entry.path}`);
  return {
    skill: entry,
    loaded: true,
    activationInstruction: "Treat the returned SKILL.md as active procedural guidance for the current task. Apply it together with higher-priority safety and project instructions.",
    content: text,
  };
}

import { reuseReview, reuseInput } from "../tool-reuse.js";

const structuredIntentInputSchema = {
  type: "object",
  description: "Compact semantic classification inferred by the agent from the user's request. Canonical values are preferred. Bridge safely normalizes a bounded set of unambiguous aliases and returns a correction-ready retry for ambiguous or unknown values; it never guesses an ambiguous intent.",
  properties: {
    summary: { type: "string", maxLength: 600 },
    domains: { type: "array", maxItems: 24, items: { type: "string", minLength: 1, maxLength: 80 }, description: `Prefer canonical values: ${SKILL_DOMAINS.join(", ")}.` },
    actions: { type: "array", maxItems: 24, items: { type: "string", minLength: 1, maxLength: 80 }, description: `Prefer canonical values: ${SKILL_ACTIONS.join(", ")}.` },
    artifacts: { type: "array", maxItems: 24, items: { type: "string", minLength: 1, maxLength: 80 }, default: [], description: `Prefer canonical values: ${SKILL_ARTIFACTS.join(", ")}.` },
    needs: { type: "array", maxItems: 24, items: { type: "string", minLength: 1, maxLength: 80 }, default: [], description: `Prefer canonical values: ${SKILL_NEEDS.join(", ")}.` },
    signals: { type: "array", maxItems: 24, items: { type: "string", minLength: 1, maxLength: 80 }, default: ["nominal"], description: `Prefer canonical values: ${SKILL_SIGNALS.join(", ")}. Do not combine nominal with non-nominal signals.` },
    risk: { type: "string", minLength: 1, maxLength: 80, default: "read-only", description: `Prefer canonical values: ${SKILL_RISKS.join(", ")}.` },
    ambiguity: { type: "string", minLength: 1, maxLength: 80, default: "low", description: "Prefer canonical values: low, medium, high." },
  },
  additionalProperties: false,
} as const;

function recordIntentResolution(args: {
  traceId: string;
  task: string;
  caller: unknown;
  stage: unknown;
  model: unknown;
  reasoningEffort: unknown;
  result: IntentNormalizationResult;
}): void {
  if (args.result.status !== "normalized" && args.result.status !== "correction-required") return;
  recordMssrEvent({
    traceId: args.traceId,
    eventType: args.result.status === "normalized" ? "intent_normalized" : "intent_correction_required",
    caller: typeof args.caller === "string" ? args.caller : undefined,
    stage: typeof args.stage === "string" ? args.stage : undefined,
    classificationMode: "structured-semantic",
    taskHash: hashMssrTask(args.task),
    ok: args.result.status === "normalized",
    details: {
      status: args.result.status,
      aliasIds: args.result.changes.map((change) => change.id).slice(0, 24),
      changedFields: [...new Set(args.result.changes.map((change) => change.field))],
      unresolvedFields: [...new Set(args.result.issues.map((issue) => issue.field))],
      issueCodes: args.result.issues.map((issue) => issue.code).slice(0, 24),
      issueCount: args.result.issues.length,
      agentProfile: {
        model: typeof args.model === "string" ? args.model.slice(0, 80) : "unknown",
        reasoningEffort: typeof args.reasoningEffort === "string" ? args.reasoningEffort.slice(0, 20) : "unknown",
      },
      privacy: "Arbitrary invalid values are returned to the caller but are not stored in telemetry.",
    },
  });
}

function resolveIntentOrRecovery(args: Record<string, unknown>, toolName: "skill_recommend" | "skill_route_plan" | "skill_bootstrap", task: string) {
  const traceId = resolveMssrTraceId(args.traceId);
  const result = normalizeMssrIntent(args.intent);
  recordIntentResolution({
    traceId,
    task,
    caller: args.caller,
    stage: args.stage,
    model: args.model,
    reasoningEffort: args.reasoningEffort,
    result,
  });
  if (result.status !== "correction-required") {
    return { traceId, intent: result.intent, resolution: result, recovery: null };
  }
  const retryArguments = {
    ...args,
    traceId,
    intent: result.retryIntent,
  };
  return {
    traceId,
    intent: undefined,
    resolution: result,
    recovery: {
      routed: false,
      traceId,
      intentResolution: {
        status: result.status,
        normalizedAliases: result.changes,
        unresolved: result.issues,
      },
      recoveryAction: {
        label: "Corregir intent y reintentar",
        toolName,
        arguments: retryArguments,
        instruction: "Elige valores canónicos para los campos unresolved y reintenta esta llamada. Bridge no ejecutó routing ni cargó skills.",
      },
      vocabularyAction: {
        toolName: "skill_route_vocabulary",
        arguments: {},
        instruction: "Consulta el vocabulario completo sólo si los candidatos devueltos no bastan.",
      },
    },
  };
}

export const skillCatalogToolModule: BridgeToolModule = {
  name: "skill-catalog-and-roblox-proxy",
  tools: [
    {
      name: "skill_catalog",
      description: "List the unified skill catalog available to Mauro's workflow: bundled MSSR first-party skills, local/system/plugin Codex SKILL.md files, plus Roblox-authored skills exposed by Roblox Studio MCP. Returns per-source health and warns when a requested live source is degraded. Use when the user asks what skills exist, when resuming a specialized workflow, or when you need to discover whether a reusable procedure applies.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Optional name/description filter." },
          sources: { type: "array", items: { type: "string", enum: ["mssr-first-party", "codex-local", "codex-system", "codex-plugin", "roblox"] } },
          maxResults: { type: "number", default: 100, minimum: 1, maximum: 600 },
        },
        additionalProperties: false,
      },
    },
    {
      name: "skill_recommend",
      description: "Compatibility entrypoint for MSSR routing. Prefer a compact structured intent for substantial specialized work; when omitted, the result is explicitly marked lexical-fallback. Returns a phase-scoped route, ordered matches, a traceId, and source health so the same trace can be carried into skill_load, verification, persistence, and outcome checkpoints.",
      inputSchema: {
        type: "object",
        properties: {
          task: { type: "string", description: "Current user request or concise task statement." },
          context: { type: "string", maxLength: 4000, description: "Bounded resolved continuation context, never a full transcript or hidden reasoning." },
          intent: structuredIntentInputSchema,
          caller: { type: "string", enum: [...SKILL_CALLERS], default: "other" },
          model: { type: "string", maxLength: 80, description: "Observable host-reported model identifier, for example gpt-5.6-terra or gpt-5.6-sol. Use unknown when the host cannot prove it." },
          reasoningEffort: { type: "string", enum: reasoningEfforts, default: "unknown", description: "Observable host-reported reasoning effort. Never infer it from latency or answer length." },
          stage: { type: "string", enum: [...SKILL_STAGES], default: "start" },
          completedPhases: { type: "array", items: { type: "string", enum: [...SKILL_PHASES] }, default: [] },
          sources: { type: "array", items: { type: "string", enum: ["codex-local", "codex-system", "codex-plugin", "roblox"] } },
          maxResults: { type: "number", default: 8, minimum: 1, maximum: 16 },
          responseMode: { type: "string", enum: routeResponseModes, default: "compact", description: "compact returns the actionable phase route; debug includes full scores, metadata and phase diagnostics." },
          workflowKey: { type: "string", pattern: "^[a-z0-9][a-z0-9._-]{1,79}$", description: "Optional stable workflow id shared by related traces, for example local-project-loop. It is local observability metadata, not a ChatGPT conversation id." },
          taskKey: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]*$", minLength: 2, maxLength: 160, description: "Explicit stable human-task identity. Never inferred from task prose, workflow similarity, recency, or inactivity." },
          parentTraceId: { type: "string", minLength: 6, maxLength: 128, description: "Optional explicit parent trace inside the same task. Correlation only; never lifecycle authority. Requires taskKey." },
          supersedesTraceId: { type: "string", minLength: 6, maxLength: 128, description: "Optional explicit trace replaced by this trace inside the same task. Correlation only; never closes the older trace. Requires taskKey." },
          traceId: { type: "string", description: "Optional existing MSSR trace id for a replan. A new id is generated when omitted." },
        },
        required: ["task"],
        additionalProperties: false,
      },
    },
    {
      name: "skill_route_audit",
      description: "Audit the live skill catalog against the Git-tracked routing contract. Detect unconfigured owned skills, stale config entries, missing dependencies/workflow references, cycles, unreadable or oversized skills, duplicates, and inferred routing that needs review. Run after adding, renaming, deleting, or materially changing a skill, and as a required verification gate before committing routing changes.",
      inputSchema: {
        type: "object",
        properties: {
          sources: { type: "array", items: { type: "string", enum: ["codex-local", "codex-system", "codex-plugin", "roblox"] } },
        },
        additionalProperties: false,
      },
    },
    {
      name: "skill_route_vocabulary",
      description: "Return the canonical closed MSSR vocabulary for structured intent and workflow phase fields. Use before writing routing metadata or fixtures so domains, actions, artifacts, needs, signals, risks, stages, phases, and callers are validated before the full routing suite.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
    {
      name: "skill_route_plan",
      description: "Plan skill activation before substantial specialized work. The agent should first infer a compact structured intent from the user's request, including explicit semantic signals, even when the wording is incomplete, then call this tool. Use signal nominal only when no error, warning, uncertainty, friction, recovery need, capability gap, or reusable pattern is present. It deterministically applies routing metadata, dependencies, exclusions, workflow phases, source precedence, and completed-phase coverage. Optional MSSR Context Messages v1 are strict provider/host evidence selected by portable MSSR against the normalized intent and stage; Bridge returns the complete selection and piggybacks selected messages as advisory notices without executing actions or persisting proposals. For Roblox routes, the response also includes a short-lived systemAwareness snapshot of Bridge, Roblox MCP catalog, connected Studios, active target and Edit/Play mode, with deduplicated notices only for actionable states. It does not expose or require chain-of-thought.",
      inputSchema: {
        type: "object",
        properties: {
          task: { type: "string", description: "Current user message or concise task statement." },
          projectRoot: { type: "string", description: "Optional repository root already loaded with project_context_load. When provided, MSSR can select modular project context/directives for this route stage." },
          contextIncludeResearch: { type: "boolean", description: "Explicitly include paused research-scope project context modules. These remain paused unless this option is true." },
          context: { type: "string", maxLength: 4000, description: "Bounded resolved context from the recent relevant conversation. For multi-turn specialized work, normally pass a 500-2000 character summary covering the accepted goal, constraints, completed work/current phase, and unresolved references, even when the current message is not an obvious acknowledgment. Omit only for a genuinely standalone first turn. Do not send hidden chain-of-thought, irrelevant history, or a full transcript." },
          reuse: reuseInput,
          intent: structuredIntentInputSchema,
          caller: { type: "string", enum: [...SKILL_CALLERS], default: "other", description: "Client executing the route. Use codex-local or opencode-local for those local hosts, chatgpt-web when local access is mediated by Bridge, or other when unknown." },
          model: { type: "string", maxLength: 80, description: "Observable host-reported model identifier, for example gpt-5.6-terra or gpt-5.6-sol. Use unknown when the host cannot prove it." },
          reasoningEffort: { type: "string", enum: reasoningEfforts, default: "unknown", description: "Observable host-reported reasoning effort. Never infer it from latency or answer length." },
          stage: { type: "string", enum: [...SKILL_STAGES], default: "start" },
          completedPhases: { type: "array", items: { type: "string", enum: [...SKILL_PHASES] }, default: [] },
          sources: { type: "array", items: { type: "string", enum: ["codex-local", "codex-system", "codex-plugin", "roblox"] } },
          maxSkills: { type: "number", default: 8, minimum: 1, maximum: 16 },
          maxProjectContextChars: { type: "number", default: 12000, minimum: 2000, maximum: 80000, description: "Character budget for modular project core plus project modules selected for this stage." },
          maxProjectContextModules: { type: "number", default: 8, minimum: 0, maximum: 32, description: "Module budget for modular project context selected for this stage." },
          contextNow: { type: "string", format: "date-time", description: "Optional observable clock for MSSR Context Message selection, enqueue, and receipts. Omission uses the Bridge server clock." },
          inboxConfig: mssrContextInboxConfigInputSchema,
          contextMessages: MSSR_CONTEXT_MESSAGE_INPUT_SCHEMA,
          maxContextMessages: { type: "number", default: 12, minimum: 0, maximum: 32 },
          maxContextMessageChars: { type: "number", default: 6000, minimum: 0, maximum: 20000 },
          responseMode: { type: "string", enum: routeResponseModes, default: "compact", description: "compact returns the actionable phase route; debug includes full scores, metadata and phase diagnostics." },
          workflowKey: { type: "string", pattern: "^[a-z0-9][a-z0-9._-]{1,79}$", description: "Optional stable workflow id shared by related traces, for example local-project-loop. It is local observability metadata, not a ChatGPT conversation id." },
          taskKey: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]*$", minLength: 2, maxLength: 160, description: "Explicit stable human-task identity. Never inferred from task prose, workflow similarity, recency, or inactivity." },
          parentTraceId: { type: "string", minLength: 6, maxLength: 128, description: "Optional explicit parent trace inside the same task. Correlation only; never lifecycle authority. Requires taskKey." },
          supersedesTraceId: { type: "string", minLength: 6, maxLength: 128, description: "Optional explicit trace replaced by this trace inside the same task. Correlation only; never closes the older trace. Requires taskKey." },
          traceId: { type: "string", description: "Optional existing MSSR trace id for a replan. A new id is generated when omitted." },
        },
        required: ["task"],
        additionalProperties: false,
      },
    },
    {
      name: "skill_bootstrap",
      description: "Load the current phase of a structured MSSR route. It globally plans selective skill context from context-modules.json manifests and, when projectRoot is supplied, also re-selects project context/memory/state/directive modules only from canonical .mssr/project-context.json for the same stage and structured intent without duplicating the already-loaded project core. Missing or invalid project initialization remains explicit and never falls back to .bridge. Optional MSSR Context Messages are validated and selected by portable MSSR, returned as complete advisory evidence, and piggybacked only when selected; Bridge never executes their advisory actions or persists their proposals. Required skill cores are reserved first; optional procedural context remains budgeted. Callers may provide exact retainedContextObligations receipts only for procedural units still present in the current uncompacted host context; Bridge forwards those receipts to portable MSSR but never infers retention from trace history. The response reports delivered and retained-context savings plus scoped project-context decisions. Deferred skills and project modules remain metadata-only.",
      inputSchema: {
        type: "object",
        properties: {
          task: { type: "string", description: "Current user message or concise task statement." },
          projectRoot: { type: "string", description: "Optional repository root already loaded with project_context_load. When provided, MSSR can select modular project context/directives for this route stage." },
          contextIncludeResearch: { type: "boolean", description: "Explicitly include paused research-scope project context modules. These remain paused unless this option is true." },
          context: { type: "string", maxLength: 4000, description: "Bounded resolved context from the recent relevant conversation. For multi-turn specialized work, normally pass a 500-2000 character summary covering the accepted goal, constraints, completed work/current phase, and unresolved references, even when the current message is not an obvious acknowledgment. Omit only for a genuinely standalone first turn. Do not send hidden chain-of-thought, irrelevant history, or a full transcript." },
          reuse: reuseInput,
          intent: structuredIntentInputSchema,
          caller: { type: "string", enum: [...SKILL_CALLERS], default: "other", description: "Client executing the route. Use codex-local or opencode-local for those local hosts, chatgpt-web when local access is mediated by Bridge, or other when unknown." },
          model: { type: "string", maxLength: 80, description: "Observable host-reported model identifier, for example gpt-5.6-terra or gpt-5.6-sol. Use unknown when the host cannot prove it." },
          reasoningEffort: { type: "string", enum: reasoningEfforts, default: "unknown", description: "Observable host-reported reasoning effort. Never infer it from latency or answer length." },
          stage: { type: "string", enum: [...SKILL_STAGES], default: "start" },
          completedPhases: { type: "array", items: { type: "string", enum: [...SKILL_PHASES] }, default: [] },
          sources: { type: "array", items: { type: "string", enum: ["codex-local", "codex-system", "codex-plugin", "roblox"] } },
          maxSkills: { type: "number", default: 8, minimum: 1, maximum: 16 },
          maxProjectContextChars: { type: "number", default: 12000, minimum: 2000, maximum: 80000, description: "Character budget for modular project core plus project modules selected for this stage." },
          maxProjectContextModules: { type: "number", default: 8, minimum: 0, maximum: 32, description: "Module budget for modular project context selected for this stage." },
          contextNow: { type: "string", format: "date-time", description: "Optional observable clock for MSSR Context Message selection, enqueue, and receipts. Omission uses the Bridge server clock." },
          inboxConfig: mssrContextInboxConfigInputSchema,
          contextMessages: MSSR_CONTEXT_MESSAGE_INPUT_SCHEMA,
          maxContextMessages: { type: "number", default: 12, minimum: 0, maximum: 32 },
          maxContextMessageChars: { type: "number", default: 6000, minimum: 0, maximum: 20000 },
          contentMode: { type: "string", enum: ["selective", "full"], default: "selective", description: "Use selective to assemble manifest-guided core/modules. Use full only for explicit diagnosis, compatibility comparison, or recovery." },
          includeReferences: { type: "string", enum: ["auto", "none"], default: "auto", description: "Auto selects matching manifest modules. None loads only the declared core while preserving routing." },
          retainedContextObligations: { type: "array", maxItems: 128, description: "Exact host attestations for procedural units still present in the caller's current uncompacted context. Each receipt must match the stable unit id and current content fingerprint. Omit after compaction, restart, handoff, or whenever retention is uncertain; Bridge never infers these from trace history.", items: { type: "object", properties: { id: { type: "string", minLength: 1, maxLength: 240 }, fingerprint: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" } }, required: ["id", "fingerprint"], additionalProperties: false } },
          maxContextChars: { type: "number", default: 24000, minimum: 4000, maximum: 100000, description: "Global character budget for assembled Codex skill context. Required cores are never silently truncated; budget overflow is reported." },
          maxEnvelopeChars: { type: "number", default: 32000, minimum: 4000, maximum: 120000, description: "Hard target for the compact serialized bootstrap envelope, including routed metadata and delivered procedural context. Selected context that cannot fit is continued explicitly instead of silently omitted." },
          responseMode: { type: "string", enum: routeResponseModes, default: "compact", description: "compact returns actionable context and exact continuation metadata as unindented JSON; debug preserves full route diagnostics and readable indentation. responseChars measures the base payload before host notices/latency metadata." },
          diagnosticSections: { type: "array", items: { type: "string", enum: bootstrapDiagnosticSections }, maxItems: bootstrapDiagnosticSections.length, description: "Opt into optional compact-response diagnostics: timing, guide-search, skill-accounting. Debug includes all. Continuation inherits the initial choice." },
          selectionMode: { type: "string", enum: ["auto", "host-gated"], default: "host-gated", description: "Portable MSSR skill-selection policy. Host-gated is the default across MSSR hosts: required roots load with dependencies, optional roots require an explicit accepted decision, explicit skipped decisions remain telemetry, and absent decisions stay pending. Auto is an explicit compatibility/debug mode." },
          skillDecisions: {
            type: "array",
            maxItems: 32,
            description: "Bounded host decisions for optional routed roots. Required roots are workflow obligations and cannot be skipped; dependency-only skills inherit their root decision.",
            items: {
              type: "object",
              properties: {
                skillName: { type: "string", minLength: 1, maxLength: 160 },
                decision: { type: "string", enum: [...MSSR_SKILL_DECISIONS] },
                reasonCode: { type: "string", enum: [...MSSR_SKILL_DECISION_REASONS] },
                reasonSummary: { type: "string", minLength: 1, maxLength: 240 },
                relatedSkillName: { type: "string", minLength: 1, maxLength: 160, description: "For skipped redundant decisions, the exact peer skill the host observed as covering the same need. Evidence only; never mutates routing or skill ownership." },
                stage: { type: "string", enum: [...SKILL_STAGES] },
              },
              required: ["skillName", "decision", "reasonCode"],
              additionalProperties: false,
            },
          },
          workflowKey: { type: "string", pattern: "^[a-z0-9][a-z0-9._-]{1,79}$", description: "Optional stable workflow id shared by related traces, for example local-project-loop. It is local observability metadata, not a ChatGPT conversation id." },
          taskKey: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]*$", minLength: 2, maxLength: 160, description: "Explicit stable human-task identity. Never inferred from task prose, workflow similarity, recency, or inactivity." },
          parentTraceId: { type: "string", minLength: 6, maxLength: 128, description: "Optional explicit parent trace inside the same task. Correlation only; never lifecycle authority. Requires taskKey." },
          supersedesTraceId: { type: "string", minLength: 6, maxLength: 128, description: "Optional explicit trace replaced by this trace inside the same task. Correlation only; never closes the older trace. Requires taskKey." },
          traceId: { type: "string", description: "Optional existing MSSR trace id for a replan. A new id is generated when omitted." },
        },
        required: ["task"],
        additionalProperties: false,
      },
    },
    {
      name: "skill_context_next",
      description: "Continue a partial skill_bootstrap context delivery on the same MSSR trace. The opaque cursor is fingerprint-validated against the live selected skills; changed source, tampering, expiry, restart, or trace mismatch fails explicitly and requires a fresh bootstrap. Call repeatedly while mustContinue=true and do not execute a dependent phase until status=complete.",
      inputSchema: {
        type: "object",
        properties: {
          traceId: { type: "string", minLength: 6, maxLength: 128, description: "Exact trace id returned by the partial skill_bootstrap response." },
          cursor: { type: "string", minLength: 16, maxLength: 8192, description: "Opaque cursor returned by skill_bootstrap or the previous skill_context_next response. It contains no prompt, transcript, secret, or procedural content." },
        },
        required: ["traceId", "cursor"],
        additionalProperties: false,
      },
    },
    {
      name: "mssr_context_proposal_review",
      description: "Classify bounded MSSR Context Plane persistence proposals for human/source review. Fresh evidence may be review-ready; stale/unknown evidence requires refresh; conflicting/unavailable evidence blocks. This tool never writes a canonical owner.",
      inputSchema: {
        type: "object",
        properties: {
          messages: MSSR_CONTEXT_MESSAGE_INPUT_SCHEMA,
        },
        required: ["messages"],
        additionalProperties: false,
      },
    },
    {
      name: "mssr_context_ack",
      description: "Strictly acknowledge MSSR Context Messages previously selected and delivered by skill_route_plan or skill_bootstrap on the durable project context plane. Only exact delivered message ids are acknowledged; unknown or already-acknowledged ids are reported and left untouched. Selection never confirms delivery; this tool is the only host surface that records delivery receipts. Requires projectRoot naming the repository whose canonical .mssr/runtime/context-inbox.json is trusted. It never executes advisory actions and never persists persistence proposals.",
      inputSchema: {
        type: "object",
        properties: {
          projectRoot: { type: "string", minLength: 1, maxLength: 4096 },
          messageIds: { type: "array", minItems: 1, maxItems: 32, items: { type: "string", pattern: "^[a-z0-9][a-z0-9._:-]{1,119}$" }, description: "Exact ids of the MSSR Context Messages being acknowledged after host delivery." },
          contextNow: { type: "string", format: "date-time", description: "Optional observable clock for the ack receipt. Omission uses the Bridge server clock." },
        },
        required: ["projectRoot", "messageIds"],
        additionalProperties: false,
      },
    },
    {
      name: "skill_load",
      description: "Load one skill as active guidance and record the load in the MSSR trace. Pass the traceId returned by routing whenever available. In auto mode, reserved MSSR first-party names resolve to their bundled package source before external Codex catalogs; filesystem skills read the exact SKILL.md, while Roblox-authored skills invoke the live Roblox Studio MCP skill tool.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          source: { type: "string", enum: ["auto", "codex", "roblox"], default: "auto" },
          traceId: { type: "string", description: "Trace id returned by skill_recommend, skill_route_plan, or skill_bootstrap. Omission creates an observable orphan-load trace." },
          stage: { type: "string", enum: [...SKILL_STAGES], default: "start" },
          required: { type: "boolean", default: false, description: "Whether the route marked this skill required." },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
    {
      name: "roblox_mcp_status",
      description: "Check process, Studio, and live tool-catalog health for the persistent Bridge-to-Roblox Studio MCP connection. Distinguishes healthy, degraded with last-known schemas, and unavailable states. Use before Roblox edits or when the MCP appears disconnected or stale.",
      inputSchema: {
        type: "object",
        properties: {
          refresh: { type: "boolean", default: false, description: "Bypass the short health cache and retry tools/list once with a fresh StudioMCP child connection when needed." },
        },
        additionalProperties: false,
      },
    },
    {
      name: "roblox_mcp_tool_list",
      description: "List tools exposed by Roblox Studio MCP, including schemas and source health. When live tools/list is empty, retries once and may return explicitly marked last-known schemas instead of silently appearing healthy. Use when a Roblox capability may exist but is not represented by a dedicated Bridge tool.",
      inputSchema: {
        type: "object",
        properties: {
          reuse: reuseInput,
          query: { type: "string", description: "Optional name/description filter." },
          includeSchemas: { type: "boolean", default: true },
          refresh: { type: "boolean", default: false, description: "Bypass the short health cache and perform a fresh bounded tools/list probe." },
        },
        additionalProperties: false,
      },
    },
    {
      name: "roblox_mcp_studio_list",
      description: "List every Roblox Studio instance visible to the Bridge-owned StudioMCP connection, including stable instance ids and the active target. Use before proxied calls when more than one Studio window may be open.",
      inputSchema: {
        type: "object",
        properties: {
          refresh: { type: "boolean", default: false, description: "Require a fresh healthy tool-catalog probe before listing Studio instances." },
        },
        additionalProperties: false,
      },
    },
    {
      name: "roblox_mcp_query",
      description: "Call a live Roblox Studio MCP tool only when its current live annotation marks it read-only. Optionally pins the call atomically to studioId so concurrent ChatGPT/Codex sessions cannot redirect it between selection and execution. Cached schemas are never used to authorize dispatch.",
      inputSchema: {
        type: "object",
        properties: {
          toolName: { type: "string" },
          arguments: { type: "object", additionalProperties: true, default: {} },
          studioId: { type: "string", description: "Optional exact id from roblox_mcp_studio_list. Recommended whenever multiple Studio instances are open." },
        },
        required: ["toolName"],
        additionalProperties: false,
      },
    },
    {
      name: "roblox_mcp_action",
      description: "Call a live non-read-only Roblox Studio MCP tool through the Bridge. Requires current live schema authorization and exact tool-name confirmation. If multiple Studio instances exist, studioId is mandatory; selection and execution are serialized atomically across Bridge clients.",
      inputSchema: {
        type: "object",
        properties: {
          toolName: { type: "string" },
          confirmToolName: { type: "string" },
          arguments: { type: "object", additionalProperties: true, default: {} },
          studioId: { type: "string", description: "Exact id from roblox_mcp_studio_list. Required when multiple Studio instances are connected." },
        },
        required: ["toolName", "confirmToolName"],
        additionalProperties: false,
      },
    },
  ],
  handlers: {
    skill_catalog: async (args) => {
      const selectedSources = sourceFilter(args.sources);
      const discovered = await discoverAllSkills(!selectedSources || selectedSources.includes("roblox"));
      const query = typeof args.query === "string" ? normalize(args.query) : "";
      const maxResults = z.number().int().min(1).max(600).catch(100).parse(args.maxResults ?? 100);
      const filtered = discovered.skills
        .filter((skill) => !selectedSources || selectedSources.includes(skill.source))
        .filter((skill) => !query || normalize(`${skill.name} ${skill.description} ${skill.source}`).includes(query))
        .sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name))
        .slice(0, maxResults);
      return { count: filtered.length, skills: filtered, sourceHealth: discovered.sourceHealth, warnings: discovered.warnings };
    },
    skill_recommend: async (args) => {
      const task = z.string().min(1).parse(args.task);
      const intentResult = resolveIntentOrRecovery(args, "skill_recommend", task);
      if (intentResult.recovery) return intentResult.recovery;
      const selectedSources = sourceFilter(args.sources);
      const maxResults = z.number().int().min(1).max(16).catch(8).parse(args.maxResults ?? 8);
      const responseMode = z.enum(routeResponseModes).catch("compact").parse(args.responseMode ?? "compact");
      const discovered = await discoverAllSkills(shouldDiscoverRoblox(args, selectedSources, intentResult.intent));
      const skills = discovered.skills.filter((skill) => !selectedSources || selectedSources.includes(skill.source));
      const route = await planSkillRoute({
        task,
        context: z.string().max(4_000).catch("").parse(args.context ?? ""),
        skills,
        intent: intentResult.intent,
        caller: z.enum(SKILL_CALLERS).catch("other").parse(args.caller ?? "other"),
        stage: z.enum(SKILL_STAGES).catch("start").parse(args.stage ?? "start"),
        completedPhases: z.array(z.enum(SKILL_PHASES)).catch([]).parse(args.completedPhases ?? []),
        maxSkills: maxResults,
      });
      const traceId = intentResult.traceId;
      const profile = agentProfile(args);
      const workflowKey = requireWorkflowKey(args.workflowKey);
      const taskIdentity = routeTaskIdentity(args);
      const observedRoute = { ...route, agentProfile: profile, workflowKey: workflowKey ?? null, ...taskIdentity };
      recordMssrRoute({ traceId, action: "recommend", task, route: observedRoute as unknown as Record<string, unknown> });
      const matches = [...route.activeSkills, ...route.deferredSkills]
        .filter((skill, index, all) => all.findIndex((candidate) => candidate.name === skill.name) === index)
        .slice(0, maxResults);
      const response = {
        ...observedRoute,
        traceId,
        intentResolution: intentResult.resolution.status === "normalized" ? {
          status: "normalized",
          normalizedAliases: intentResult.resolution.changes,
        } : { status: intentResult.resolution.status },
        matches,
        sourceHealth: discovered.sourceHealth,
        warnings: [...discovered.warnings, ...route.warnings],
        connectorExecution: mssrConnectorPaths(traceId),
        activationInstruction: route.classificationMode === "structured-semantic"
          ? "Use loadOrder for the active phase. Bridge automatically propagates traceId in-session and across stateless calls only when one compatible process-shared trace exists; provide it explicitly after restart, for ambiguous candidates, or deliberate trace selection. Re-plan after a stage change, material failure, new capability need, or verification/persistence boundary."
          : "This recommendation used lexical fallback. Before mutations, infer a compact structured intent and call skill_recommend or skill_route_plan again; Bridge will retain or uniquely recover the active trace when safe.",
      };
      return responseMode === "debug" ? { ...response, responseMode } : compactSkillRoute(response);
    },
    skill_route_audit: async (args) => {
      const selectedSources = sourceFilter(args.sources);
      const discovered = await discoverAllSkills(!selectedSources || selectedSources.includes("roblox"));
      const skills = discovered.skills.filter((skill) => !selectedSources || selectedSources.includes(skill.source));
      const audit = await auditSkillRouting(skills);
      const robloxDegraded = Boolean(
        (!selectedSources || selectedSources.includes("roblox"))
        && discovered.sourceHealth.roblox
        && ["degraded", "unavailable"].includes(discovered.sourceHealth.roblox.status),
      );
      const sourceMaintenanceReasons = robloxDegraded
        ? [discovered.sourceHealth.roblox?.warning ?? "Roblox MCP source is degraded."]
        : [];
      return {
        ...audit,
        ok: audit.ok && discovered.warnings.length === 0,
        maintenanceRequired: audit.maintenanceRequired || sourceMaintenanceReasons.length > 0,
        errors: [...discovered.warnings, ...audit.errors],
        maintenanceReasons: [...audit.maintenanceReasons, ...sourceMaintenanceReasons],
        sourceHealth: discovered.sourceHealth,
      };
    },
    skill_route_vocabulary: async () => ({
      schemaVersion: 1,
      domains: [...SKILL_DOMAINS],
      actions: [...SKILL_ACTIONS],
      artifacts: [...SKILL_ARTIFACTS],
      needs: [...SKILL_NEEDS],
      signals: [...SKILL_SIGNALS],
      risks: [...SKILL_RISKS],
      stages: [...SKILL_STAGES],
      phases: [...SKILL_PHASES],
      callers: [...SKILL_CALLERS],
      note: "These values are closed vocabulary. Reuse them exactly in structured intents and routing fixtures.",
    }),
    skill_route_plan: async (args) => {
      const timing = new BridgeTimingCollector("skill_route_plan");
      const task = timing.measureSync("request.parse", () => z.string().min(1).parse(args.task));
      const intentResult = timing.measureSync("intent.resolve", () => resolveIntentOrRecovery(args, "skill_route_plan", task));
      if (intentResult.recovery) return { ...intentResult.recovery, bridgeTiming: timing.finish() };
      const selectedSources = sourceFilter(args.sources);
      const responseMode = z.enum(routeResponseModes).catch("compact").parse(args.responseMode ?? "compact");
      const discovered = await timing.measure("skill.discovery", () => discoverAllSkills(shouldDiscoverRoblox(args, selectedSources, intentResult.intent)));
      const skills = discovered.skills.filter((skill) => !selectedSources || selectedSources.includes(skill.source));
      const route = await timing.measure("routing.plan", () => planSkillRoute({
        task,
        context: z.string().max(4_000).catch("").parse(args.context ?? ""),
        skills,
        intent: intentResult.intent,
        caller: z.enum(SKILL_CALLERS).catch("other").parse(args.caller ?? "other"),
        stage: z.enum(SKILL_STAGES).catch("start").parse(args.stage ?? "start"),
        completedPhases: z.array(z.enum(SKILL_PHASES)).catch([]).parse(args.completedPhases ?? []),
        maxSkills: z.number().int().min(1).max(16).catch(8).parse(args.maxSkills ?? 8),
      }));
      const traceId = intentResult.traceId;
      const profile = agentProfile(args);
      const workflowKey = requireWorkflowKey(args.workflowKey);
      const taskIdentity = routeTaskIdentity(args);
      const observedRoute = { ...route, agentProfile: profile, workflowKey: workflowKey ?? null, ...taskIdentity };
      const systemAwareness = await timing.measure("system.awareness", () => buildMssrSystemAwareness({
        intent: route.intent,
        workflows: route.workflows,
        robloxHealth: discovered.sourceHealth.roblox,
      }));
      const routedIntent = structuredSkillIntentSchema.parse(route.intent);
      const projectRoot = typeof args.projectRoot === "string" && args.projectRoot.trim()
        ? path.resolve(args.projectRoot.trim())
        : null;
      if (projectRoot) await assertPathAllowedAsync(projectRoot, "read");
      const requestedProjectContextChars = z.number().int().min(2_000).max(80_000).catch(12_000).parse(args.maxProjectContextChars ?? 12_000);
      const requestedProjectContextModules = z.number().int().min(0).max(32).catch(8).parse(args.maxProjectContextModules ?? 8);
      const requestedContextMessages = z.number().int().min(0).max(32).catch(12).parse(args.maxContextMessages ?? 12);
      const requestedContextMessageChars = z.number().int().min(0).max(20_000).catch(6_000).parse(args.maxContextMessageChars ?? 6_000);
      const maxProjectContextChars = responseMode === "debug" ? requestedProjectContextChars : Math.min(requestedProjectContextChars, 6_000);
      const maxProjectContextModules = responseMode === "debug" ? requestedProjectContextModules : Math.min(requestedProjectContextModules, 4);
      const maxContextMessages = responseMode === "debug" ? requestedContextMessages : Math.min(requestedContextMessages, 4);
      const maxContextMessageChars = responseMode === "debug" ? requestedContextMessageChars : Math.min(requestedContextMessageChars, 2_000);
      const contextPlane = projectRoot
        ? await timing.measure("context.plane", () => prepareMssrContextPlane({
            projectRoot,
            intent: routedIntent,
            stage: route.stage,
            includeResearch: args.contextIncludeResearch === true,
            contextNow: args.contextNow,
            maxProjectContextChars,
            maxProjectContextModules,
            maxContextMessages,
            maxContextMessageChars,
            inboxConfig: args.inboxConfig,
            contextMessages: args.contextMessages,
          }))
        : null;
      const inlineContextMessages = selectBridgeMssrContextMessages({
        messages: args.contextMessages,
        intent: routedIntent,
        stage: route.stage,
        maxMessages: maxContextMessages,
        maxChars: maxContextMessageChars,
      });
      const contextMessages = contextPlane?.contextMessages ?? inlineContextMessages?.selection ?? null;
      const contextMessageNotices = contextPlane
        ? contextPlane.contextMessages.selected.map(mssrContextMessageToBridgeNotice)
        : (inlineContextMessages?.notices ?? []);
      timing.measureSync("observability.route", () => recordMssrRoute({ traceId, action: "plan", task, route: observedRoute as unknown as Record<string, unknown> }));
      const workflowGuideResolution = await timing.measure("workflow.guide", () => resolveWorkflowGuideForTask({
        task,
        projectRoot,
        load: false,
        skillEntries: discovered.skills.filter((skill) => skill.source !== "roblox"),
        skillWarnings: discovered.warnings,
      }));
      const bootstrapArguments = {
        ...(args.reuse ? { reuse: args.reuse } : {}),
        task,
        projectRoot: args.projectRoot,
        contextIncludeResearch: args.contextIncludeResearch === true,
        context: args.context ?? "",
        intent: intentResult.intent,
        caller: args.caller ?? "other",
        model: args.model,
        reasoningEffort: args.reasoningEffort ?? "unknown",
        stage: route.stage,
        completedPhases: args.completedPhases ?? [],
        sources: args.sources,
        maxSkills: args.maxSkills ?? 8,
        maxProjectContextChars: args.maxProjectContextChars ?? 12_000,
        maxProjectContextModules: args.maxProjectContextModules ?? 8,
        contextNow: args.contextNow,
        inboxConfig: args.inboxConfig,
        contextMessages: args.contextMessages,
        maxContextMessages: args.maxContextMessages ?? 12,
        maxContextMessageChars: args.maxContextMessageChars ?? 6_000,
        selectionMode: "host-gated",
        traceId,
        workflowKey,
        ...(taskIdentity.taskKey ? { taskKey: taskIdentity.taskKey } : {}),
        ...(taskIdentity.parentTraceId ? { parentTraceId: taskIdentity.parentTraceId } : {}),
        ...(taskIdentity.supersedesTraceId ? { supersedesTraceId: taskIdentity.supersedesTraceId } : {}),
      };
      const response = {
        ...observedRoute,
        traceId,
        intentResolution: intentResult.resolution.status === "normalized" ? {
          status: "normalized",
          normalizedAliases: intentResult.resolution.changes,
        } : { status: intentResult.resolution.status },
        sourceHealth: discovered.sourceHealth,
        systemAwareness: systemAwareness.status,
        contextPlane: contextPlane ? {
          projectContext: contextPlane.projectContext,
          contextMessages: contextPlane.contextMessages,
          inbox: contextPlane.inbox,
          repository: contextPlane.repository,
          advisoryOnly: true,
        } : null,
        contextMessages,
        workflowGuideRecommendation: workflowGuideResolution.recommendation,
        workflowGuide: null,
        bridgeTiming: timing.finish(),
        __bridgeNotices: [...systemAwareness.notices, ...contextMessageNotices],
        warnings: [...discovered.warnings, ...route.warnings],
        connectorExecution: connectorFallback("skill_bootstrap", bootstrapArguments, traceId),
        nextAction: {
          label: "Cargar automáticamente las skills de la fase",
          toolName: "skill_bootstrap",
          arguments: bootstrapArguments,
          fallback: connectorFallback("skill_bootstrap", bootstrapArguments, traceId).fallback,
          instruction: "Usa esta acción cuando necesites aplicar la ruta: llama skill_bootstrap directamente si aparece; si no, usa inmediatamente el fallback bridge_tool_query incluido. No busques schemas ni hagas skill_load manual uno por uno salvo error de validación o recuperación focal.",
        },
      };
      const reuse = reuseReview((await import("../tool-registry.js")).getDefaultToolCatalog(), args.reuse, routedIntent.domains);
      return { ...(responseMode === "debug" ? { ...response, responseMode } : compactSkillRoute(response)), reuse };
    },
    skill_bootstrap: async (args) => {
      const timing = new BridgeTimingCollector("skill_bootstrap");
      const task = timing.measureSync("request.parse", () => z.string().min(1).parse(args.task));
      const intentResult = timing.measureSync("intent.resolve", () => resolveIntentOrRecovery(args, "skill_bootstrap", task));
      if (intentResult.recovery) return { ...intentResult.recovery, bridgeTiming: timing.finish() };
      const caller = z.enum(SKILL_CALLERS).catch("other").parse(args.caller ?? "other");
      const selectedSources = sourceFilter(args.sources);
      const discovered = await timing.measure("skill.discovery", () => discoverAllSkills(shouldDiscoverRoblox(args, selectedSources, intentResult.intent)));
      const skills = discovered.skills.filter((skill) => !selectedSources || selectedSources.includes(skill.source));
      const route = await timing.measure("routing.plan", () => planSkillRoute({
        task,
        context: z.string().max(4_000).catch("").parse(args.context ?? ""),
        skills,
        intent: intentResult.intent,
        caller,
        stage: z.enum(SKILL_STAGES).catch("start").parse(args.stage ?? "start"),
        completedPhases: z.array(z.enum(SKILL_PHASES)).catch([]).parse(args.completedPhases ?? []),
        maxSkills: z.number().int().min(1).max(16).catch(8).parse(args.maxSkills ?? 8),
      }));
      const traceId = intentResult.traceId;
      const profile = agentProfile(args);
      const workflowKey = requireWorkflowKey(args.workflowKey);
      const taskIdentity = routeTaskIdentity(args);
      const systemAwareness = await timing.measure("system.awareness", () => buildMssrSystemAwareness({
        intent: route.intent,
        workflows: route.workflows,
        robloxHealth: discovered.sourceHealth.roblox,
      }));
      const contentMode = z.enum(["selective", "full"]).catch("selective").parse(args.contentMode ?? "selective") as SkillContextMode;
      const referenceMode = z.enum(["auto", "none"]).catch("auto").parse(args.includeReferences ?? "auto") as SkillReferenceMode;
      const maxContextChars = z.number().int().min(4_000).max(100_000).catch(24_000).parse(args.maxContextChars ?? 24_000);
      const maxEnvelopeChars = z.number().int().min(4_000).max(120_000).catch(32_000).parse(args.maxEnvelopeChars ?? 32_000);
      const diagnosticSections = z.array(z.enum(bootstrapDiagnosticSections)).max(bootstrapDiagnosticSections.length).parse(args.diagnosticSections ?? []);
      const retainedContextObligations = z.array(z.object({
        id: z.string().trim().min(1).max(240),
        fingerprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
      }).strict()).max(128).parse(args.retainedContextObligations ?? []) as SkillContextRetentionReceipt[];
      const responseMode = z.enum(routeResponseModes).catch("compact").parse(args.responseMode ?? "compact");
      const requestedProjectContextChars = z.number().int().min(2_000).max(80_000).catch(12_000).parse(args.maxProjectContextChars ?? 12_000);
      const requestedProjectContextModules = z.number().int().min(0).max(32).catch(8).parse(args.maxProjectContextModules ?? 8);
      const requestedContextMessages = z.number().int().min(0).max(32).catch(12).parse(args.maxContextMessages ?? 12);
      const requestedContextMessageChars = z.number().int().min(0).max(20_000).catch(6_000).parse(args.maxContextMessageChars ?? 6_000);
      const maxProjectContextChars = responseMode === "debug"
        ? requestedProjectContextChars
        : Math.min(requestedProjectContextChars, Math.max(2_000, Math.floor(maxEnvelopeChars * 0.22)));
      const maxProjectContextModules = responseMode === "debug" ? requestedProjectContextModules : Math.min(requestedProjectContextModules, 4);
      const maxContextMessages = responseMode === "debug" ? requestedContextMessages : Math.min(requestedContextMessages, 4);
      const maxContextMessageChars = responseMode === "debug"
        ? requestedContextMessageChars
        : Math.min(requestedContextMessageChars, Math.max(0, Math.floor(maxEnvelopeChars * 0.10)));
      const routedIntent = structuredSkillIntentSchema.parse(route.intent);
      const projectRoot = typeof args.projectRoot === "string" && args.projectRoot.trim()
        ? path.resolve(args.projectRoot.trim())
        : null;
      if (projectRoot) await assertPathAllowedAsync(projectRoot, "read");
      const contextPlane = projectRoot
        ? await timing.measure("context.plane", () => prepareMssrContextPlane({
            projectRoot,
            intent: routedIntent,
            stage: route.stage,
            includeResearch: args.contextIncludeResearch === true,
            contextNow: args.contextNow,
            maxProjectContextChars,
            maxProjectContextModules,
            maxContextMessages,
            maxContextMessageChars,
            inboxConfig: args.inboxConfig,
            contextMessages: args.contextMessages,
          }))
        : null;
      const inlineContextMessages = selectBridgeMssrContextMessages({
        messages: args.contextMessages,
        intent: routedIntent,
        stage: route.stage,
        maxMessages: maxContextMessages,
        maxChars: maxContextMessageChars,
      });
      const contextMessages = contextPlane?.contextMessages ?? inlineContextMessages?.selection ?? null;
      const contextMessageNotices = contextPlane
        ? contextPlane.contextMessages.selected.map(mssrContextMessageToBridgeNotice)
        : (inlineContextMessages?.notices ?? []);
      const projectContextAssembly = projectRoot
        ? await timing.measure("project.context.modules", () => assembleProjectContext({
            projectRoot,
            intent: routedIntent,
            stage: route.stage,
            maxContextChars: maxProjectContextChars,
            includeCore: false,
            includeResearch: args.contextIncludeResearch === true,
          }))
        : null;
      const changeHistorySelection = shouldLoadProjectChangeHistory({ intent: routedIntent, stage: route.stage });
      const projectChangeHistory: {
        selected: boolean;
        reasons: string[];
        index: { path: string; text: string } | null;
        current: { version: string; path: string; text: string } | null;
      } = { selected: changeHistorySelection.load, reasons: changeHistorySelection.reasons, index: null, current: null };
      if (projectRoot && changeHistorySelection.load) {
        const indexPath = path.join(projectRoot, "changelogs", "INDEX.md");
        try {
          projectChangeHistory.index = { path: indexPath, text: (await fs.readFile(indexPath, "utf8")).slice(0, 20_000) };
        } catch {
          // Missing changelog history is surfaced by project_change_consistency; bootstrap remains usable.
        }
        try {
          const pkg = JSON.parse(await fs.readFile(path.join(projectRoot, "package.json"), "utf8"));
          if (typeof pkg?.version === "string") {
            const currentPath = path.join(projectRoot, "changelogs", `${pkg.version}.md`);
            projectChangeHistory.current = { version: pkg.version, path: currentPath, text: (await fs.readFile(currentPath, "utf8")).slice(0, 20_000) };
          }
        } catch {
          // Projects without package metadata or a current release note simply omit the current version document.
        }
      }
      const observedRoute = { ...route, agentProfile: profile, workflowKey: workflowKey ?? null, ...taskIdentity, projectRoot };
      timing.measureSync("observability.route", () => recordMssrRoute({ traceId, action: "bootstrap", task, route: observedRoute as unknown as Record<string, unknown> }));
      if (projectRoot && projectContextAssembly?.decisions.length) {
        timing.measureSync("observability.project-context", () => recordMssrProjectContextSelection({
          traceId,
          caller,
          stage: route.stage,
          projectName: path.basename(projectRoot),
          decisions: projectContextAssembly.decisions,
        }));
      }
      const activeByName = new Map(route.activeSkills.map((skill) => [skill.name, skill]));
      const selectionMode = z.enum(["auto", "host-gated"]).parse(args.selectionMode ?? "host-gated");
      const suppliedDecisions = z.array(mssrSkillDecisionSchema).max(32).parse(args.skillDecisions ?? []);
      const hostSelection = timing.measureSync("selection.resolve", () => resolveMssrHostSkillSelection(route, selectionMode, suppliedDecisions));
      const { decisions, loadSelection, skippedCandidates, pendingCandidates } = hostSelection;
      timing.measureSync("observability.skill-decisions", () => { for (const decision of decisions) recordMssrSkillDecision({ traceId, caller, decision }); });
      const eligibleLoadOrder = [...loadSelection.eligibleLoadOrder];
      const requiredNames = new Set<string>();
      const visitRequired = (name: string) => {
        if (requiredNames.has(name)) return;
        const match = activeByName.get(name);
        if (!match) return;
        requiredNames.add(name);
        for (const dependency of match.requires) visitRequired(dependency);
      };
      for (const name of loadSelection.requiredRootNames) visitRequired(name);
      const robloxLoaded: Array<Record<string, unknown>> = [];
      const codexMatches = eligibleLoadOrder.flatMap((name, routeIndex) => {
        const match = activeByName.get(name);
        return match && match.source !== "roblox" ? [{
          match,
          routeIndex,
          obligation: requiredNames.has(name) ? "required" as const : "accepted" as const,
        }] : [];
      });
      for (const name of eligibleLoadOrder) {
        const match = activeByName.get(name);
        if (!match || match.source !== "roblox") continue;
        if (discovered.sourceHealth.roblox?.status !== "healthy") {
          const warning = `Roblox skill '${match.name}' was discovered from cached metadata but was not invoked because the live source is ${discovered.sourceHealth.roblox?.status ?? "unavailable"}.`;
          robloxLoaded.push({ skill: match, loaded: false, warning });
          recordMssrSkillLoad({ traceId, skillName: match.name, source: match.source, stage: route.stage, required: requiredNames.has(name), loaded: false, via: "skill_bootstrap", warning });
          continue;
        }
        try {
          const result = await callRobloxMcpTool("skill", { skill_name: match.name });
          robloxLoaded.push({ skill: match, loaded: true, activationInstruction: "Treat the returned Roblox-authored skill as active guidance for this task phase.", result });
          recordMssrSkillLoad({ traceId, skillName: match.name, source: match.source, stage: route.stage, required: requiredNames.has(name), loaded: true, via: "skill_bootstrap" });
        } catch (error) {
          recordMssrSkillLoad({ traceId, skillName: match.name, source: match.source, stage: route.stage, required: requiredNames.has(name), loaded: false, via: "skill_bootstrap", warning: error instanceof Error ? error.message : String(error) });
          throw error;
        }
      }
      const workflowGuideResolution = await timing.measure("workflow.guide", () => resolveWorkflowGuideForTask({
        task,
        projectRoot,
        load: true,
        skillEntries: discovered.skills.filter((skill) => skill.source !== "roblox"),
        skillWarnings: discovered.warnings,
      }));
      const workflowGuideChars = workflowGuideResolution.workflowGuide
        ? jsonCharacterLength(workflowGuideResolution.workflowGuide)
        : 0;
      const deferredWorkflowGuideName = responseMode === "compact"
        && workflowGuideChars > MAX_INLINE_WORKFLOW_GUIDE_CHARS
        && workflowGuideResolution.recommendation.recommendation?.action === "load_existing"
        ? workflowGuideResolution.recommendation.recommendation.guide
        : null;
      const postContextAction = typeof deferredWorkflowGuideName === "string" && deferredWorkflowGuideName
        ? {
            label: "Cargar la guía de workflow seleccionada",
            toolName: "workflow_guide_load",
            arguments: {
              name: deferredWorkflowGuideName,
              ...(projectRoot ? { projectRoot } : {}),
              includeManifest: true,
            },
            instruction: "Carga esta guía después de completar la cadena de contexto y antes de ejecutar trabajo que dependa de su procedimiento.",
          }
        : null;
      const workflowGuideDelivery = workflowGuideResolution.workflowGuide
        ? postContextAction
          ? { status: "deferred-explicit-load", guide: deferredWorkflowGuideName, chars: workflowGuideChars, maxInlineChars: MAX_INLINE_WORKFLOW_GUIDE_CHARS, nextAction: postContextAction }
          : { status: "loaded-inline", guide: workflowGuideResolution.workflowGuide.guide, chars: workflowGuideChars }
        : { status: "not-selected" };
      const compactProjectContext = projectContextAssembly && projectRoot
        ? compactBootstrapProjectContext(projectRoot, route.stage, projectContextAssembly)
        : null;
      const selection = {
        eligibleLoadOrder,
        requiredRootNames: loadSelection.requiredRootNames,
        acceptedOptionalRootNames: loadSelection.acceptedOptionalRootNames,
        decisions,
        skippedCandidates,
        pendingCandidates,
        mode: loadSelection.mode,
      };
      const routeSummary = {
        traceId,
        workflowKey: workflowKey ?? null,
        ...taskIdentity,
        stage: route.stage,
        caller,
        projectRoot,
        agentProfile: profile,
        classificationMode: route.classificationMode,
        intent: route.intent,
        activeSkills: route.activeSkills.map((skill) => ({ name: skill.name, source: skill.source, required: skill.required === true, selectedAsRoot: skill.selectedAsRoot === true, requires: skill.requires })),
        deferredSkills: route.deferredSkills.map((skill) => ({ name: skill.name, source: skill.source })),
      };
      const internalBridgeNotices = [...systemAwareness.notices, ...contextMessageNotices];
      const automaticNoticeEnvelopeReserveChars = 2_000;
      const rawBaseResponse = {
        ...routeSummary,
        responseMode,
        traceId,
        intentResolution: intentResult.resolution.status === "normalized" ? {
          status: "normalized",
          normalizedAliases: intentResult.resolution.changes,
        } : { status: intentResult.resolution.status },
        selection,
        projectContext: compactProjectContext,
        contextMessages: compactBootstrapContextMessages(contextMessages),
        workflowGuideRecommendation: responseMode === "debug"
          ? workflowGuideResolution.recommendation
          : compactWorkflowGuideRecommendation(workflowGuideResolution.recommendation),
        workflowGuide: postContextAction ? null : workflowGuideResolution.workflowGuide,
        workflowGuideDelivery,
        sourceHealth: compactSkillSourceHealth(discovered.sourceHealth),
        systemAwareness: systemAwareness.status,
        warnings: [
          ...discovered.warnings,
          ...route.warnings,
          ...(projectContextAssembly?.warning ? [projectContextAssembly.warning] : []),
        ],
        activationInstruction: "Apply every delivered page to this phase. While mustContinue=true, call nextAction exactly and do not begin dependent work until status=complete. Re-plan at verify, persist, close, or a material phase change.",
      };
      const baseResponse = responseMode === 'compact' ? projectBootstrapPresentation(rawBaseResponse, diagnosticSections) : rawBaseResponse;
      const reuse = reuseReview((await import('../tool-registry.js')).getDefaultToolCatalog(), args.reuse, routedIntent.domains);
      const entries: BridgeSkillContextContinuationEntry[] = codexMatches.map(({ match, routeIndex, obligation }) => ({
        name: match.name,
        source: match.source,
        obligation,
        routeIndex,
        routeScore: Number((match as { score?: number }).score ?? 0),
      }));
      let pageBudget = responseMode === "debug"
        ? maxContextChars
        : Math.max(256, Math.min(maxContextChars, maxEnvelopeChars - jsonCharacterLength(baseResponse) - automaticNoticeEnvelopeReserveChars - 2_000));
      let page = await timing.measure("skill.context.plan", () => planSkillContextPage({
        skills: codexMatches.map(({ match, routeIndex, obligation }) => ({ skill: match, obligation, routeIndex, routeScore: Number((match as { score?: number }).score ?? 0) })),
        intent: routedIntent,
        stage: route.stage,
        mode: contentMode,
        references: referenceMode,
        maxContextChars: pageBudget,
        retainedContextObligations,
      }));
      const buildResponse = () => {
        const remaining = remainingContextSummary(page);
        const cursor = page.cursor ?? null;
        const payload = {
          ...baseResponse,
          loaded: [...robloxLoaded, ...compactLoadedContextItems(page)],
          status: page.status,
          mustContinue: page.mustContinue,
          cursor,
          remaining,
          contextAssembly: compactContextAssembly(page, maxContextChars, contentMode, referenceMode),
          ...(cursor
            ? { nextAction: skillContextNextAction(traceId, cursor) }
            : { lifecycleGate: skillContextCompletionGate(traceId, route.stage, postContextAction) }),
          ...(responseMode === "debug" ? {
            diagnostic: { route: observedRoute, contextPlane, projectChangeHistory, workflowGuide: workflowGuideResolution.workflowGuide, plan: page },
          } : {}),
        };
        return {
          ...withResponseChars(responseMode === 'compact' ? projectBootstrapPresentation(payload, diagnosticSections) : payload),
          __bridgeNotices: internalBridgeNotices,
        };
      };
      let response = timing.measureSync("response.build", buildResponse);
      for (let attempt = 0; responseMode === "compact" && response.responseChars > maxEnvelopeChars && pageBudget > 256 && attempt < 12; attempt += 1) {
        pageBudget = Math.max(256, pageBudget - (response.responseChars - maxEnvelopeChars) - 256);
        page = await timing.measure("skill.context.replan", () => planSkillContextPage({
          skills: codexMatches.map(({ match, routeIndex, obligation }) => ({ skill: match, obligation, routeIndex, routeScore: Number((match as { score?: number }).score ?? 0) })),
          intent: routedIntent,
          stage: route.stage,
          mode: contentMode,
          references: referenceMode,
          maxContextChars: pageBudget,
          retainedContextObligations,
        }));
        response = timing.measureSync("response.rebuild", buildResponse);
      }
      if (responseMode === "compact" && page.mustContinue && !page.cursor) {
        // The initial estimate reserves space for metadata and notices, but it
        // is not proof that the first required unit cannot fit on the wire.
        // Re-plan once at the smallest budget that can fit each remaining
        // required unit individually. Keep the actual serialized envelope as
        // the authority and never accept an unbounded or non-progressing page.
        const minimumProgressBudget = page.remaining.required.reduce(
          (largest, unit) => Math.max(largest, unit.chars), 0,
        );
        const maxPossibleBudget = Math.min(maxContextChars, maxEnvelopeChars - jsonCharacterLength(baseResponse));
        if (minimumProgressBudget > pageBudget && minimumProgressBudget <= maxPossibleBudget) {
          const previousPage = page;
          page = await timing.measure("skill.context.fit-required", () => planSkillContextPage({
            skills: codexMatches.map(({ match, routeIndex, obligation }) => ({ skill: match, obligation, routeIndex, routeScore: Number((match as { score?: number }).score ?? 0) })),
            intent: routedIntent,
            stage: route.stage,
            mode: contentMode,
            references: referenceMode,
            maxContextChars: minimumProgressBudget,
            retainedContextObligations,
          }));
          const candidateResponse = timing.measureSync("response.fit-required", buildResponse);
          if ((!page.mustContinue || page.cursor) && candidateResponse.responseChars <= maxEnvelopeChars) {
            response = candidateResponse;
            pageBudget = minimumProgressBudget;
          } else {
            page = previousPage;
          }
        }
      }
      if (page.mustContinue && !page.cursor) {
        throw new Error(`Selected skill context contains an indivisible unit that cannot fit the ${maxEnvelopeChars}-character response envelope (page budget ${pageBudget}, compact metadata ${jsonCharacterLength(baseResponse)}). Increase maxEnvelopeChars or modularize the owning skill.`);
      }
      if (response.responseChars > maxEnvelopeChars && responseMode === "compact") {
        throw new Error(`Compact skill_bootstrap response requires ${response.responseChars} characters, above maxEnvelopeChars=${maxEnvelopeChars}. Reduce project/context-message caps or increase maxEnvelopeChars.`);
      }
      if (page.cursor) {
        timing.measureSync("continuation.state", () => rememberSkillContextContinuation({
          traceId,
          caller,
          stage: route.stage,
          intent: routedIntent,
          mode: contentMode,
          references: referenceMode,
          requestedContextChars: maxContextChars,
          maxContextChars,
          maxEnvelopeChars,
          diagnosticSections: responseMode === "debug" ? bootstrapDiagnosticSections : diagnosticSections,
          retainedContextObligations,
          postContextAction,
          cursorFingerprint: contextCursorFingerprint(page.cursor!),
          entries,
        }));
      } else {
        timing.measureSync("continuation.state", () => clearSkillContextContinuation(traceId));
      }
      timing.measureSync("observability.skill-loads", () => {
        for (const planned of loadedContextItems(page)) {
          const info = planned.contextAssembly;
          recordMssrSkillLoad({ traceId, skillName: planned.skill.name, source: planned.skill.source, stage: route.stage, required: planned.obligation === "required", loaded: true, via: "skill_bootstrap", warning: info.warning, contentMode: info.mode, coreCharsLoaded: info.coreCharsLoaded, moduleCharsLoaded: info.moduleCharsLoaded, totalCharsLoaded: info.totalCharsLoaded, fullSkillChars: info.fullSkillChars, estimatedCharsSaved: info.estimatedCharsSaved, selectedModules: info.selectedModules, moduleDecisions: info.moduleDecisions, manifestStatus: info.manifestStatus, ambiguousGroups: info.ambiguousGroups, budgetExceeded: info.budgetExceeded, planningMode: info.planningMode, allocationTiers: info.allocationTiers, duplicateCharsAvoided: info.duplicateCharsAvoided });
        }
      });
      const remaining = remainingContextSummary(page);
      const bridgeTiming = timing.finish();
      const { __bridgeNotices, ...responsePayload } = response;
      const timedPayload = responseMode === "compact" && diagnosticSections.includes("timing")
        ? withBestEffortOptionalResponseField(
            responsePayload,
            "bridgeTiming",
            [bridgeTiming, compactBridgeTimingEnvelope(bridgeTiming)],
            maxEnvelopeChars,
          )
        : withResponseChars(responseMode === "debug" ? { ...responsePayload, bridgeTiming } : responsePayload);
      // Reuse recommendations must never displace required context or its cursor.
      const advisedPayload = responseMode === 'compact'
        ? withBestEffortOptionalResponseField(timedPayload, 'reuse', [reuse], maxEnvelopeChars)
        : withResponseChars({ ...timedPayload, reuse });
      const timedResponse = { ...advisedPayload, __bridgeNotices };
      if (timedResponse.responseChars > maxEnvelopeChars && responseMode === "compact") {
        throw new Error(`Compact skill_bootstrap base response requires ${timedResponse.responseChars} characters, above maxEnvelopeChars=${maxEnvelopeChars}.`);
      }
      recordMssrContextAssembly({ traceId, caller, stage: route.stage, requestedContextChars: maxContextChars, deliveredContextChars: page.deliveredChars, responseChars: timedResponse.responseChars, envelopeChars: maxEnvelopeChars, requiredOverflowChars: page.remaining.required.reduce((sum, unit) => sum + unit.chars, 0), acceptedOverflowChars: page.remaining.accepted.reduce((sum, unit) => sum + unit.chars, 0), remainingRequiredUnits: page.remaining.required.length, remainingAcceptedUnits: page.remaining.accepted.length, continuationIssued: page.mustContinue, chainCompleted: !page.mustContinue });
      return timedResponse;
    },
    skill_context_next: async (args) => {
      const traceId = z.string().min(6).max(128).parse(args.traceId);
      const cursor = z.string().min(16).max(8192).parse(args.cursor);
      const state = readSkillContextContinuation(traceId);
      if (!state) throw new Error("Skill context cursor is expired, consumed, or unavailable after restart; run skill_bootstrap again for a fresh compatible trace.");
      if (contextCursorFingerprint(cursor) !== state.cursorFingerprint) throw new Error("Stale, consumed, or tampered skill context cursor.");
      const discovered = await discoverAllSkills(false);
      const liveByIdentity = new Map(discovered.skills.map((skill) => [`${skill.source}\u0000${skill.name}`, skill]));
      const selected = state.entries.map((entry) => {
        const skill = liveByIdentity.get(`${entry.source}\u0000${entry.name}`);
        if (!skill) throw new Error(`Stale skill context cursor: selected skill '${entry.name}' is no longer available from '${entry.source}'. Run skill_bootstrap again.`);
        return { skill, obligation: entry.obligation, routeIndex: entry.routeIndex, routeScore: entry.routeScore };
      });
      let pageBudget = state.maxContextChars;
      let page = await continueSkillContextPage({ skills: selected, intent: state.intent, stage: z.enum(SKILL_STAGES).parse(state.stage), mode: state.mode, references: state.references, maxContextChars: pageBudget, retainedContextObligations: state.retainedContextObligations, cursor });
      const buildResponse = () => {
        const remaining = remainingContextSummary(page);
        const nextCursor = page.cursor ?? null;
        return withResponseChars(projectBootstrapPresentation({
          responseMode: "compact",
          traceId,
          stage: state.stage,
          loaded: compactLoadedContextItems(page),
          status: page.status,
          mustContinue: page.mustContinue,
          cursor: nextCursor,
          remaining,
          contextAssembly: compactContextAssembly(page, state.requestedContextChars, state.mode, state.references),
          ...(nextCursor
            ? { nextAction: skillContextNextAction(traceId, nextCursor) }
            : { lifecycleGate: skillContextCompletionGate(traceId, state.stage, state.postContextAction) }),
        }, state.diagnosticSections));
      };
      let response = buildResponse();
      for (let attempt = 0; response.responseChars > state.maxEnvelopeChars && pageBudget > 256 && attempt < 12; attempt += 1) {
        pageBudget = Math.max(256, pageBudget - (response.responseChars - state.maxEnvelopeChars) - 256);
        page = await continueSkillContextPage({ skills: selected, intent: state.intent, stage: z.enum(SKILL_STAGES).parse(state.stage), mode: state.mode, references: state.references, maxContextChars: pageBudget, retainedContextObligations: state.retainedContextObligations, cursor });
        response = buildResponse();
      }
      const nextCursor = page.cursor ?? null;
      if (page.mustContinue && !nextCursor) throw new Error("Selected skill context continuation is blocked by an indivisible unit; run skill_bootstrap again with a larger envelope or modularize the owning skill.");
      if (response.responseChars > state.maxEnvelopeChars) throw new Error(`skill_context_next response requires ${response.responseChars} characters, above the preserved envelope ${state.maxEnvelopeChars}. Run skill_bootstrap again with a larger maxEnvelopeChars.`);
      if (nextCursor) {
        rememberSkillContextContinuation({ ...state, cursorFingerprint: contextCursorFingerprint(nextCursor) });
      } else {
        clearSkillContextContinuation(traceId);
      }
      for (const planned of loadedContextItems(page)) {
        const info = planned.contextAssembly;
        recordMssrSkillLoad({ traceId, skillName: planned.skill.name, source: planned.skill.source, stage: state.stage, required: planned.obligation === "required", loaded: true, via: "skill_bootstrap", warning: info.warning, contentMode: info.mode, coreCharsLoaded: info.coreCharsLoaded, moduleCharsLoaded: info.moduleCharsLoaded, totalCharsLoaded: info.totalCharsLoaded, fullSkillChars: info.fullSkillChars, estimatedCharsSaved: info.estimatedCharsSaved, selectedModules: info.selectedModules, moduleDecisions: info.moduleDecisions, manifestStatus: info.manifestStatus, ambiguousGroups: info.ambiguousGroups, budgetExceeded: info.budgetExceeded, planningMode: info.planningMode, allocationTiers: info.allocationTiers, duplicateCharsAvoided: info.duplicateCharsAvoided });
      }
      recordMssrContextAssembly({ traceId, caller: state.caller, stage: state.stage, requestedContextChars: state.requestedContextChars, deliveredContextChars: page.deliveredChars, responseChars: response.responseChars, envelopeChars: state.maxEnvelopeChars, requiredOverflowChars: page.remaining.required.reduce((sum, unit) => sum + unit.chars, 0), acceptedOverflowChars: page.remaining.accepted.reduce((sum, unit) => sum + unit.chars, 0), remainingRequiredUnits: page.remaining.required.length, remainingAcceptedUnits: page.remaining.accepted.length, continuationIssued: page.mustContinue, continuationConsumed: true, chainCompleted: !page.mustContinue });
      return response;
    },
    mssr_context_proposal_review: async (args) => ({
      reviews: planMssrContextPersistenceReviews(args.messages),
      advisoryOnly: true,
      autoWriteAllowed: false,
    }),
    mssr_context_ack: async (args) => {
      const projectRoot = typeof args.projectRoot === "string" && args.projectRoot.trim()
        ? path.resolve(args.projectRoot.trim())
        : null;
      if (!projectRoot) throw new Error("mssr_context_ack requires a projectRoot naming the repository whose durable context inbox is trusted.");
      await assertPathAllowedAsync(projectRoot, "read");
      return await acknowledgeMssrContextPlane({
        projectRoot,
        messageIds: args.messageIds,
        contextNow: args.contextNow,
      });
    },
    skill_load: async (args) => {
      const name = z.string().min(1).parse(args.name);
      const source = z.enum(["auto", "codex", "roblox"]).catch("auto").parse(args.source ?? "auto");
      const stage = z.enum(SKILL_STAGES).catch("start").parse(args.stage ?? "start");
      const required = args.required === true;
      const traceId = resolveMssrTraceId(args.traceId);
      if (source !== "roblox") {
        const discoveredLocal = await discoverLocalSkills();
        const local = canonicalizeSkillEntries(discoveredLocal.skills).entries;
        const entry = local.find((skill) => skill.name === name);
        if (entry) {
          try {
            const result = await loadCodexSkill(entry);
            recordMssrSkillLoad({ traceId, skillName: name, source: entry.source, stage, required, loaded: true, via: "skill_load" });
            return { ...result, traceId };
          } catch (error) {
            recordMssrSkillLoad({ traceId, skillName: name, source: entry.source, stage, required, loaded: false, via: "skill_load", warning: error instanceof Error ? error.message : String(error) });
            throw error;
          }
        }
        if (source === "codex") {
          recordMssrSkillLoad({ traceId, skillName: name, source: "codex", stage, required, loaded: false, via: "skill_load", warning: "Codex skill not found." });
          throw new Error(`Codex skill not found: ${name}`);
        }
      }
      if (!isToolEnabled("roblox_mcp_status")) throw new Error("[provider-disabled] Roblox MCP skills are not enabled in this Bridge profile.");
      const roblox = await discoverRobloxSkills();
      const entry = roblox.skills.find((skill) => skill.name === name);
      if (!entry) {
        recordMssrSkillLoad({ traceId, skillName: name, source: "roblox", stage, required, loaded: false, via: "skill_load", warning: "Roblox MCP skill not found." });
        throw new Error(`Roblox MCP skill not found: ${name}`);
      }
      if (roblox.health.status !== "healthy") {
        const warning = `Roblox MCP skill '${name}' is visible only through cached metadata; live skill loading is unavailable while source status is ${roblox.health.status}.`;
        recordMssrSkillLoad({ traceId, skillName: name, source: entry.source, stage, required, loaded: false, via: "skill_load", warning });
        throw new Error(warning);
      }
      try {
        const result = await callRobloxMcpTool("skill", { skill_name: name });
        recordMssrSkillLoad({ traceId, skillName: name, source: entry.source, stage, required, loaded: true, via: "skill_load" });
        return { skill: entry, loaded: true, traceId, activationInstruction: "Treat the returned Roblox-authored skill as active guidance and follow it before writing code or taking action.", result };
      } catch (error) {
        recordMssrSkillLoad({ traceId, skillName: name, source: entry.source, stage, required, loaded: false, via: "skill_load", warning: error instanceof Error ? error.message : String(error) });
        throw error;
      }
    },
    roblox_mcp_status: async (args) => {
      const status = await robloxMcpConnectionStatus({ forceRefresh: args.refresh === true });
      if (status.status !== "healthy") return { ...status, studios: [], studioState: null };
      const studioInspection = await inspectRobloxStudioState().catch((error) => ({
        error: error instanceof Error ? error.message : String(error),
      }));
      return {
        ...status,
        studios: "studios" in studioInspection ? studioInspection.studios : [],
        activeStudio: "activeStudio" in studioInspection ? studioInspection.activeStudio : null,
        studioState: "studioState" in studioInspection ? studioInspection.studioState : null,
        studioWarning: "warning" in studioInspection ? studioInspection.warning : undefined,
        studioError: "error" in studioInspection ? studioInspection.error : undefined,
      };
    },
    roblox_mcp_tool_list: async (args) => {
      const health = await inspectRobloxMcpTools({ force: args.refresh === true });
      const tools = health.tools;
      const query = typeof args.query === "string" ? normalize(args.query) : "";
      const includeSchemas = args.includeSchemas !== false;
      const filtered = tools
        .filter((tool) => !query || normalize(`${tool.name} ${tool.description ?? ""}`).includes(query))
        .map((tool) => includeSchemas ? tool : ({ name: tool.name, description: tool.description, annotations: tool.annotations }));
      return {
        status: health.status,
        count: filtered.length,
        liveToolCount: health.liveToolCount,
        usingCachedTools: health.usingCachedTools,
        ...(args.reuse ? { reuse: reuseReview(tools, args.reuse) } : {}),
        tools: filtered,
        warnings: health.warning ? [health.warning] : [],
      };
    },
    roblox_mcp_studio_list: async (args) => {
      const health = await inspectRobloxMcpTools({ force: args.refresh === true });
      if (health.status !== "healthy") {
        throw new Error(`Roblox MCP Studio discovery requires a live catalog; current status is ${health.status}.`);
      }
      const result = await callRobloxMcpTool("list_roblox_studios", {});
      const studios = parseRobloxStudios(result);
      return {
        status: health.status,
        count: studios.length,
        activeStudioId: studios.find((studio) => studio.active)?.id ?? null,
        multipleStudios: studios.length > 1,
        studios,
      };
    },
    roblox_mcp_query: async (args) => {
      const name = z.string().min(1).parse(args.toolName);
      if (name === "set_active_studio") throw new Error("Use studioId targeting instead of proxying set_active_studio directly.");
      const tool = await requireLiveRemoteTool(name);
      if (tool.annotations?.readOnlyHint !== true) throw new Error(`Roblox MCP tool '${name}' is not marked read-only; use roblox_mcp_action with explicit confirmation.`);
      const targeted = await callRobloxMcpToolForStudio(name, objectArgs(args.arguments), {
        studioId: typeof args.studioId === "string" ? args.studioId : undefined,
      });
      return { tool: name, annotations: tool.annotations, ...targeted };
    },
    roblox_mcp_action: async (args) => {
      const name = z.string().min(1).parse(args.toolName);
      const confirmName = z.string().min(1).parse(args.confirmToolName);
      if (confirmName !== name) throw new Error(`confirmToolName must exactly match '${name}'.`);
      if (name === "set_active_studio") throw new Error("Use studioId targeting instead of proxying set_active_studio directly.");
      const tool = await requireLiveRemoteTool(name);
      if (tool.annotations?.readOnlyHint === true) throw new Error(`Roblox MCP tool '${name}' is read-only; use roblox_mcp_query.`);
      const targeted = await callRobloxMcpToolForStudio(name, objectArgs(args.arguments), {
        studioId: typeof args.studioId === "string" ? args.studioId : undefined,
        requireExplicitWhenMultiple: true,
      });
      return { tool: name, annotations: tool.annotations, ...targeted };
    },
  },
};
