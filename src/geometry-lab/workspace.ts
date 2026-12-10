import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { z } from "zod";
import { resolveToolPath } from "../tools/shared/process.js";

const hash=(b:Buffer|string)=>crypto.createHash("sha256").update(b).digest("hex");
const id=z.string().regex(/^[0-9a-f]{64}$/);
const xyz=z.tuple([z.number().finite(),z.number().finite(),z.number().finite()]);
const vertexId=z.string().regex(/^v:[0-9]+$/);
const snap=z.object({
 schema:z.literal("blender-mesh-region-v1"), sourceSha256:id,revision:id,objectName:z.string().min(1).max(180),
 coordinateSpace:z.literal("object-local"), geometryKind:z.literal("raw-base-mesh"),
 units:z.object({system:z.string(),scaleLength:z.number().finite().positive()}),
 objectTransform:z.array(z.array(z.number().finite()).length(4)).length(4),
 vertices:z.array(z.object({id:vertexId,xyz,locked:z.boolean()})).min(1).max(4000),
 edges:z.array(z.object({id:z.string().regex(/^e:[0-9]+$/),vertices:z.tuple([vertexId,vertexId]),sourceFaceCount:z.number().int().positive(),regionFaceCount:z.number().int().positive(),locked:z.boolean()})).max(4000),
 faces:z.array(z.object({id:z.string().regex(/^f:[0-9]+$/),vertices:z.array(vertexId).min(3).max(512),materialIndex:z.number().int().nonnegative()})).min(1).max(4000),
 originalSceneModified:z.literal(false),interactiveBlenderTouched:z.literal(false)
});
const maxBytes=1024*1024;
const store=()=>path.resolve(process.env.BRIDGE_MCP_METRICS_DIR||"data","geometry-lab");
async function readBounded(p:string){
 const h=await fs.open(p,"r");
 try{const s=await h.stat();if(!s.isFile()||s.size>maxBytes)throw Error("Snapshot exceeds workspace byte budget");const b=Buffer.alloc(s.size+1);const n=await h.read(b,0,b.length,0);if(n.bytesRead!==s.size)throw Error("Snapshot changed during read");return b.subarray(0,n.bytesRead)}finally{await h.close()}
}
function parse(b:Buffer){
 const m=snap.parse(JSON.parse(b.toString("utf8")));
 if(m.revision!==hash(JSON.stringify([m.sourceSha256,m.objectName])))throw Error("Source revision mismatch");
 const vertices=new Map(m.vertices.map(v=>[v.id,v]));
 if(vertices.size!==m.vertices.length||new Set(m.edges.map(e=>e.id)).size!==m.edges.length||new Set(m.faces.map(f=>f.id)).size!==m.faces.length)throw Error("Duplicate IDs");
 const key=(a:string,b:string)=>[a,b].sort().join("/");
 const edges=new Map(m.edges.map(e=>[key(...e.vertices),e]));
 if(edges.size!==m.edges.length)throw Error("Duplicate edge");
 const incidences=new Map<string,number>();
 for(const f of m.faces){
  if(new Set(f.vertices).size!==f.vertices.length)throw Error("Repeated face vertex");
  for(let i=0;i<f.vertices.length;i++){const a=f.vertices[i],b=f.vertices[(i+1)%f.vertices.length];if(!vertices.has(a)||!vertices.has(b)||!edges.has(key(a,b)))throw Error("Missing face connectivity");const k=key(a,b);incidences.set(k,(incidences.get(k)||0)+1)}
 }
 for(const [k,e] of edges){
  if(e.vertices[0]===e.vertices[1]||e.vertices.some(v=>!vertices.has(v))||e.regionFaceCount!==incidences.get(k)||e.sourceFaceCount<e.regionFaceCount)throw Error("Edge incidence mismatch");
  if((e.sourceFaceCount!==2||e.sourceFaceCount!==e.regionFaceCount)&&!e.locked)throw Error("Unprotected boundary edge");
  if(e.locked&&e.vertices.some(v=>!vertices.get(v)!.locked))throw Error("Unprotected boundary vertex");
 }
 return m;
}
async function immutable(kind:"snapshots"|"drafts",b:Buffer){
 const sha=hash(b),dir=path.join(store(),kind),p=path.join(dir,sha+".json");
 await fs.mkdir(dir,{recursive:true});
 const tmp=path.join(dir,crypto.randomUUID()+".tmp");
 try{
  await fs.writeFile(tmp,b,{flag:"wx"});
  try{await fs.link(tmp,p)}catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e}
  if(hash(await readBounded(p))!==sha)throw Error("Artifact readback mismatch");
 }finally{await fs.rm(tmp,{force:true})}
 return sha;
}
async function load(snapshotId:string){
 const key=id.parse(snapshotId),b=await readBounded(path.join(store(),"snapshots",key+".json"));
 if(hash(b)!==key)throw Error("Snapshot integrity mismatch");
 return parse(b);
}
export async function workspaceImport(raw:Record<string,unknown>){
 const a=z.object({snapshotPath:z.string().min(1),expectedSha256:id,traceId:z.string().min(6).max(128).optional()}).strict().parse(raw);
 if(!path.isAbsolute(a.snapshotPath)||path.extname(a.snapshotPath).toLowerCase()!==".json")throw Error("Expected absolute JSON path");
 const p=resolveToolPath(a.snapshotPath,{access:"read"}),b=await readBounded(p);
 if(hash(b)!==a.expectedSha256)throw Error("Snapshot SHA mismatch");
 const m=parse(b);
 const snapshotId=await immutable("snapshots",b);
 return {schema:"geometry-workspace-import-v1",snapshotId,revision:m.revision,objectName:m.objectName,counts:{vertices:m.vertices.length,edges:m.edges.length,faces:m.faces.length},originalSceneModified:false};
}
export async function workspaceOpen(raw:Record<string,unknown>){
 const a=z.object({snapshotId:id}).strict().parse(raw),m=await load(a.snapshotId);
 return {...m,schema:"geometry-workspace-open-v1",snapshotId:a.snapshotId,writes:false};
}
export async function workspaceDraft(raw:Record<string,unknown>){
 const a=z.object({snapshotId:id,revision:id,traceId:z.string().min(6).max(128).optional(),moves:z.array(z.object({id:vertexId,xyz}).strict()).min(1).max(4000)}).strict().parse(raw);
 const m=await load(a.snapshotId);
 if(a.revision!==m.revision)throw Error("Stale revision");
 const map=new Map(m.vertices.map(v=>[v.id,v]));
 if(new Set(a.moves.map(v=>v.id)).size!==a.moves.length)throw Error("Duplicate move");
 const moves=a.moves.map(v=>{
  const source=map.get(v.id);if(!source||source.locked)throw Error("Unknown or protected vertex: "+v.id);
  return {id:v.id,before:source.xyz,after:v.xyz};
 }).filter(v=>v.before.some((n,i)=>n!==v.after[i])).sort((a,b)=>a.id.localeCompare(b.id));
 if(!moves.length)throw Error("No geometry changes");
 const proposal={schema:"geometry-workspace-draft-v1",snapshotId:a.snapshotId,revision:a.revision,objectName:m.objectName,state:"DRAFT",moves,validation:"structural-only; Blender geometry validation required",originalSceneModified:false};
 const draftId=await immutable("drafts",Buffer.from(JSON.stringify(proposal)+"\n"));
 return {...proposal,draftId};
}
export const workspaceIdSchema={type:"string",pattern:"^[0-9a-f]{64}$"};
