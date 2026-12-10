// Assembly materialization is a separate immutable candidate, never a live Blender edit.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {z} from "zod";
import {resolveToolPath} from "../tools/shared/process.js";
import {workspaceAssemblyOpen} from "./topology.js";
const hex=z.string().regex(/^[0-9a-f]{64}$/),hash=(b:Buffer)=>crypto.createHash("sha256").update(b).digest("hex");
const store=()=>path.resolve(process.env.BRIDGE_MCP_METRICS_DIR||"data","geometry-lab");
const row=z.tuple([z.number().finite(),z.number().finite(),z.number().finite(),z.number().finite()]),matrix=z.tuple([row,row,row,row]);
const part=z.object({componentId:z.string(),snapshotId:hex,revision:hex,sourceSha256:hex,objectName:z.string(),transform:matrix,counts:z.object({vertices:z.number().int().positive(),edges:z.number().int().nonnegative(),faces:z.number().int().positive()})}).strict();
const receipt=z.object({schema:z.literal("blender-mesh-assembly-candidate-v1"),assemblyId:hex,outputBlendFile:z.string(),candidateSha256:hex,components:z.array(z.object({componentId:z.string(),geometrySha256:hex,transform:matrix,vertices:z.number().int().positive(),edges:z.number().int().nonnegative(),faces:z.number().int().positive()})).min(1).max(64),units:z.object({system:z.string(),scaleLength:z.number().finite().positive()}),coldReopenVerified:z.literal(true),originalSceneModified:z.literal(false),interactiveBlenderTouched:z.literal(false),promoted:z.literal(false),workingSceneCertified:z.literal(false)}).strict();
async function read(p:string,max=1024*1024){const h=await fs.open(resolveToolPath(p,{access:"read"}),"r");try{const s=await h.stat();if(!s.isFile()||s.size>max)throw Error("Artifact size exceeded");const b=Buffer.alloc(s.size+1),r=await h.read(b,0,b.length,0);if(r.bytesRead!==s.size||(await h.stat()).mtimeMs!==s.mtimeMs)throw Error("Artifact changed during read");return b.subarray(0,r.bytesRead)}finally{await h.close()}}
async function blendHash(p:string){return hash(await read(p,256*1024*1024))}
async function exists(p:string){try{await fs.lstat(p);return true}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return false;throw e}}
function samePath(a:string,b:string){return process.platform==="win32"?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b)}
async function publish(p:string,x:unknown){const b=Buffer.from(JSON.stringify(x)+"\n"),tmp=p+"."+crypto.randomUUID()+".tmp";try{await fs.writeFile(tmp,b,{flag:"wx"});await fs.link(tmp,p);if(!b.equals(await read(p)))throw Error("Receipt readback failed")}finally{await fs.rm(tmp,{force:true})}}
export function createAssemblyWorkflow(owner:(args:Record<string,unknown>)=>Promise<unknown>){
 return {async prepare(raw:Record<string,unknown>){
  const {assemblyId}=z.object({assemblyId:hex}).strict().parse(raw);
  const a=await workspaceAssemblyOpen({assemblyId}),parts=z.array(part).min(1).max(64).parse(a.components);
  const manifestPath=path.join(store(),"assemblies",assemblyId+".json");if(hash(await read(manifestPath))!==assemblyId)throw Error("Assembly hash mismatch");
  const snapshots=[],seen=new Set<string>();
  for(const c of parts){const snapshotPath=path.join(store(),"snapshots",c.snapshotId+".json"),b=await read(snapshotPath);if(hash(b)!==c.snapshotId)throw Error("Snapshot integrity");const s=JSON.parse(b.toString("utf8"));
   if(s.sourceSha256!==c.sourceSha256||s.revision!==c.revision||s.objectName!==c.objectName||typeof s.sourceBlendFile!=="string"||!path.isAbsolute(s.sourceBlendFile)||path.extname(s.sourceBlendFile).toLowerCase()!==".blend"||await blendHash(s.sourceBlendFile)!==c.sourceSha256)throw Error("Stale source identity");
   if(!seen.has(c.snapshotId)){snapshots.push({snapshotId:c.snapshotId,snapshotPath});seen.add(c.snapshotId)}
  }
  const dir=resolveToolPath(path.join(store(),"assembly-jobs",assemblyId),{access:"write"}),outputBlendFile=path.join(dir,"candidate.blend"),receiptPath=path.join(dir,"prepared.json");
  const validate=async(x:unknown)=>{const r=receipt.parse(x);if(r.assemblyId!==assemblyId||!samePath(r.outputBlendFile,outputBlendFile)||r.components.length!==parts.length||r.components.some((c,i)=>c.componentId!==parts[i].componentId||JSON.stringify(c.transform)!==JSON.stringify(parts[i].transform)||c.vertices!==parts[i].counts.vertices||c.edges!==parts[i].counts.edges||c.faces!==parts[i].counts.faces)||await blendHash(outputBlendFile)!==r.candidateSha256)throw Error("Assembly receipt lineage mismatch");return r};
  if(await exists(receiptPath))return {...await validate(JSON.parse((await read(receiptPath)).toString("utf8"))),replayed:true};
  await fs.mkdir(path.dirname(dir),{recursive:true});try{await fs.mkdir(dir)}catch(e){if((e as NodeJS.ErrnoException).code==="EEXIST")throw Error("Assembly preparation running or interrupted; inspect job");throw e}
  await publish(path.join(dir,"intent.json"),{schema:"geometry-assembly-job-v1",assemblyId});
  const r=await validate(await owner({manifestPath,expectedAssemblyId:assemblyId,snapshots,outputBlendFile,timeoutMs:120000}));
  await publish(receiptPath,r);return {...r,replayed:false};
 }};
}
