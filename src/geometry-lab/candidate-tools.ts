// Canonical Blender owner adapter. Deployment chooses trusted root/build, never a tool argument.
import path from "node:path";
import { configuredProviderPath, getBridgeToolProfile } from "../tool-portability.js";
import {pathToFileURL} from "node:url";
import {createTopologyWorkflow} from "./topology-workflow.js";
import {createAssemblyWorkflow} from "./assembly-workflow.js";
import {localTopologyOpen,localDraftSave,localDraftInputSchema} from "./local-draft.js";
import {workspaceTopologyPropose,workspaceAssemblyDraft,workspaceAssemblyRevise} from "./topology.js";
import {workspaceAssemblyPreview} from "./assembly-preview.js";
import {TOPOLOGY_EDITOR_URI,TOPOLOGY_EDITOR_HTML} from "./topology-editor.js";
import {REVIEW_URI,REVIEW_HTML} from "./review-viewer.js";
import {ASSEMBLY_EDITOR_URI,ASSEMBLY_EDITOR_HTML} from "./assembly-editor.js";
import type {BridgeToolModule,BridgeToolHandler} from "../tools/types.js";
const ownerRoot=()=>configuredProviderPath("BRIDGE_BLENDER_MCP_ROOT", "D:/Dev/blender-mcp", "MAURO_BLENDER_MCP_ROOT");
const ownerDist=()=>getBridgeToolProfile()==="portable"?path.join(ownerRoot(),"dist"):path.resolve(process.env.MAURO_GEOMETRY_OWNER_DIST||path.join(ownerRoot(),"dist"));
async function ownerTool(moduleName:string,exportName:string,args:Record<string,unknown>){
 const m=await import(pathToFileURL(path.join(ownerDist(),"src/tools",moduleName+".js")).href),t=m[exportName];
 if(!t||typeof t.handler!=="function")throw Error("Canonical Blender owner unavailable");
 return t.handler(args);
}
const workflow=createTopologyWorkflow({candidate:a=>ownerTool("mesh-topology-candidate","blenderMeshTopologyCandidateTool",a),snapshot:a=>ownerTool("mesh-region-snapshot","blenderMeshRegionSnapshotTool",a)});
const assemblyWorkflow=createAssemblyWorkflow(a=>ownerTool("mesh-assembly-candidate","blenderMeshAssemblyCandidateTool",a));
export const geometryCandidateResources=[
 {uri:TOPOLOGY_EDITOR_URI,name:"Geometry Lab Topology",description:"Local topology and coordinate editing with replayable draft journals; original Blender source remains separate",html:TOPOLOGY_EDITOR_HTML},
 {uri:REVIEW_URI,name:"Geometry Lab Review",description:"Read-only verified topology candidate inspection",html:REVIEW_HTML},
 {uri:ASSEMBLY_EDITOR_URI,name:"Geometry Lab Assembly",description:"Independent component numeric transformations and revision proposals",html:ASSEMBLY_EDITOR_HTML}
];
const hex={type:"string",pattern:"^[0-9a-f]{64}$"},trace={type:"string",minLength:6,maxLength:128},componentId={type:"string",pattern:"^[A-Za-z0-9_-]{1,64}$"},matrix={type:"array",minItems:4,maxItems:4,items:{type:"array",minItems:4,maxItems:4,items:{type:"number"}}};
const schema=(properties:Record<string,unknown>,required:string[],write=false)=>({type:"object",properties:{...properties,...(write?{traceId:trace}:{})},required,additionalProperties:false});
const strip=(handler:BridgeToolHandler):BridgeToolHandler=>async(args,context)=>{const {traceId,...rest}=args;return handler(rest,context)};
const read={readOnlyHint:true,destructiveHint:false,openWorldHint:false},write={readOnlyHint:false,destructiveHint:false,openWorldHint:false};
const meta=(effect:"persist"|"execute",instruction:string)=>({role:"dedicated" as const,family:"geometry-lab",lifecycle:"experimental" as const,mssrLifecycle:{effect,scale:"substantial" as const},usage:{prerequisites:[instruction],preflightTools:["skill_bootstrap"]}});
const ui=(resourceUri:string)=>({ui:{resourceUri,visibility:["model"]}});
const proposal={proposalId:hex},assembly={assemblyId:hex};
export const geometryCandidateToolModule:BridgeToolModule={
 name:"geometry-candidates",
 tools:[
 {name:"geometry_topology_open",description:"Open local topology editor for an imported snapshot or replay-verified draftId. All seven operations and transforms are local, with undo. No original Blender write.",inputSchema:schema({snapshotId:hex,draftId:hex,saveTraceId:{...trace,description:"Exact active MSSR persistence trace; optional for local editing."}},["snapshotId"]),annotations:read,_meta:ui(TOPOLOGY_EDITOR_URI)},
 {name:"geometry_topology_local_save",description:"Persist an explicitly requested bounded local topology journal by replaying against the exact original snapshot. Immutable draft only, not Blender-certified; requires normal MSSR persistence preflight.",inputSchema:localDraftInputSchema,annotations:write,metadata:meta("persist","Only explicit save of this exact journal; never apply to Blender."),_meta:{ui:{visibility:["model","app"]},"openai/widgetAccessible":true}},
 {name:"geometry_topology_propose",description:"Persist a structural-only topology proposal from an explicit user request. Seven restricted operations; exact selection, revision and positive distance for extrude. No source mutation.",inputSchema:schema({snapshotId:hex,revision:hex,operation:{type:"string",enum:["delete-face","delete-vertex","delete-edge","extrude-face","subdivide-face","merge-vertices","fill-boundary"]},elementIds:{type:"array",minItems:1,maxItems:512,items:{type:"string",pattern:"^[vef]:[0-9]+$"}},distance:{type:"number",exclusiveMinimum:0,maximum:100}},["snapshotId","revision","operation","elementIds"],true),annotations:write,metadata:meta("persist","Use only an explicitly requested operation and exact selection; no mixed coordinate moves.")},
 {name:"geometry_topology_prepare",description:"Prepare an offline Blender candidate from the exact immutable proposal. Cold reopen and independently extract candidate. May take several headless calls; interrupted jobs fail closed. No source mutation or promotion.",inputSchema:schema(proposal,["proposalId"],true),annotations:write,metadata:meta("execute","User requested this exact candidate; check proposal and source identity. Do not blindly retry an interrupted job.")},
 {name:"geometry_topology_status",description:"Read topology job status; RUNNING_OR_INTERRUPTED is not proof of a live process.",inputSchema:schema(proposal,["proposalId"]),annotations:read},
 {name:"geometry_topology_review",description:"Inspect verified candidate in read-only 3D viewer. No promotion or source edits.",inputSchema:schema(proposal,["proposalId"]),annotations:read,_meta:ui(REVIEW_URI)},
 {name:"geometry_topology_approve",description:"Record explicit user acceptance of exact verified candidate for review only, never apply or overwrite source. Requires exact hashes and confirmed=true.",inputSchema:schema({...proposal,preparedSha256:hex,candidateSha256:hex,candidateSnapshotId:hex,sourceRevision:hex,confirmed:{type:"boolean",const:true}},["proposalId","preparedSha256","candidateSha256","candidateSnapshotId","sourceRevision","confirmed"],true),annotations:write,metadata:meta("persist","Obtain explicit user confirmation of this exact reviewed candidate before recording.")},
 {name:"geometry_assembly_draft",description:"Create immutable assembly manifest referencing imported snapshots and affine transforms; no Blender scene creation.",inputSchema:schema({name:{type:"string",minLength:1,maxLength:120},parentAssemblyId:hex,components:{type:"array",minItems:1,maxItems:64,items:{type:"object",additionalProperties:false,properties:{componentId,snapshotId:hex,revision:hex,transform:matrix},required:["componentId","snapshotId","revision","transform"]}}},["name","components"],true),annotations:write,metadata:meta("persist","User requested a composition; preserve exact snapshot and source revision.")},
 {name:"geometry_assembly_open",description:"Open an immutable assembly in the numeric G/R/S component editor. Local preview only; explicit request creates child revision.",inputSchema:schema(assembly,["assemblyId"]),annotations:read,_meta:ui(ASSEMBLY_EDITOR_URI)},
 {name:"geometry_assembly_prepare",description:"Create a separate cold-reopened Blender assembly candidate from the exact immutable assembly. Independent raw mesh objects, no source or session changes; rejects shear and unsupported attributes. Not a working-scene delivery or promotion.",inputSchema:schema(assembly,["assemblyId"],true),annotations:write,metadata:meta("execute","User explicitly requested an offline .blend candidate for this assembly. Never open or promote automatically; incomplete jobs require inspection.")},
 {name:"geometry_assembly_revise",description:"Persist one explicitly requested component transform against exact immutable parent, snapshot and revision. Other components unchanged. No Blender scene mutation.",inputSchema:schema({...assembly,componentId,expectedSnapshotId:hex,expectedRevision:hex,transform:matrix},["assemblyId","componentId","expectedSnapshotId","expectedRevision","transform"],true),annotations:write,metadata:meta("persist","Use only explicit assembly revision request with exact component and transform; no promotion.")}
 ],
 handlers:{
 geometry_topology_open:localTopologyOpen,geometry_topology_local_save:localDraftSave,geometry_topology_propose:strip(workspaceTopologyPropose),geometry_topology_prepare:strip(workflow.prepare),geometry_topology_status:workflow.status,geometry_topology_review:workflow.review,geometry_topology_approve:strip(workflow.approve),geometry_assembly_draft:strip(workspaceAssemblyDraft),geometry_assembly_open:workspaceAssemblyPreview,geometry_assembly_revise:strip(workspaceAssemblyRevise),geometry_assembly_prepare:strip(assemblyWorkflow.prepare)
 }
};
