import type { BridgeToolModule } from "./tools/types.js";
import { APP_RUNTIME_URI, APP_RUNTIME_OPEN, APP_RUNTIME_READ, appRuntimeRead, appRuntimeInputSchema } from "./app-runtime.js";
import { APP_RUNTIME_HTML } from "./app-runtime-resource.js";
import { APP_RUNTIME_V2_URI, APP_RUNTIME_V2_OPEN, APP_RUNTIME_V2_READ, appRuntimeV2Read } from "./app-runtime-v2.js";
import { FORM_URI, FORM_HTML } from "./app-forms-resource.js";
import { FORM_OPEN, FORM_RECEIVE, formOpen, formReceive, formReceiveSchema } from "./app-forms.js";
import { FORM_V2_URI, FORM_V2_HTML, FORM_V2_OPEN, FORM_V2_READ, dynamicFormToolModule } from "./app-forms-v2.js";
import { APP_RUNTIME_V2_HTML } from "./app-runtime-v2-resource.js";
import {workspaceImport,workspaceOpen,workspaceDraft,workspaceIdSchema} from "./geometry-lab/workspace.js";
import {WORKSPACE_URI,WORKSPACE_LEGACY_URI,WORKSPACE_HTML} from "./geometry-lab/viewer.js";
import {geometryCandidateResources,geometryCandidateToolModule} from "./geometry-lab/candidate-tools.js";
import {GCODE_WORKSPACE_OPEN,gcodeLegacyResource,gcodeV2Resource,gcodeCandidateResource,gcodeCandidateDescriptor,openGcodeSnapshot} from "./gcode-workspace/snapshot.js";
import { MCP_APP_PROBE_HTML } from "./mcp-apps-probe-resource.js";
import { GEOMETRY_VIEWPORT_URI, GEOMETRY_VIEWPORT_OPEN, GEOMETRY_VIEWPORT_HTML } from "./geometry-viewport-resource.js";
import { attachLocalImages, imageToolModule } from "./tools/image-tools.js";
import { registerMediaReceipts, recoverMediaEvidence, mediaEvidenceInputSchema } from "./media-evidence.js";
import { MEDIA_VIEWER_URI, MEDIA_VIEWER_HTML } from "./media-viewer-resource.js";
import { z } from "zod";
import { GEOMETRY_PATCH_URI, GEOMETRY_PATCH_HTML, GEOMETRY_PATCH_OPEN, GEOMETRY_PATCH_VALIDATE, geometryPatchOpen, geometryPatchValidate, geometryPatchInputSchema } from "./geometry-patch-resource.js";

export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";
export const MCP_APP_PROBE_URI = "ui://mauroprime/bridge-probe/v2.html";
export const MCP_APP_PROBE_TOOL = "bridge_mcp_apps_probe";

export type BridgeMcpAppResource = Readonly<{
  uri: string;
  name: string;
  description: string;
  html: string;
  displayModes?: readonly ("inline" | "fullscreen" | "pip")[];
}>;

// Only reviewed, bundled application resources are registered. No filesystem
// resolution, URL fetching, or arbitrary user HTML is possible via resources/read.
export function createMcpAppResourceRegistry(resources: readonly BridgeMcpAppResource[]) {
  const entries = new Map<string, BridgeMcpAppResource>();
  for (const resource of resources) {
    if (!/^ui:\/\/[a-z0-9-]+\/[a-z0-9-]+\/v[1-9][0-9]*\.html$/.test(resource.uri))
      throw new Error("Invalid versioned MCP App URI");
    if (entries.has(resource.uri)) throw new Error("Duplicate MCP App resource");
    if (Buffer.byteLength(resource.html, "utf8") > 512 * 1024) throw new Error("MCP App HTML exceeds bundle limit");
    entries.set(resource.uri, Object.freeze({ ...resource }));
  }
  return {
    list: () => Array.from(entries.values(), ({ uri, name, description }) =>
      ({ uri, name, description, mimeType: MCP_APP_MIME_TYPE })),
    read: (uri: string) => {
      const resource = entries.get(uri);
      return resource ? {
        uri: resource.uri, mimeType: MCP_APP_MIME_TYPE, text: resource.html,
        _meta: { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [], frameDomains: [] } }, ...(resource.displayModes ? { "openai/ui": { availableDisplayModes: [...resource.displayModes] } } : {}) },
      } : undefined;
    },
    has: (uri: string) => entries.has(uri),
  };
}

// Deliberately static transport fixture: the actual Geometry Lab UI and
// browser-to-host handshake will be implemented and tested separately.
const probeHtml = MCP_APP_PROBE_HTML;
export const bridgeMcpAppResources = createMcpAppResourceRegistry([
  ...geometryCandidateResources,
  gcodeLegacyResource,
  gcodeV2Resource,
  gcodeCandidateResource,
  {uri:FORM_V2_URI,name:"MauroPrime Dynamic Forms",description:"Trusted catalog-defined form proposals with current revision checks; no execution",html:FORM_V2_HTML},
  {uri:FORM_URI,name:"MauroPrime Forms",description:"Revision-bound typed form proposals; synthetic demonstration, no action execution",html:FORM_HTML},
  { uri: APP_RUNTIME_URI, name: "App Runtime", description: "Read-only declarative application shell", html: APP_RUNTIME_HTML },
  { uri: APP_RUNTIME_V2_URI, name: "App Runtime V2", description: "Declarative charts, tables and status panels with local interaction state", html: APP_RUNTIME_V2_HTML },
  {uri:WORKSPACE_URI,name:"Geometry Lab Workspace",description:"Revision-pinned real mesh viewer with modal transforms and contextual multi-selection",html:WORKSPACE_HTML},
  {uri:WORKSPACE_LEGACY_URI,name:"Geometry Lab Workspace (legacy address)",description:"Compatibility address for the current workspace",html:WORKSPACE_HTML},
  {uri:GEOMETRY_VIEWPORT_URI,name:"Geometry Lab 3D",description:"Interactive 3D projection with orbit, vertex editing and PNG evidence; synthetic geometry only.",html:GEOMETRY_VIEWPORT_HTML},
  {uri:GEOMETRY_PATCH_URI,name:"Geometry Patch Lab",description:"Interactive synthetic 2D topology patch; no Blender access.",html:GEOMETRY_PATCH_HTML},
  { uri: MEDIA_VIEWER_URI, name: "MauroPrime Media Viewer", description: "Bounded gallery of requested local images", html: MEDIA_VIEWER_HTML, displayModes: ["inline", "fullscreen"] },
  { uri: MCP_APP_PROBE_URI, name: "Bridge MCP Apps transport probe", description: "Read-only initialization and tool-result probe; no Blender access.", html: probeHtml },
]);

export const mcpAppsToolModule: BridgeToolModule = {
  name: "mcp-apps",
  tools: [...geometryCandidateToolModule.tools,...dynamicFormToolModule.tools,gcodeCandidateDescriptor,{
    name:FORM_OPEN,description:"Open the fixed synthetic typed form. Review and explicitly send a proposal to chat. No execution or filesystem mutation.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},_meta:{ui:{resourceUri:FORM_URI,visibility:["model"]}},
  },{
    name:FORM_RECEIVE,description:"Register a received user form proposal for review only. Validate current trusted revision and values, deduplicate by proposal ID and fingerprint. Stores only receipt metadata; never executes or authorizes actions. Call only for an explicitly submitted user proposal.",inputSchema:formReceiveSchema,annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},metadata:{role:"dedicated",family:"mcp-apps",lifecycle:"stable",mssrLifecycle:{effect:"persist",scale:"unknown"},usage:{prerequisites:["Only register an explicitly submitted user proposal. Preserve its ID and revision. Receipt does not authorize execution."],preflightTools:["skill_bootstrap"]}},
  },{
    name: APP_RUNTIME_V2_OPEN, description:"Open a validated v2 declarative panel with interactive charts, filterable tables and status components. Read-only, separate v2 manifest and revision contract; synthetic default when no local data is configured.", inputSchema:appRuntimeInputSchema, annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}, _meta:{ui:{resourceUri:APP_RUNTIME_V2_URI,visibility:["model"]}},
  },{
    name: APP_RUNTIME_V2_READ, description:"Refresh validated v2 app data from the fixed local manifest without replacing the shell or restarting the server. Read-only, no arbitrary path or action; invalid data retains last valid revision.", inputSchema:appRuntimeInputSchema, annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}, _meta:{ui:{visibility:["model","app"]},"openai/widgetAccessible":true},
  },{
    name: APP_RUNTIME_OPEN, description:"Open a validated declarative app from the local dynamic app registry. Omit appId to open the default; returns current revision and available app IDs. Read-only data, no executable content.", inputSchema:appRuntimeInputSchema, annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}, _meta:{ui:{resourceUri:APP_RUNTIME_URI,visibility:["model"]}},
  },{
    name: APP_RUNTIME_READ, description:"Read the latest validated declarative app data without restarting the server. Unknown app IDs rejected; invalid manifest retains last good revision. No arbitrary paths or actions.", inputSchema:appRuntimeInputSchema, annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}, _meta:{ui:{visibility:["model","app"]},"openai/widgetAccessible":true},
  },{
    name:"geometry_workspace_import",description:"Import an explicitly requested SHA-pinned Blender region JSON into the immutable workspace store. Writes a new snapshot only.",inputSchema:{type:"object",additionalProperties:false,required:["snapshotPath","expectedSha256"],properties:{snapshotPath:{type:"string"},expectedSha256:workspaceIdSchema,traceId:{type:"string",minLength:6,maxLength:128}}},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},
  },{
    name:"geometry_workspace_open",description:"Open the real mesh workspace by imported snapshot ID. Inspect, orbit and edit a local draft; no Blender mutation.",inputSchema:{type:"object",additionalProperties:false,required:["snapshotId"],properties:{snapshotId:workspaceIdSchema}},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},_meta:{ui:{resourceUri:WORKSPACE_URI,visibility:["model"]}},
  },{
    name:"geometry_workspace_draft",description:"Persist a revision-bound structural-only vertex move proposal for an imported snapshot. Reject protected vertices and stale revisions. Never applies changes to Blender.",inputSchema:{type:"object",additionalProperties:false,required:["snapshotId","revision","moves"],properties:{snapshotId:workspaceIdSchema,revision:workspaceIdSchema,traceId:{type:"string",minLength:6,maxLength:128},moves:{type:"array",minItems:1,maxItems:4000,items:{type:"object",additionalProperties:false,required:["id","xyz"],properties:{id:{type:"string",pattern:"^v:[0-9]+$"},xyz:{type:"array",minItems:3,maxItems:3,items:{type:"number"}}}}}}},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},_meta:{ui:{visibility:["model","app"]},"openai/widgetAccessible":true},
  },{
    name: GEOMETRY_VIEWPORT_OPEN,
    description:"Open Geometry Lab 3D: orbit, zoom, wireframe, edit synthetic XZ vertices and submit validated data with a canvas image. No Blender mutation.",
    inputSchema:{type:"object",properties:{},additionalProperties:false},
    annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
    _meta:{ui:{resourceUri:GEOMETRY_VIEWPORT_URI,visibility:["model"]}},
  },{
    name: GEOMETRY_PATCH_OPEN,
    description: "Open Geometry Patch Lab, an interactive synthetic 2D mesh editor. Drag vertices directly, validate and send a proposal to chat. No Blender mutation.",
    inputSchema:{type:"object",properties:{},additionalProperties:false},
    annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
    _meta:{ui:{resourceUri:GEOMETRY_PATCH_URI,visibility:["model"]}},
  },{
    name: GEOMETRY_PATCH_VALIDATE,
    description:"Validate the fixed synthetic Geometry Patch Lab mesh revision; returns coordinates, connectivity and validation issues. No filesystem or Blender changes.",
    inputSchema:geometryPatchInputSchema,
    annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
    _meta:{ui:{visibility:["model","app"]},"openai/widgetAccessible":true},
  },{
    name: "media_annotation_evidence",
    description: "Recover actual PNG pixels for 1–8 annotations from a previously presented image using its presentation receipt and exact SHA-256. Use when an annotation message arrives without visible image content. Pass normalized top-left points and displayed native dimensions; omit comments from marks. Rectangles are exact; other marks include surrounding context. Repeat in batches for more marks. Returns images plus pixel bounds. Original files are never modified; receipt expires after 24h or quota eviction.",
    inputSchema: mediaEvidenceInputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, {
    name: "media_present",
    description: "Present explicitly requested local PNG/JPEG/WebP images in a MCP Apps gallery; read-only, maximum 8 images, 3 MiB total, 2 MiB per image. Use prepared previews for larger files. Returns original image content, labels and temporary presentation receipts for media_annotation_evidence; host UI support required. A bounded local receipt cache stores path/hash metadata only.",
    inputSchema: imageToolModule.tools.find(tool => tool.name === "image_file_attach")!.inputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { resourceUri: MEDIA_VIEWER_URI, visibility: ["model"] } },
  }, {
    name: MCP_APP_PROBE_TOOL,
    description: "Return a read-only MCP Apps resource and structured transport-test data. No filesystem or Blender mutation; use to diagnose MCP App initialization and tool-result delivery; server readiness alone is not proof of rendering.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { resourceUri: MCP_APP_PROBE_URI, visibility: ["model"] } },
  }],
  handlers: {
    ...geometryCandidateToolModule.handlers,
    ...dynamicFormToolModule.handlers,
    [GCODE_WORKSPACE_OPEN]: async args => openGcodeSnapshot(z.object({snapshotId:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(args).snapshotId),
    [FORM_OPEN]:formOpen,
    [FORM_RECEIVE]:formReceive,
    [APP_RUNTIME_V2_OPEN]:appRuntimeV2Read,
    [APP_RUNTIME_V2_READ]:appRuntimeV2Read,
    [APP_RUNTIME_OPEN]:appRuntimeRead,
    [APP_RUNTIME_READ]:appRuntimeRead,
    geometry_workspace_import:workspaceImport,
    geometry_workspace_open:workspaceOpen,
    geometry_workspace_draft:workspaceDraft,
    [GEOMETRY_VIEWPORT_OPEN]:geometryPatchOpen,
    [GEOMETRY_PATCH_OPEN]:geometryPatchOpen,
    [GEOMETRY_PATCH_VALIDATE]:geometryPatchValidate,
    media_annotation_evidence: recoverMediaEvidence,
    media_present: async (args) => {
      const parsed = z.object({ items: z.array(z.object({ path: z.string().min(1), label: z.string().min(1).max(160).optional(), expectedSha256: z.string().regex(/^[0-9a-f]{64}$/i).optional() }).strict()).min(1).max(8) }).strict().parse(args);
      const result = await attachLocalImages(parsed, { perImage: 2 * 1024 * 1024, total: 3 * 1024 * 1024 });
      const receipts = registerMediaReceipts(result.attached);
      return { ...result, schema: "mauroprime-media-viewer-v1", items: result.attached.map(({ label, sha256, mime, width, height, bytes }, i) => ({ label, sha256, mime, width, height, bytes, ...receipts[i] })) };
    },
    [MCP_APP_PROBE_TOOL]: (args) => {
      if (Object.keys(args).length) throw new Error("MCP Apps probe accepts no arguments");
      return { schema: "bridge-mcp-app-probe-v1", ready: true, resourceUri: MCP_APP_PROBE_URI, writes: false };
    },
  },
};

// Opt in to structured data only for explicit render tools. Existing tool
// responses and binary/private resource behavior are unchanged.
export function mcpAppStructuredContent(toolName: string | undefined, payload: unknown): Record<string, unknown> | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return undefined;
  const value = payload as Record<string, unknown>;
  if (toolName===GCODE_WORKSPACE_OPEN&&value.schema==="gcode-workspace-v1"&&value.writes===false)return value;
  if (toolName===FORM_OPEN&&value.schema==="mauroprime-form-open-v1"&&value.writes===false)return value;
  if ((toolName===FORM_V2_OPEN||toolName===FORM_V2_READ)&&value.schema==="mauroprime-form-open-v2"&&value.writes===false)return value;
  if ((toolName===APP_RUNTIME_V2_OPEN||toolName===APP_RUNTIME_V2_READ)&&value.schema==="mauroprime-app-runtime-v2"&&value.writes===false)return value;
  if ((toolName===APP_RUNTIME_OPEN||toolName===APP_RUNTIME_READ)&&value.schema==="mauroprime-app-runtime-v1"&&value.writes===false)return value;
  if ((toolName==="geometry_workspace_open"||toolName==="geometry_topology_open")&&value.schema==="geometry-workspace-open-v1"&&value.writes===false)return value;
  if(toolName==="geometry_topology_review"&&value.schema==="geometry-review-v1"&&value.kind==="topology"&&value.writes===false&&value.promoted===false)return value;
  if(toolName==="geometry_assembly_open"&&value.schema==="geometry-review-v1"&&value.kind==="assembly"&&value.writes===false&&value.promoted===false)return value;
  if (toolName==="geometry_workspace_draft"&&value.schema==="geometry-workspace-draft-v1"&&value.originalSceneModified===false)return value;
  if ((toolName === GEOMETRY_PATCH_OPEN || toolName === GEOMETRY_VIEWPORT_OPEN) && value.schema === "geometry-patch-open-v1" && value.writes === false) return value;
  if (toolName === GEOMETRY_PATCH_VALIDATE && value.schema === "geometry-patch-validation-v1" && value.writes === false) return value;
  if (toolName !== MCP_APP_PROBE_TOOL) return undefined;
  if (value.ready !== true || value.schema !== "bridge-mcp-app-probe-v1" || value.resourceUri !== MCP_APP_PROBE_URI) return undefined;
  return { schema: value.schema, ready: true, resourceUri: MCP_APP_PROBE_URI, writes: false };
}
