// Immutable local draft journal. Replay from exact original source; never grants Blender authority.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {z} from "zod";
import {workspaceOpen} from "./workspace.js";
import {localMeshStep,startLocalMesh,type LocalEdit} from "./local-mesh.js";
const hex=z.string().regex(/^[0-9a-f]{64}$/),vid=z.string().regex(/^v:[0-9]{1,7}$/),eid=z.string().regex(/^e:[0-9]{1,7}$/),fid=z.string().regex(/^f:[0-9]{1,7}$/);
const move=z.object({id:vid,xyz:z.tuple([z.number().finite(),z.number().finite(),z.number().finite()])}).strict();
const edit=z.discriminatedUnion("operation",[
 z.object({operation:z.literal("move"),moves:z.array(move).min(1).max(4000)}).strict(),
 z.object({operation:z.literal("delete-vertex"),elementIds:z.tuple([vid])}).strict(),
 z.object({operation:z.literal("delete-edge"),elementIds:z.tuple([eid])}).strict(),
 z.object({operation:z.literal("delete-face"),elementIds:z.tuple([fid])}).strict(),
 z.object({operation:z.literal("extrude-face"),elementIds:z.tuple([fid]),distance:z.number().finite().positive().max(100)}).strict(),
 z.object({operation:z.literal("subdivide-face"),elementIds:z.tuple([fid])}).strict(),
 z.object({operation:z.literal("merge-vertices"),elementIds:z.tuple([vid,vid])}).strict(),
 z.object({operation:z.literal("fill-boundary"),elementIds:z.array(eid).min(3).max(512)}).strict()
]);
const input=z.object({snapshotId:hex,revision:hex,operations:z.array(edit).min(1).max(128),traceId:z.string().min(6).max(128).optional()}).strict();
const hash=(b:Buffer|string)=>crypto.createHash("sha256").update(b).digest("hex");
const store=()=>path.resolve(process.env.BRIDGE_MCP_METRICS_DIR||"data","geometry-lab","local-drafts");
async function read(p:string){const h=await fs.open(p,"r");try{const s=await h.stat();if(!s.isFile()||s.size>1024*1024)throw Error("Draft exceeds byte budget");const b=Buffer.alloc(s.size+1),r=await h.read(b,0,b.length,0);if(r.bytesRead!==s.size)throw Error("Draft read changed");return b.subarray(0,r.bytesRead)}finally{await h.close()}}
async function replay(raw:Record<string,unknown>){
 const a=input.parse(raw),source=await workspaceOpen({snapshotId:a.snapshotId});
 if(source.revision!==a.revision)throw Error("Stale revision");
 const start=startLocalMesh(source);let mesh=start;
 let cost=0;for(const op of a.operations){cost+=mesh.vertices.length+mesh.edges.length+mesh.faces.length+(op.operation==="move"?op.moves.length:op.elementIds.length);if(cost>250000)throw Error("Draft replay budget exceeded");mesh=localMeshStep(mesh,op as LocalEdit)}
 if(JSON.stringify(mesh)===JSON.stringify(start))throw Error("No geometry changes");
 return {source,mesh,operations:a.operations,snapshotId:a.snapshotId,revision:a.revision};
}
export async function localDraftSave(raw:Record<string,unknown>){
 if(Buffer.byteLength(JSON.stringify(raw))>512*1024)throw Error("Draft input exceeds byte budget");
 const r=await replay(raw),body={schema:"geometry-local-draft-v1",snapshotId:r.snapshotId,revision:r.revision,operations:r.operations,meshSha256:hash(JSON.stringify(r.mesh)),state:"DRAFT",originalSceneModified:false,certified:false};
 const b=Buffer.from(JSON.stringify(body)+"\n"),draftId=hash(b),dir=store(),p=path.join(dir,draftId+".json"),tmp=path.join(dir,crypto.randomUUID()+".tmp");
 if(b.length>1024*1024)throw Error("Draft exceeds byte budget");await fs.mkdir(dir,{recursive:true});
 try{await fs.writeFile(tmp,b,{flag:"wx"});try{await fs.link(tmp,p)}catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e}if(hash(await read(p))!==draftId)throw Error("Draft readback mismatch")}finally{await fs.rm(tmp,{force:true})}
 return {...body,draftId,counts:{vertices:r.mesh.vertices.length,edges:r.mesh.edges.length,faces:r.mesh.faces.length}};
}
export async function localTopologyOpen(raw:Record<string,unknown>){
 const a=z.object({snapshotId:hex,draftId:hex.optional(),saveTraceId:z.string().regex(/^[A-Za-z0-9._:-]{6,128}$/).optional()}).strict().parse(raw);
 const pin=a.saveTraceId?{saveTraceId:a.saveTraceId}:{};
 if(!a.draftId)return {...await workspaceOpen({snapshotId:a.snapshotId}),...pin};
 const b=await read(path.join(store(),a.draftId+".json"));if(hash(b)!==a.draftId)throw Error("Draft integrity mismatch");
 const d=JSON.parse(b.toString("utf8"));if(d.schema!=="geometry-local-draft-v1"||d.snapshotId!==a.snapshotId||d.state!=="DRAFT"||d.originalSceneModified!==false||d.certified!==false)throw Error("Draft identity mismatch");
 const r=await replay({snapshotId:d.snapshotId,revision:d.revision,operations:d.operations});if(hash(JSON.stringify(r.mesh))!==d.meshSha256)throw Error("Draft replay mismatch");
 return {...r.source,...pin,localDraft:{draftId:a.draftId,operations:r.operations,mesh:r.mesh,certified:false}};
}
export const localDraftInputSchema={type:"object",additionalProperties:false,required:["snapshotId","revision","operations"],properties:{snapshotId:{type:"string",pattern:"^[0-9a-f]{64}$"},revision:{type:"string",pattern:"^[0-9a-f]{64}$"},traceId:{type:"string",minLength:6,maxLength:128},operations:{type:"array",minItems:1,maxItems:128,items:{oneOf:[
 {type:"object",additionalProperties:false,required:["operation","moves"],properties:{operation:{const:"move"},moves:{type:"array",minItems:1,maxItems:4000,items:{type:"object",additionalProperties:false,required:["id","xyz"],properties:{id:{type:"string",pattern:"^v:[0-9]{1,7}$"},xyz:{type:"array",minItems:3,maxItems:3,items:{type:"number"}}}}}}},
 ...["delete-vertex","delete-edge","delete-face","subdivide-face","merge-vertices","fill-boundary","extrude-face"].map(operation=>({type:"object",additionalProperties:false,required:["operation","elementIds",...(operation==="extrude-face"?["distance"]:[])],properties:{operation:{const:operation},elementIds:{type:"array",minItems:operation==="merge-vertices"?2:operation==="fill-boundary"?3:1,maxItems:operation==="merge-vertices"?2:operation==="fill-boundary"?512:1,items:{type:"string",pattern:"^[vef]:[0-9]{1,7}$"}},...(operation==="extrude-face"?{distance:{type:"number",exclusiveMinimum:0,maximum:100}}:{})}}))
 ]}}}};
