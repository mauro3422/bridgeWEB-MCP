// Read-only composition for inspection. Never registers the combined mesh as a source snapshot.
import {z} from "zod";
import {workspaceOpen} from "./workspace.js";
import {workspaceAssemblyOpen} from "./topology.js";
type Mesh=Awaited<ReturnType<typeof workspaceOpen>>;
const hex=z.string().regex(/^[0-9a-f]{64}$/);
type Vec=[number,number,number];
const row=z.tuple([z.number().finite(),z.number().finite(),z.number().finite(),z.number().finite()]);
const component=z.object({componentId:z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),snapshotId:hex,revision:hex,transform:z.tuple([row,row,row,row]),objectName:z.string(),sourceSha256:hex,counts:z.object({vertices:z.number().int(),edges:z.number().int(),faces:z.number().int()})}).strict();
export async function workspaceAssemblyPreview(raw:Record<string,unknown>){
 const {assemblyId}=z.object({assemblyId:hex}).strict().parse(raw),a=await workspaceAssemblyOpen({assemblyId}),manifest=z.object({schema:z.literal("geometry-workspace-assembly-v1"),name:z.string(),components:z.array(component).min(1).max(64)}).parse(a);
 const vertices:Mesh["vertices"]=[],edges:Mesh["edges"]=[],faces:Mesh["faces"]=[],components=[];
 let scaleLength:number|undefined;
 for(const c of manifest.components){
  const m=await workspaceOpen({snapshotId:c.snapshotId});
  if(m.revision!==c.revision||m.sourceSha256!==c.sourceSha256||m.objectName!==c.objectName||m.vertices.length!==c.counts.vertices||m.edges.length!==c.counts.edges||m.faces.length!==c.counts.faces)throw Error("Assembly component identity mismatch");
  if(scaleLength===undefined)scaleLength=m.units.scaleLength;
  if(m.units.scaleLength!==scaleLength)throw Error("Mixed source unit scales require explicit conversion before preview");
  if(vertices.length+m.vertices.length>4000||edges.length+m.edges.length>4000||faces.length+m.faces.length>4000)throw Error("Assembly preview exceeds interactive mesh budget");
  const t=c.transform,[x,y,z]=t,det=x[0]*(y[1]*z[2]-y[2]*z[1])-x[1]*(y[0]*z[2]-y[2]*z[0])+x[2]*(y[0]*z[1]-y[1]*z[0]);
  if(t[3].some((v,i)=>v!==(i===3?1:0))||!Number.isFinite(det)||Math.abs(det)<1e-9||t.flat().some(v=>Math.abs(v)>1e6))throw Error("Invalid assembly transform");
  const map=new Map<string,string>(),start={vertices:vertices.length,edges:edges.length,faces:faces.length};
  for(const v of m.vertices){const xyz=t.slice(0,3).map(r=>r[0]*v.xyz[0]+r[1]*v.xyz[1]+r[2]*v.xyz[2]+r[3]) as Vec;if(xyz.some(n=>!Number.isFinite(n)||Math.abs(n)>1e9))throw Error("Invalid transformed vertex");const id="v:"+vertices.length;map.set(v.id,id);vertices.push({id,xyz,locked:true})}
  for(const e of m.edges)edges.push({...e,id:"e:"+edges.length,vertices:e.vertices.map(v=>map.get(v)!) as [string,string],locked:true});
  for(const f of m.faces){const loop=f.vertices.map(v=>map.get(v)!);if(det<0)loop.reverse();faces.push({...f,id:"f:"+faces.length,vertices:loop})}
  components.push({componentId:c.componentId,objectName:m.objectName,snapshotId:c.snapshotId,revision:c.revision,transform:c.transform,start,counts:c.counts,mirrored:det<0});
 }
 return {schema:"geometry-review-v1",kind:"assembly",artifactId:assemblyId,objectName:manifest.name,vertices,edges,faces,components,scaleLength,writes:false,originalSceneModified:false,promoted:false};
}
