// Orchestrates the Blender-owned offline operation; never edits or promotes a source.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {z} from "zod";
import {resolveToolPath} from "../tools/shared/process.js";
import {workspaceImport,workspaceOpen} from "./workspace.js";
import {workspaceTopologyOpen} from "./topology.js";
const hex=z.string().regex(/^[0-9a-f]{64}$/);
const hash=(b:Buffer|string)=>crypto.createHash("sha256").update(b).digest("hex");
const store=()=>path.resolve(process.env.BRIDGE_MCP_METRICS_DIR||"data","geometry-lab");
type Owner=(args:Record<string,unknown>)=>Promise<unknown>;
export type TopologyOwner={candidate:Owner;snapshot:Owner};
const receiptSchema=z.object({schema:z.literal("blender-mesh-topology-candidate-v1"),outputBlendFile:z.string(),candidateSha256:hex,sourceSha256:hex,snapshotSha256:hex,proposalSha256:hex,revision:hex,geometrySha256:hex,inventorySha256:hex,operation:z.enum(["delete-face","delete-vertex","delete-edge","extrude-face","subdivide-face","merge-vertices","fill-boundary"]),vertices:z.number().int().positive(),edges:z.number().int().nonnegative(),faces:z.number().int().positive(),boundaryEdges:z.number().int().nonnegative(),coldReopenVerified:z.literal(true),originalSceneModified:z.literal(false),interactiveBlenderTouched:z.literal(false),promoted:z.literal(false)});
const snapshotReceipt=z.object({schema:z.literal("blender-mesh-region-receipt-v1"),outputPath:z.string(),snapshotSha256:hex,sourceSha256:hex,revision:hex,interactiveBlenderTouched:z.literal(false),originalSceneModified:z.literal(false)});
const preparedSchema=z.object({schema:z.literal("geometry-topology-prepared-v1"),state:z.literal("PREVIEW_READY"),proposalId:hex,sourceSha256:hex,sourceSnapshotId:hex,sourceRevision:hex,candidateSha256:hex,candidateSnapshotId:hex,candidateRevision:hex,ownerReceipt:receiptSchema,originalSceneModified:z.literal(false),promoted:z.literal(false)}).strict();
const approvalSchema=z.object({schema:z.literal("geometry-topology-approval-v1"),state:z.literal("APPROVED_FOR_REVIEW"),proposalId:hex,preparedSha256:hex,candidateSha256:hex,candidateSnapshotId:hex,sourceRevision:hex,originalSceneModified:z.literal(false),promoted:z.literal(false)}).strict();
async function small(p:string){const h=await fs.open(resolveToolPath(p,{access:"read"}),"r");try{const s=await h.stat();if(!s.isFile()||s.size>1024*1024)throw Error("Invalid JSON artifact size");const b=Buffer.alloc(s.size+1),r=await h.read(b,0,b.length,0);if(r.bytesRead!==s.size)throw Error("Artifact changed during read");return b.subarray(0,r.bytesRead)}finally{await h.close()}}
async function fileHash(p:string){const h=await fs.open(resolveToolPath(p,{access:"read"}),"r");try{const s=await h.stat();if(!s.isFile()||s.size>256*1024*1024)throw Error("Invalid blend artifact size");const digest=crypto.createHash("sha256");let pos=0;const b=Buffer.alloc(1024*1024);while(pos<s.size){const r=await h.read(b,0,Math.min(b.length,s.size-pos),pos);if(!r.bytesRead)throw Error("Truncated blend");digest.update(b.subarray(0,r.bytesRead));pos+=r.bytesRead}const end=await h.stat();if(end.size!==s.size||end.mtimeMs!==s.mtimeMs)throw Error("Blend changed during hash");return digest.digest("hex")}finally{await h.close()}}
async function exists(p:string){try{await fs.lstat(p);return true}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return false;throw e}}
function job(id:string){return resolveToolPath(path.join(store(),"topology-jobs",hex.parse(id)),{access:"write"})}
function samePath(a:string,b:string){return process.platform==="win32"?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b)}
async function publish(p:string,data:unknown){const b=Buffer.from(JSON.stringify(data)+"\n"),tmp=p+"."+crypto.randomUUID()+".tmp";try{await fs.writeFile(tmp,b,{flag:"wx"});try{await fs.link(tmp,p)}catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e}if(!b.equals(await small(p)))throw Error("Immutable receipt mismatch")}finally{await fs.rm(tmp,{force:true})}return hash(b)}
async function inputs(id:string){
 const p=await workspaceTopologyOpen({proposalId:id});
 const snapshotPath=path.join(store(),"snapshots",hex.parse(p.snapshotId)+".json"),proposalPath=path.join(store(),"topology-proposals",id+".json"),b=await small(snapshotPath);
 if(hash(b)!==p.snapshotId||hash(await small(proposalPath))!==id)throw Error("Pinned artifact mismatch");
 const snapshot=JSON.parse(b.toString("utf8")),mesh=await workspaceOpen({snapshotId:p.snapshotId});
 if(!path.isAbsolute(snapshot.sourceBlendFile)||path.extname(snapshot.sourceBlendFile).toLowerCase()!==".blend")throw Error("Missing absolute source blend");
 const source=await fs.realpath(resolveToolPath(snapshot.sourceBlendFile,{access:"read"}));
 if(mesh.revision!==p.revision||mesh.sourceSha256!==p.sourceSha256||mesh.objectName!==p.objectName||await fileHash(source)!==p.sourceSha256)throw Error("Stale source identity");
 return {p,mesh,source,snapshotPath,proposalPath};
}
async function readPrepared(id:string){
 const {p,source}=await inputs(id),dir=job(id),b=await small(path.join(dir,"prepared.json")),r=preparedSchema.parse(JSON.parse(b.toString("utf8")));
 if(r.proposalId!==id||r.sourceSha256!==p.sourceSha256||r.sourceSnapshotId!==p.snapshotId||r.sourceRevision!==p.revision||r.ownerReceipt.proposalSha256!==id||r.ownerReceipt.snapshotSha256!==p.snapshotId||r.ownerReceipt.sourceSha256!==p.sourceSha256||r.ownerReceipt.revision!==p.revision||r.ownerReceipt.operation!==p.operation||r.ownerReceipt.candidateSha256!==r.candidateSha256||!samePath(r.ownerReceipt.outputBlendFile,path.join(dir,"candidate.blend"))||samePath(source,r.ownerReceipt.outputBlendFile))throw Error("Prepared lineage mismatch");
 const c=await workspaceOpen({snapshotId:r.candidateSnapshotId});
 if(c.sourceSha256!==r.candidateSha256||c.revision!==r.candidateRevision||c.objectName!==p.objectName||await fileHash(path.join(dir,"candidate.blend"))!==r.candidateSha256||hash(await small(path.join(dir,"candidate.json")))!==r.candidateSnapshotId)throw Error("Candidate integrity mismatch");
 if(c.vertices.length!==r.ownerReceipt.vertices||c.edges.length!==r.ownerReceipt.edges||c.faces.length!==r.ownerReceipt.faces||c.edges.filter(e=>e.sourceFaceCount===1).length!==r.ownerReceipt.boundaryEdges)throw Error("Candidate inventory mismatch");
 return {...r,preparedSha256:hash(b)};
}
/** Dependency injection is internal/test-only. No caller controls executable/module or paths. */
export function createTopologyWorkflow(owner:TopologyOwner){
 return {
 async prepare(raw:Record<string,unknown>){
  const {proposalId}=z.object({proposalId:hex}).strict().parse(raw),dir=job(proposalId);
  if(await exists(path.join(dir,"prepared.json")))return {...await readPrepared(proposalId),replayed:true};
  const {p,mesh,source,snapshotPath,proposalPath}=await inputs(proposalId);
  await fs.mkdir(path.dirname(dir),{recursive:true});
  // Exclusive directory is a durable interlock. Interrupted jobs require explicit review, never blind retry.
  try{await fs.mkdir(dir)}catch(e){if((e as NodeJS.ErrnoException).code==="EEXIST")throw Error("Preparation already running or interrupted; review job");throw e}
  await publish(path.join(dir,"intent.json"),{schema:"geometry-topology-job-v1",proposalId,sourceSha256:p.sourceSha256,revision:p.revision});
  const outputBlendFile=resolveToolPath(path.join(dir,"candidate.blend"),{access:"write"}),outputPath=resolveToolPath(path.join(dir,"candidate.json"),{access:"write"});
  const r=receiptSchema.parse(await owner.candidate({expectedBlendFile:source,expectedSourceSha256:p.sourceSha256,snapshotPath,expectedSnapshotSha256:p.snapshotId,proposalPath,expectedProposalSha256:proposalId,outputBlendFile,timeoutMs:120000}));
  if(r.sourceSha256!==p.sourceSha256||r.snapshotSha256!==p.snapshotId||r.proposalSha256!==proposalId||r.revision!==p.revision||r.operation!==p.operation||!samePath(r.outputBlendFile,outputBlendFile)||await fileHash(outputBlendFile)!==r.candidateSha256)throw Error("Owner candidate receipt mismatch");
  await publish(path.join(dir,"owner.json"),r);
  const s=snapshotReceipt.parse(await owner.snapshot({expectedBlendFile:outputBlendFile,expectedSourceSha256:r.candidateSha256,meshName:mesh.objectName,outputPath,maxElements:4000,timeoutMs:120000}));
  if(!samePath(s.outputPath,outputPath)||s.sourceSha256!==r.candidateSha256||hash(await small(outputPath))!==s.snapshotSha256)throw Error("Owner snapshot receipt mismatch");
  const imported=await workspaceImport({snapshotPath:outputPath,expectedSha256:s.snapshotSha256}),next=await workspaceOpen({snapshotId:imported.snapshotId});
  if(imported.revision!==s.revision||next.sourceSha256!==r.candidateSha256||next.objectName!==p.objectName||next.vertices.length!==r.vertices||next.edges.length!==r.edges||next.faces.length!==r.faces||next.edges.filter(e=>e.sourceFaceCount===1).length!==r.boundaryEdges)throw Error("Candidate snapshot mismatch");
  if(await fileHash(source)!==p.sourceSha256||hash(await small(snapshotPath))!==p.snapshotId||hash(await small(proposalPath))!==proposalId)throw Error("Source lineage changed");
  const prepared=preparedSchema.parse({schema:"geometry-topology-prepared-v1",state:"PREVIEW_READY",proposalId,sourceSha256:p.sourceSha256,sourceSnapshotId:p.snapshotId,sourceRevision:p.revision,candidateSha256:r.candidateSha256,candidateSnapshotId:imported.snapshotId,candidateRevision:imported.revision,ownerReceipt:r,originalSceneModified:false,promoted:false});
  await publish(path.join(dir,"prepared.json"),prepared);return {...await readPrepared(proposalId),replayed:false};
 },
 async preview(raw:Record<string,unknown>){const {proposalId}=z.object({proposalId:hex}).strict().parse(raw),r=await readPrepared(proposalId);return {...r,mesh:await workspaceOpen({snapshotId:r.candidateSnapshotId}),writes:false}},
 async review(raw:Record<string,unknown>){
  const {proposalId}=z.object({proposalId:hex}).strict().parse(raw),r=await readPrepared(proposalId),m=await workspaceOpen({snapshotId:r.candidateSnapshotId});
  return {schema:"geometry-review-v1",kind:"topology",artifactId:r.preparedSha256,objectName:m.objectName+" · candidato "+r.ownerReceipt.operation,vertices:m.vertices.map(v=>({...v,locked:true})),edges:m.edges.map(e=>({...e,locked:true})),faces:m.faces,proposalId,preparedSha256:r.preparedSha256,candidateSha256:r.candidateSha256,candidateSnapshotId:r.candidateSnapshotId,sourceRevision:r.sourceRevision,writes:false,originalSceneModified:false,promoted:false};
 },
 async status(raw:Record<string,unknown>){
  const {proposalId}=z.object({proposalId:hex}).strict().parse(raw);await inputs(proposalId);const dir=job(proposalId);
  if(!await exists(dir))return {proposalId,state:"PROPOSED",writes:false};
  if(!await exists(path.join(dir,"prepared.json")))return {proposalId,state:"RUNNING_OR_INTERRUPTED",ownerReceiptPresent:await exists(path.join(dir,"owner.json")),candidatePresent:await exists(path.join(dir,"candidate.blend")),snapshotPresent:await exists(path.join(dir,"candidate.json")),writes:false};
  const r=await readPrepared(proposalId);
  if(!await exists(path.join(dir,"approval.json")))return {proposalId,state:r.state,preparedSha256:r.preparedSha256,writes:false};
  const b=await small(path.join(dir,"approval.json")),a=approvalSchema.parse(JSON.parse(b.toString("utf8")));
  if(a.proposalId!==proposalId||a.preparedSha256!==r.preparedSha256||a.candidateSha256!==r.candidateSha256||a.candidateSnapshotId!==r.candidateSnapshotId||a.sourceRevision!==r.sourceRevision)throw Error("Approval lineage mismatch");
  return {proposalId,state:a.state,approvalId:hash(b),preparedSha256:r.preparedSha256,writes:false};
 },
 async approve(raw:Record<string,unknown>){
  const a=z.object({proposalId:hex,preparedSha256:hex,candidateSha256:hex,candidateSnapshotId:hex,sourceRevision:hex,confirmed:z.literal(true)}).strict().parse(raw),r=await readPrepared(a.proposalId);
  if(a.preparedSha256!==r.preparedSha256||a.candidateSha256!==r.candidateSha256||a.candidateSnapshotId!==r.candidateSnapshotId||a.sourceRevision!==r.sourceRevision)throw Error("Approval target mismatch");
  const approval=approvalSchema.parse({schema:"geometry-topology-approval-v1",state:"APPROVED_FOR_REVIEW",proposalId:a.proposalId,preparedSha256:a.preparedSha256,candidateSha256:a.candidateSha256,candidateSnapshotId:a.candidateSnapshotId,sourceRevision:a.sourceRevision,originalSceneModified:false,promoted:false});
  const approvalId=await publish(path.join(job(a.proposalId),"approval.json"),approval);
  return {...approval,approvalId};
 }
 };
}
