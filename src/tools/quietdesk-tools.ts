import { z } from "zod";
import path from "node:path";
import { createHash } from "node:crypto";
import os from "node:os";
import fs from "node:fs/promises";
import { attachLocalImages } from "./image-tools.js";
import { runProcess } from "./shared/process.js";
import { createQuietDeskSupervisor, launchCanonicalQuietDeskWorker, type QuietDeskSupervisor } from "./quietdesk-supervisor.js";
import type { BridgeToolModule } from "./types.js";

const DEFAULT_QUIETDESK_BASE_URL = "http://127.0.0.1:17819";
const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_ERROR_CHARS = 2_000;

const boundedId = z.string().min(1).max(1_024);
const optionalId = z.string().min(1).max(1_024).optional();
const probability = z.number().min(0).max(1);

const sessionPolicySchema = z.object({
  disturbance: z.enum(["silent", "polite", "interactive", "exclusive"]),
  autonomy: z.enum(["observe_only", "bounded", "autonomous"]),
  allowConsequential: z.boolean().optional(),
  pauseOnUserActivity: z.boolean().optional(),
  maxForegroundMs: z.number().int().min(0).max(60_000).optional(),
}).strict();

const semanticSelectionSchema = z.object({
  operationId: boundedId,
  targetId: boundedId,
  targetFreshnessToken: boundedId,
}).strict();

const decisionTelemetrySchema = z.object({
  provider: z.enum(["deterministic", "structured_jev", "visual_region", "large_model"]).optional(),
  decisionId: boundedId.optional(),
  confidence: probability.optional(),
  margin: probability.optional(),
  evidenceRefs: z.array(z.string().min(1).max(4_096)).max(32).optional(),
  screenshotRefs: z.array(z.string().min(1).max(4_096)).max(32).optional(),
}).strict();

const semanticPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }).strict(),
  z.object({ kind: z.literal("text"), value: z.string().max(32_768) }).strict(),
]);

const semanticExecuteSchema = z.object({
  windowRef: boundedId,
  selection: semanticSelectionSchema,
  policy: sessionPolicySchema,
  sessionId: optionalId,
  decision: decisionTelemetrySchema.optional(),
  payload: semanticPayloadSchema.optional(),
}).strict();

export type QuietDeskToolModuleOptions = {
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  cooperativeRunner?: typeof runProcess;
  attachImages?: typeof attachLocalImages;
  /** Internal test/host dependency; never accepted as MCP input. */
  supervisor?: QuietDeskSupervisor;
};

function normalizeLoopbackBaseUrl(value: string): string {
  const parsed = new URL(value);
  const hostname = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]", "::1"].includes(hostname)) {
    throw new Error("QuietDesk Bridge adapter accepts only loopback HTTP origins.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") {
    throw new Error("QuietDesk base URL must be a bare loopback origin without credentials, path, query, or fragment.");
  }
  return parsed.origin;
}

async function quietDeskRequest(
  fetchImpl: typeof globalThis.fetch,
  baseUrl: string,
  timeoutMs: number,
  route: string,
  init: RequestInit,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${baseUrl}${route}`, { ...init, redirect: "error", signal: controller.signal });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).trim().slice(0, MAX_ERROR_CHARS);
      throw new Error(`QuietDesk HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`QuietDesk request timed out after ${timeoutMs}ms`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function queryRoute(pathname: string, params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  return query.size > 0 ? `${pathname}?${query.toString()}` : pathname;
}

const windowRefProperty = { type: "string", minLength: 1, maxLength: 1024 } as const;
const sessionIdProperty = { type: "string", minLength: 1, maxLength: 1024 } as const;

let canonicalSupervisor: QuietDeskSupervisor | undefined;

export function createQuietDeskToolModule(options: QuietDeskToolModuleOptions = {}): BridgeToolModule {
  const baseUrl = normalizeLoopbackBaseUrl(options.baseUrl ?? DEFAULT_QUIETDESK_BASE_URL);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (!fetchImpl) throw new Error("QuietDesk Bridge adapter requires fetch support.");
  const timeoutMs = z.number().int().min(250).max(60_000).parse(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  const cooperativeRunner = options.cooperativeRunner ?? runProcess;
  const qaRoot = "D:\\Dev\\QuietDesk";
  const profiles = {
    ContentNotes: { root: "D:\\Dev\\ContentNotes", exe: "content-notes-quietdesk-qa.exe" },
    HorizonStudio: { root: "D:\\Dev\\HorizonStudio", exe: "horizon-quietdesk-qa.exe" },
  } as const;
  // Only the default Windows provider can autostart. Explicit test/custom origins
  // keep their original behavior unless an internal supervisor is injected.
  const supervisor = options.supervisor ?? (
    !options.fetch && !options.baseUrl && process.platform === "win32"
      ? canonicalSupervisor ??= createQuietDeskSupervisor({
          probe: () => quietDeskRequest(fetchImpl, baseUrl, 1_500, "/health", { method: "GET" }),
          launch: () => launchCanonicalQuietDeskWorker(),
        })
      : undefined
  );
  const rawGet = (route: string) => quietDeskRequest(fetchImpl, baseUrl, timeoutMs, route, { method: "GET" });
  const rawPost = (route: string, body: unknown) => quietDeskRequest(fetchImpl, baseUrl, timeoutMs, route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const get = (route: string) => supervisor
    ? supervisor.run(health => route === "/health" ? health : rawGet(route))
    : rawGet(route);
  const post = (route: string, body: unknown) => supervisor
    ? supervisor.run(() => rawPost(route, body), route === "/v1/desktop/capture")
    : rawPost(route, body);

  return {
    name: "quietdesk",
    tools: [
      {
        name: "quietdesk_status",
        description: "Check the local QuietDesk daemon, platform, user-presence state, and current foreground window. This is the preferred preflight before other QuietDesk tools.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
      },
      {
        name: "quietdesk_desktop_snapshot",
        description: "Read QuietDesk's passive semantic desktop snapshot without taking focus. Optionally scope observation to one previously issued windowRef.",
        inputSchema: {
          type: "object",
          properties: { windowRef: windowRefProperty },
          additionalProperties: false,
        },
      },
      {
        name: "quietdesk_desktop_coverage",
        description: "Report whether QuietDesk semantic/UIA coverage for a window is usable, partial, or unavailable, including whether visual escalation is recommended.",
        inputSchema: {
          type: "object",
          properties: { windowRef: windowRefProperty, sessionId: sessionIdProperty },
          additionalProperties: false,
        },
      },
      {
        name: "quietdesk_desktop_candidates",
        description: "Read the bounded semantic operation and target IDs currently issued by QuietDesk. Use these IDs rather than inventing controls or coordinates.",
        inputSchema: {
          type: "object",
          properties: { windowRef: windowRefProperty },
          additionalProperties: false,
        },
      },
      {
        name: "quietdesk_desktop_semantic_context",
        description: "Read one fresh QuietDesk semantic observation bundle containing both snapshot and candidate tables for an exact windowRef.",
        inputSchema: {
          type: "object",
          properties: { windowRef: windowRefProperty },
          required: ["windowRef"],
          additionalProperties: false,
        },
      },
      {
        name: "quietdesk_capture_view",
        description: "Capture one issued window, verify and attach the exact PNG bytes to the MCP response, then release the provider-owned temporary file before returning. Prefer this for visual review; no persistent local screenshot is returned.",
        inputSchema: { type: "object", properties: { windowRef: windowRefProperty, ttlMs: { type: "integer", minimum: 250, maximum: 30000 } }, required: ["windowRef"], additionalProperties: false },
      },
      {
        name: "quietdesk_desktop_capture",
        description: "Ask QuietDesk for a bounded background capture of one issued windowRef without stealing focus. Returns the exact local artifact path and SHA-256; pass those to image_file_attach to inspect the original PNG in ChatGPT without manual base64 conversion.",
        inputSchema: {
          type: "object",
          properties: {
            windowRef: windowRefProperty,
            ttlMs: { type: "integer", minimum: 250, maximum: 30000 },
          },
          required: ["windowRef"],
          additionalProperties: false,
        },
      },
      {
        name: "quietdesk_headless_qa",
        description: "Run one or two distinct registered QuietDesk headless QA scenarios on fixed debug fixtures. No desktop window, OS input, arbitrary path, executable or timeout. Returns digest-verified metadata and confirmed cleanup; not arbitrary control of existing documents.",
        inputSchema: {
          type: "object",
          properties: {
            consumer: {type:"string",enum:["HorizonStudio","ContentNotes"]},
            fixture: {type:"string",enum:["fixture","pilot","overflow","synthetic"]},
            resolution: {type:"string",enum:["1100x650","800x500","850x540"]},
            scenarios: {type:"array",minItems:1,maxItems:2,uniqueItems:true,items:{type:"string",enum:["baseline","scroll","drag-preview","playback","cooperative","map","drag","refs","prompter","script"]}},
            build: {type:"string",enum:["debug"],default:"debug"},
          },
          required:["consumer","fixture","resolution","scenarios"],additionalProperties:false,
        },
      },
      {
        name: "quietdesk_cooperative_qa",
        description: "Run one bounded cooperative live QA session on an explicitly selected synthetic fixture. QuietDesk owns navigation, verification, and cleanup. Opens only the disposable nonactivating QA window; does not attach to a user's existing document. Returns a verified receipt, not arbitrary process control.",
        inputSchema: {
          type: "object",
          properties: { consumer: { type: "string", enum: ["ContentNotes", "HorizonStudio"] } },
          required: ["consumer"], additionalProperties: false,
        },
      },
      {
        name: "quietdesk_release_capture",
        description: "Release a temporary QuietDesk capture after its bytes have been consumed. Requires the exact issued captureId and freshnessToken; the provider owns deletion and verifies the file lifecycle. Does not accept paths.",
        inputSchema: {
          type: "object",
          properties: { captureId: windowRefProperty, freshnessToken: windowRefProperty },
          required: ["captureId", "freshnessToken"],
          additionalProperties: false,
        },
      },
      {
        name: "quietdesk_runtime_telemetry",
        description: "Read bounded QuietDesk QA telemetry for disturbance, semantic coverage, and recent execution evidence. Prepared text payload values and secrets remain outside this report by QuietDesk design.",
        inputSchema: {
          type: "object",
          properties: { sessionId: sessionIdProperty },
          additionalProperties: false,
        },
      },
      {
        name: "quietdesk_execute_semantic",
        description: "Execute exactly one bounded QuietDesk semantic operation against a previously issued target ID and freshness token. QuietDesk remains the policy/execution authority: stale selections, disallowed disturbance/autonomy, and unsupported operations fail closed.",
        inputSchema: {
          type: "object",
          properties: {
            windowRef: windowRefProperty,
            selection: {
              type: "object",
              properties: {
                operationId: { type: "string", minLength: 1, maxLength: 1024 },
                targetId: { type: "string", minLength: 1, maxLength: 1024 },
                targetFreshnessToken: { type: "string", minLength: 1, maxLength: 1024 },
              },
              required: ["operationId", "targetId", "targetFreshnessToken"],
              additionalProperties: false,
            },
            policy: {
              type: "object",
              properties: {
                disturbance: { type: "string", enum: ["silent", "polite", "interactive", "exclusive"] },
                autonomy: { type: "string", enum: ["observe_only", "bounded", "autonomous"] },
                allowConsequential: { type: "boolean" },
                pauseOnUserActivity: { type: "boolean" },
                maxForegroundMs: { type: "integer", minimum: 0, maximum: 60000 },
              },
              required: ["disturbance", "autonomy"],
              additionalProperties: false,
            },
            sessionId: sessionIdProperty,
            decision: {
              type: "object",
              properties: {
                provider: { type: "string", enum: ["deterministic", "structured_jev", "visual_region", "large_model"] },
                decisionId: { type: "string", minLength: 1, maxLength: 1024 },
                confidence: { type: "number", minimum: 0, maximum: 1 },
                margin: { type: "number", minimum: 0, maximum: 1 },
                evidenceRefs: { type: "array", maxItems: 32, items: { type: "string", minLength: 1, maxLength: 4096 } },
                screenshotRefs: { type: "array", maxItems: 32, items: { type: "string", minLength: 1, maxLength: 4096 } },
              },
              additionalProperties: false,
            },
            payload: {
              oneOf: [
                { type: "object", properties: { kind: { const: "none" } }, required: ["kind"], additionalProperties: false },
                { type: "object", properties: { kind: { const: "text" }, value: { type: "string", maxLength: 32768 } }, required: ["kind", "value"], additionalProperties: false },
              ],
            },
          },
          required: ["windowRef", "selection", "policy"],
          additionalProperties: false,
        },
      },
    ],
    handlers: {
      quietdesk_status: async (args) => {
        z.object({}).strict().parse(args);
        return await get("/health");
      },
      quietdesk_desktop_snapshot: async (args) => {
        const parsed = z.object({ windowRef: optionalId }).strict().parse(args);
        return await get(queryRoute("/v1/desktop/snapshot", { windowRef: parsed.windowRef }));
      },
      quietdesk_desktop_coverage: async (args) => {
        const parsed = z.object({ windowRef: optionalId, sessionId: optionalId }).strict().parse(args);
        return await get(queryRoute("/v1/desktop/coverage", parsed));
      },
      quietdesk_desktop_candidates: async (args) => {
        const parsed = z.object({ windowRef: optionalId }).strict().parse(args);
        return await get(queryRoute("/v1/desktop/candidates", { windowRef: parsed.windowRef }));
      },
      quietdesk_desktop_semantic_context: async (args) => {
        const parsed = z.object({ windowRef: boundedId }).strict().parse(args);
        return await get(queryRoute("/v1/desktop/semantic-context", { windowRef: parsed.windowRef }));
      },
      quietdesk_capture_view: async (args) => {
        const parsed = z.object({windowRef:boundedId, ttlMs:z.number().int().min(250).max(30_000).optional()}).strict().parse(args);
        const captureAndRelease = async () => {
        const raw = await rawPost("/v1/desktop/capture", parsed);
        const identity = z.object({captureId:boundedId, freshnessToken:boundedId}).passthrough().parse(raw);
        let attached: Awaited<ReturnType<typeof attachLocalImages>> | undefined;
        let captureError: unknown;
        let metadata: {windowRef:string;contentSha256:string;widthPx:number;heightPx:number;backend:string} | undefined;
        try {
          const cap = z.object({windowRef:boundedId,artifactRef:z.string().min(1).max(4096),contentSha256:z.string().regex(/^[a-fA-F0-9]{64}$/),widthPx:z.number().int().positive().max(4096),heightPx:z.number().int().positive().max(4096),backend:boundedId}).passthrough().parse(raw);
          if (cap.windowRef !== parsed.windowRef) throw new Error("Capture window identity mismatch.");
          const base = await fs.realpath(path.join(os.tmpdir(),"QuietDesk","captures"));
          const file = await fs.realpath(cap.artifactRef);
          const relative = path.relative(base,file);
          if (!/^qd-session-\d+-\d+[\\/]capture-\d+-[a-f0-9]+\.png$/i.test(relative)) throw new Error("Capture path outside owned temporary session.");
          attached = await (options.attachImages ?? attachLocalImages)({items:[{path:file,label:"QuietDesk temporary capture",expectedSha256:cap.contentSha256}]});
          if (attached.itemCount !== 1 || attached.attached[0]?.width !== cap.widthPx || attached.attached[0]?.height !== cap.heightPx || attached.attached[0]?.sha256 !== cap.contentSha256.toLowerCase()) throw new Error("Capture attachment integrity mismatch.");
          metadata = {windowRef:cap.windowRef,contentSha256:cap.contentSha256,widthPx:cap.widthPx,heightPx:cap.heightPx,backend:cap.backend};
        } catch (error) { captureError=error; }
        finally {
          const release = z.object({released:z.literal(true)}).parse(await rawPost("/v1/desktop/capture/release",{captureId:identity.captureId,freshnessToken:identity.freshnessToken}));
          if (!release.released) throw new Error("Capture cleanup unconfirmed.");
        }
        if (captureError) throw captureError;
        if (!attached || !metadata) throw new Error("Capture attachment unavailable.");
        return { ...metadata, captureId:identity.captureId, released:true, byteSize:attached.totalBytes, __bridgeImages:attached.__bridgeImages };
        };
        return supervisor ? await supervisor.run(captureAndRelease) : await captureAndRelease();
      },
      quietdesk_desktop_capture: async (args) => {
        const parsed = z.object({
          windowRef: boundedId,
          ttlMs: z.number().int().min(250).max(30_000).optional(),
        }).strict().parse(args);
        return await post("/v1/desktop/capture", parsed);
      },
      quietdesk_headless_qa: async (args) => {
        const a = z.object({
          consumer:z.enum(["HorizonStudio","ContentNotes"]),
          fixture:z.enum(["fixture","pilot","overflow","synthetic"]),
          resolution:z.enum(["1100x650","800x500","850x540"]),
          scenarios:z.array(z.enum(["baseline","scroll","drag-preview","playback","cooperative","map","drag","refs","prompter","script"])).min(1).max(2),
          build:z.literal("debug").default("debug"),
        }).strict().parse(args);
        const horizon = a.consumer === "HorizonStudio";
        const allowedFixtures = horizon ? ["fixture","pilot","overflow"] : ["synthetic"];
        const allowedSizes = horizon ? ["1100x650","800x500"] : ["1100x650","850x540"];
        const allowedScenarios = horizon ? ["baseline","scroll","drag-preview","playback","cooperative"] : ["map","cooperative","drag","refs","prompter","script"];
        if (!allowedFixtures.includes(a.fixture) || !allowedSizes.includes(a.resolution) ||
            new Set(a.scenarios).size !== a.scenarios.length || a.scenarios.some(s=>!allowedScenarios.includes(s))) {
          throw new Error("Unregistered headless QA profile combination.");
        }
        const result = await cooperativeRunner("python.exe", [
          path.win32.join(qaRoot,"scripts","registered-consumer-qa.py"),
          "--consumer",a.consumer,"--fixture",a.fixture,"--size",a.resolution,
          "--build",a.build,"--scenarios",...a.scenarios,"--transport-receipt",
        ],qaRoot, a.scenarios.length * 30_000 + 15_000);
        if (result.timedOut === true) throw new Error("Headless QA timed out; cleanup unconfirmed. Inspect owned session, do not retry blindly.");
        if (result.code !== 0) throw new Error("Headless QA failed; no success inferred. Inspect QuietDesk metadata receipt.");
        const raw = String(result.stdout ?? "").trim();
        if (raw.length > 16_384) throw new Error("Headless transport receipt too large.");
        const hash = z.string().regex(/^[a-f0-9]{64}$/);
        const count = z.number().int().nonnegative();
        const summaryRun = z.object({
          scenario:z.string(),ok:z.literal(true),elapsedMs:count.max(45_000),
          processStopped:z.literal(true),sourceUnchanged:z.literal(true),binaryUnchanged:z.literal(true),
          errorCode:z.null(),stageTelemetryAvailable:z.boolean(),peakTreeWorkingSetBytes:count,
          framebufferSha256:hash,verifiedActions:count.max(128),
        }).strict();
        const receipt=z.object({
          schema:z.literal("quietdesk.headless-transport.v1"),reportName:z.string().regex(/^headless-[a-f0-9]{32}\.json$/),
          reportSha256:hash,runId:z.string().regex(/^[a-f0-9]{32}$/),consumer:z.literal(a.consumer),
          fixture:z.literal(a.fixture),resolution:z.tuple([z.number().int().positive(),z.number().int().positive()]),
          build:z.literal(a.build),requestedScenarios:z.array(z.string()).length(a.scenarios.length),
          ok:z.literal(true),temporaryArtifactsRemoved:z.literal(true),runs:z.array(summaryRun).length(a.scenarios.length),
        }).strict().parse(JSON.parse(raw));
        const size=a.resolution.split("x").map(Number);
        if (receipt.reportName!=="headless-"+receipt.runId+".json" || receipt.resolution.some((n,i)=>n!==size[i]) ||
            receipt.requestedScenarios.some((s,i)=>s!==a.scenarios[i]) || receipt.runs.some((r,i)=>r.scenario!==a.scenarios[i] ||
            r.verifiedActions!==(r.scenario==="cooperative"?(horizon?13:8):0))) throw new Error("Headless receipt request identity mismatch.");
        const root=await fs.realpath(path.win32.join(qaRoot,"docs","benchmarks","cooperative-consumers"));
        const filename=path.join(root,receipt.reportName);
        const stat=await fs.lstat(filename);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size>2_097_152 ||
            (await fs.realpath(filename)).toLowerCase()!==filename.toLowerCase()) throw new Error("Invalid headless report file.");
        const bytes=await fs.readFile(filename);
        if (bytes.length!==stat.size || createHash("sha256").update(bytes).digest("hex")!==receipt.reportSha256) throw new Error("Headless report digest mismatch.");
        const disk=z.object({
          schema:z.literal("quietdesk.headless-consumer-qa.v1"),runId:z.literal(receipt.runId),consumer:z.literal(a.consumer),
          ok:z.literal(true),temporaryArtifactsRemoved:z.literal(true),
          runs:z.array(z.object({
            consumer:z.literal(a.consumer),fixture:z.literal(a.fixture),build:z.literal(a.build),
            scenario:z.string(),resolution:z.tuple([z.number().int(),z.number().int()]),ok:z.literal(true),
            elapsedMs:count,processStopped:z.literal(true),sourceUnchanged:z.literal(true),binaryUnchanged:z.literal(true),
            errorCode:z.null(),stageTelemetryAvailable:z.boolean(),
            metrics:z.object({peakTreeWorkingSetBytes:count}).passthrough(),
            framebuffer:z.object({sha256:hash,width:z.number().int(),height:z.number().int()}).passthrough(),
            result:z.object({cooperative:z.object({verified:count}).passthrough().optional()}).passthrough(),
          }).passthrough()).length(a.scenarios.length),
        }).passthrough().parse(JSON.parse(bytes.toString("utf8")));
        for (const [i,r] of disk.runs.entries()) {
          const s=receipt.runs[i];
          if(r.scenario!==s.scenario || r.resolution.some((n,j)=>n!==size[j]) ||
             r.framebuffer.width!==size[0] || r.framebuffer.height!==size[1] ||
             r.elapsedMs!==s.elapsedMs || r.stageTelemetryAvailable!==s.stageTelemetryAvailable ||
             r.metrics.peakTreeWorkingSetBytes!==s.peakTreeWorkingSetBytes ||
             r.framebuffer.sha256!==s.framebufferSha256 || (r.result.cooperative?.verified??0)!==s.verifiedActions) {
            throw new Error("Headless summary differs from persisted report.");
          }
        }
        return receipt;
      },
      quietdesk_cooperative_qa: async (args) => {
        const { consumer } = z.object({ consumer: z.enum(["ContentNotes", "HorizonStudio"]) }).strict().parse(args);
        const profile = profiles[consumer];
        const result = await cooperativeRunner("powershell.exe", [
          "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
          path.win32.join(qaRoot, "scripts", "run-cooperative-live-qa.ps1"),
          "-Executable", path.win32.join(profile.root, "target", "debug", profile.exe),
          "-WorkingDirectory", profile.root, "-Consumer", consumer,
        ], qaRoot, 75_000);
        if (result.timedOut === true) throw new Error("Cooperative QA timed out; cleanup is unconfirmed; inspect the owned session before retry.");
        if (result.code !== 0) throw new Error("Cooperative QA failed; consult the QuietDesk receipt. No success inferred.");
        const receipt = z.object({
          consumer: z.literal(consumer), ok: z.literal(true), windowFound: z.literal(true),
          commands: z.array(z.object({ verified: z.literal(true) }).passthrough()).length(8),
          staleRejected: z.literal(true), duplicateRejected: z.literal(true),
          boardUnchanged: z.literal(true), temporaryArtifactsRemoved: z.literal(true), processStopped: z.literal(true),
          reportPath: z.string().max(1024),
        }).passthrough().parse(JSON.parse(String(result.stdout ?? "").trim()));
        const reportRoot = path.win32.join(qaRoot, "docs", "benchmarks", "cooperative-consumers");
        const expectedName = new RegExp("^" + consumer + "-live-[0-9]{8}-[0-9]{6}\\.json$");
        if (path.win32.dirname(receipt.reportPath).toLowerCase() !== reportRoot.toLowerCase() ||
            !expectedName.test(path.win32.basename(receipt.reportPath))) throw new Error("Invalid cooperative receipt identity.");
        return receipt;
      },
      quietdesk_release_capture: async (args) => {
        const parsed = z.object({ captureId: boundedId, freshnessToken: boundedId }).strict().parse(args);
        return await post("/v1/desktop/capture/release", parsed);
      },
      quietdesk_runtime_telemetry: async (args) => {
        const parsed = z.object({ sessionId: optionalId }).strict().parse(args);
        return await get(queryRoute("/v1/telemetry/runtime", { sessionId: parsed.sessionId }));
      },
      quietdesk_execute_semantic: async (args) => {
        const parsed = semanticExecuteSchema.parse(args);
        return await post("/v1/desktop/execute", { payload: { kind: "none" }, ...parsed });
      },
    },
  };
}

export const quietDeskToolModule = createQuietDeskToolModule();
