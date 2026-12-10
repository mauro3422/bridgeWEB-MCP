import { open } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { recoverLastGood } from "./app-runtime-recovery.js";

export const APP_RUNTIME_URI="ui://mauroprime/app-runtime/v1.html";
export const APP_RUNTIME_OPEN="app_runtime_open";
export const APP_RUNTIME_READ="app_runtime_read";
const MAX_BYTES=128*1024;
const id=z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const short=z.string().min(1).max(120);
const plain=z.string().max(1200);
const component=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("text"),title:short,text:plain}).strict(),
 z.object({kind:z.literal("metric"),title:short,value:z.string().min(1).max(80),detail:z.string().max(240).optional()}).strict(),
 z.object({kind:z.literal("progress"),title:short,value:z.number().finite().min(0).max(100),detail:z.string().max(240).optional()}).strict(),
 z.object({kind:z.literal("rows"),title:short,rows:z.array(z.object({label:short,value:z.string().max(240)}).strict()).min(1).max(20)}).strict()
]);
const app=z.object({id,title:short,description:z.string().max(240),components:z.array(component).min(1).max(16)}).strict();
const manifest=z.object({schema:z.literal("mauroprime-app-manifest-v1"),apps:z.array(app).min(1).max(12)}).strict().superRefine((v,c)=>{
 if(new Set(v.apps.map(a=>a.id)).size!==v.apps.length)c.addIssue({code:z.ZodIssueCode.custom,message:"Duplicate app ID"});
});
type Manifest=z.infer<typeof manifest>;
const fallback:Manifest={schema:"mauroprime-app-manifest-v1",apps:[{id:"runtime-demo",title:"App Runtime",description:"Panel declarativo de prueba. Datos de ejemplo, no métricas reales.",components:[{kind:"metric",title:"Contrato",value:"v1",detail:"URI estable"},{kind:"text",title:"Recarga dinámica",text:"Este panel puede cambiar sin reiniciar el Bridge."},{kind:"progress",title:"Ejemplo de progreso",value:25,detail:"Dato sintético"}]}]};
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
function snapshot(value:Manifest){const bytes=JSON.stringify(value);return {revision:hash(bytes),value};}
export function parseAppManifest(bytes:Uint8Array){if(bytes.byteLength>MAX_BYTES)throw Error("Manifest size");return snapshot(manifest.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))))}
type Snapshot=ReturnType<typeof snapshot>;
export function createDynamicAppRegistry(filename:string){
 let current:Snapshot=snapshot(fallback);
 let source:"builtin"|"local"="builtin";
 let status:"ready"|"missing"|"invalid"="ready";
 let chain:Promise<unknown>=Promise.resolve();
 async function load(){
  // Fixed operator-configured path, never received from a tool caller.
  let handle:Awaited<ReturnType<typeof open>>|undefined;
  try{
   handle=await open(filename,"r");
   const info=await handle.stat();
   if(!info.isFile()||info.size>MAX_BYTES)throw Error("Manifest size/type");
   const buffer=Buffer.alloc(MAX_BYTES+1);
   let used=0;
   while(used<buffer.length){const r=await handle.read(buffer,used,buffer.length-used,used);if(!r.bytesRead)break;used+=r.bytesRead}
   if(used>MAX_BYTES)throw Error("Manifest size");
   const candidate=parseAppManifest(buffer.subarray(0,used));
   // Replace the entire validated snapshot, never merge partially.
   current=candidate;source="local";status="ready";
  }catch(e){
   status=(e as NodeJS.ErrnoException).code==="ENOENT"?"missing":"invalid";
   if(source==="builtin"){const recovered=await recoverLastGood(filename,parseAppManifest);if(recovered){current=recovered;source="local"}}
  }finally{await handle?.close()}
 }
 function read(raw:unknown){
  const args=z.object({appId:id.optional()}).strict().parse(raw);
  const job=chain.then(async()=>{
   await load();
   const selected=args.appId?current.value.apps.find(a=>a.id===args.appId):current.value.apps[0];
   if(!selected)throw Error("Unknown dynamic app ID");
   // Copies prevent consumers from mutating the retained snapshot.
   return {schema:"mauroprime-app-runtime-v1",revision:current.revision,source,status,app:structuredClone(selected),apps:current.value.apps.map(({id,title})=>({id,title})),writes:false};
  });
  chain=job.catch(()=>{});return job;
 }
 return {read};
}
const registry=createDynamicAppRegistry(path.resolve(process.env.BRIDGE_APP_RUNTIME_MANIFEST||path.join(process.cwd(),".mssr","runtime","app-runtime","manifest.json")));
export const appRuntimeRead=(args:unknown)=>registry.read(args);
export const appRuntimeInputSchema={type:"object",additionalProperties:false,properties:{appId:{type:"string",pattern:"^[a-z][a-z0-9-]{0,39}$"}}};
