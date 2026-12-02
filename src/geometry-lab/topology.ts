import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {z} from "zod";
import {workspaceOpen} from "./workspace.js";
const hex=z.string().regex(/^[0-9a-f]{64}$/),id=z.string().regex(/^f:[0-9]+$/);
const hash=(b:Buffer|string)=>crypto.createHash("sha256").update(b).digest("hex");
const store=()=>path.resolve(process.env.BRIDGE_MCP_METRICS_DIR||"data","geometry-lab");
async function bounded(p:string){const h=await fs.open(p,"r");try{const s=await h.stat();if(!s.isFile()||s.size>1024*1024)throw Error("Artifact exceeds byte budget");const b=Buffer.alloc(s.size+1),r=await h.read(b,0,b.length,0);if(r.bytesRead!==s.size)throw Error("Artifact changed during read");return b.subarray(0,r.bytesRead)}finally{await h.close()}}
async function immutable(kind:"topology-proposals"|"assemblies",data:unknown){const b=Buffer.from(JSON.stringify(data)+"\n"),key=hash(b),dir=path.join(store(),kind),p=path.join(dir,key+".json"),tmp=path.join(dir,crypto.randomUUID()+".tmp");if(b.length>1024*1024)throw Error("Artifact exceeds byte budget");await fs.mkdir(dir,{recursive:true});try{await fs.writeFile(tmp,b,{flag:"wx"});try{await fs.link(tmp,p)}catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e}if(hash(await bounded(p))!==key)throw Error("Artifact integrity mismatch")}finally{await fs.rm(tmp,{force:true})}return key}
async function read(kind:"topology-proposals"|"assemblies",key:string){const k=hex.parse(key),b=await bounded(path.join(store(),kind,k+".json"));if(hash(b)!==k)throw Error("Artifact integrity mismatch");return JSON.parse(b.toString("utf8"))}
const base={snapshotId:hex,revision:hex},face={...base,elementIds:z.tuple([id])};
const topology=z.discriminatedUnion("operation",[z.object({...face,operation:z.literal("delete-face")}).strict(),z.object({...base,operation:z.literal("delete-vertex"),elementIds:z.tuple([z.string().regex(/^v:[0-9]+$/)])}).strict(),z.object({...base,operation:z.literal("delete-edge"),elementIds:z.tuple([z.string().regex(/^e:[0-9]+$/)])}).strict(),z.object({...face,operation:z.literal("extrude-face"),distance:z.number().finite().positive().max(100)}).strict(),z.object({...face,operation:z.literal("subdivide-face")}).strict(),z.object({...base,operation:z.literal("merge-vertices"),elementIds:z.tuple([z.string().regex(/^v:[0-9]+$/),z.string().regex(/^v:[0-9]+$/)])}).strict(),z.object({...base,operation:z.literal("fill-boundary"),elementIds:z.array(z.string().regex(/^e:[0-9]+$/)).min(3).max(512)}).strict()]);
/** Proposal only. Blender owns re-extraction, attribute checks, actual operation, and validation. */
export async function workspaceTopologyPropose(raw:Record<string,unknown>){
 const a=topology.parse(raw),m=await workspaceOpen({snapshotId:a.snapshotId});
 if(m.revision!==a.revision)throw Error("Stale revision");
 if(new Set(a.elementIds).size!==a.elementIds.length)throw Error("Duplicate element");
 if(a.operation==="fill-boundary"){
  const boundary=m.edges.filter(e=>e.locked&&e.sourceFaceCount===1&&e.regionFaceCount===1),ids=new Set(boundary.map(e=>e.id)),locked=new Set(boundary.flatMap(e=>e.vertices));
  if(ids.size!==a.elementIds.length||a.elementIds.some(id=>!ids.has(id))||m.edges.some(e=>e.sourceFaceCount!==e.regionFaceCount||![1,2].includes(e.sourceFaceCount)||e.locked!==ids.has(e.id))||m.vertices.some(v=>v.locked!==locked.has(v.id)))throw Error("Exact whole boundary required");
  const graph=new Map<string,string[]>();for(const e of boundary){const [u,v]=e.vertices;graph.set(u,[...(graph.get(u)??[]),v]);graph.set(v,[...(graph.get(v)??[]),u]);}
  if([...graph.values()].some(v=>v.length!==2))throw Error("Invalid boundary cycle");
  const seen=new Set<string>(),todo=[...graph.keys()].slice(0,1);while(todo.length){const v=todo.pop()!;if(!seen.has(v)){seen.add(v);todo.push(...graph.get(v)!);}}if(seen.size!==graph.size)throw Error("Multiple boundary cycles");
 }else{
  if(m.vertices.some(v=>v.locked)||m.edges.some(e=>e.locked||e.sourceFaceCount!==2||e.regionFaceCount!==2))throw Error("Protected/incomplete region");
  if(a.operation==="merge-vertices"){const ids=a.elementIds;if(!ids.every(id=>m.vertices.some(v=>v.id===id))||!m.edges.some(e=>ids.every(id=>e.vertices.includes(id))))throw Error("Expected adjacent vertices");}
  else if(a.operation==="delete-vertex"){if(!m.vertices.some(v=>v.id===a.elementIds[0]))throw Error("Unknown vertex");}
  else if(a.operation==="delete-edge"){if(!m.edges.some(e=>e.id===a.elementIds[0]))throw Error("Unknown edge");}
  else if(!m.faces.some(f=>f.id===a.elementIds[0]))throw Error("Unknown face");
 }
 // Owner independently re-extracts the full source; structural acceptance is not owner certification.
 const proposal={schema:"geometry-workspace-topology-proposal-v1",snapshotId:a.snapshotId,sourceSha256:m.sourceSha256,revision:m.revision,objectName:m.objectName,elementIds:[...a.elementIds].sort(),state:"PROPOSED",operation:a.operation,boundaryPolicy:a.operation==="delete-face"?"allow-one-hole-retain-edges":a.operation==="delete-vertex"?"remove-vertex-incident-elements":a.operation==="delete-edge"?"remove-edge-incident-faces":a.operation==="merge-vertices"?"collapse-adjacent-midpoint":a.operation==="fill-boundary"?"close-exact-whole-boundary":"preserve-closed",...(a.operation==="extrude-face"?{distance:a.distance}:{})};
 const proposalId=await immutable("topology-proposals",proposal);
 return {...proposal,proposalId,validation:"structural-only; owner validation required",promoted:false,originalSceneModified:false};
}
export async function workspaceTopologyOpen(raw:Record<string,unknown>){const a=z.object({proposalId:hex}).strict().parse(raw);return {...await read("topology-proposals",a.proposalId),proposalId:a.proposalId,writes:false}}
const row=z.tuple([z.number().finite(),z.number().finite(),z.number().finite(),z.number().finite()]);
const matrix=z.tuple([row,row,row,row]);
const component=z.object({componentId:z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),snapshotId:hex,revision:hex,transform:matrix}).strict();
const assemblyInput=z.object({name:z.string().min(1).max(120),parentAssemblyId:hex.optional(),components:z.array(component).min(1).max(64)}).strict();
function validateTransform(m:number[][]){if(m[3].some((x,i)=>x!==(i===3?1:0)))throw Error("Expected affine matrix");if(m.flat().some(x=>Math.abs(x)>1e6))throw Error("Transform exceeds budget");const [a,b,c]=m,det=a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]);if(!Number.isFinite(det)||Math.abs(det)<1e-9)throw Error("Singular transform")}
/** Assembly manifest only: transforms map snapshot object-local coordinates to assembly space. No Blender edit. */
export async function workspaceAssemblyDraft(raw:Record<string,unknown>){
 const a=assemblyInput.parse(raw);if(new Set(a.components.map(c=>c.componentId)).size!==a.components.length)throw Error("Duplicate component ID");
 if(a.parentAssemblyId)await read("assemblies",a.parentAssemblyId);
 const components=[];let total=0;
 for(const c of [...a.components].sort((a,b)=>a.componentId.localeCompare(b.componentId))){validateTransform(c.transform);const m=await workspaceOpen({snapshotId:c.snapshotId});if(m.revision!==c.revision)throw Error("Stale component revision");total+=m.vertices.length+m.edges.length+m.faces.length;if(total>40000)throw Error("Assembly element budget");components.push({...c,objectName:m.objectName,sourceSha256:m.sourceSha256,counts:{vertices:m.vertices.length,edges:m.edges.length,faces:m.faces.length}})}
 const draft={schema:"geometry-workspace-assembly-v1",state:"DRAFT",name:a.name,parentAssemblyId:a.parentAssemblyId??null,coordinateSpace:"assembly-local",components};
 const assemblyId=await immutable("assemblies",draft);return {...draft,assemblyId,originalSceneModified:false,promoted:false};
}
/** Revise one named component against the exact immutable parent and source identity. */
export async function workspaceAssemblyRevise(raw:Record<string,unknown>){
 const a=z.object({assemblyId:hex,componentId:z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),expectedSnapshotId:hex,expectedRevision:hex,transform:matrix}).strict().parse(raw);
 const old=await workspaceAssemblyOpen({assemblyId:a.assemblyId}),parsed=z.object({name:z.string(),components:z.array(component.extend({objectName:z.string(),sourceSha256:hex,counts:z.object({vertices:z.number(),edges:z.number(),faces:z.number()})}).strict())}).parse(old);
 const selected=parsed.components.find(c=>c.componentId===a.componentId);
 if(!selected||selected.snapshotId!==a.expectedSnapshotId||selected.revision!==a.expectedRevision)throw Error("Component identity mismatch");
 validateTransform(a.transform);
 if(JSON.stringify(selected.transform)===JSON.stringify(a.transform))throw Error("No component changes");
 const components=parsed.components.map(c=>({componentId:c.componentId,snapshotId:c.snapshotId,revision:c.revision,transform:c.componentId===a.componentId?a.transform:c.transform}));
 return workspaceAssemblyDraft({name:parsed.name,parentAssemblyId:a.assemblyId,components});
}
export async function workspaceAssemblyOpen(raw:Record<string,unknown>){const a=z.object({assemblyId:hex}).strict().parse(raw);return {...await read("assemblies",a.assemblyId),assemblyId:a.assemblyId,writes:false}}
