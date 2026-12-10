import { open } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { parseManifest, BUILTIN_V2 } from "./app-runtime-v2-schema.js";
import { liveDashboardAdapter } from "./app-runtime-telemetry.js";
import { recoverLastGood } from "./app-runtime-recovery.js";
export const APP_RUNTIME_V2_URI="ui://mauroprime/app-runtime/v2.html";
export const APP_RUNTIME_V2_OPEN="app_runtime_v2_open";
export const APP_RUNTIME_V2_READ="app_runtime_v2_read";
const MAX=128*1024;
const id=z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
export function parseAppManifest(bytes:Uint8Array){
 const value=parseManifest(bytes);
 const canonical=JSON.stringify(value);
 if(Buffer.byteLength(canonical)>MAX)throw Error("Canonical manifest limit");
 return {revision:createHash("sha256").update(canonical).digest("hex"),value};
}
export function createDynamicAppRegistryV2(filename:string,telemetry=liveDashboardAdapter){
 let current=parseAppManifest(Buffer.from(BUILTIN_V2)),source:"builtin"|"local"="builtin",status:"ready"|"missing"|"invalid"="missing";
 let loading:Promise<void>|undefined;
 async function reload(){
  let h:Awaited<ReturnType<typeof open>>|undefined;
  try{
   h=await open(filename,"r");const info=await h.stat();
   if(!info.isFile()||info.size>MAX)throw Error("Manifest limit");
   const b=Buffer.alloc(MAX+1);let used=0;
   while(used<b.length){const r=await h.read(b,used,b.length-used,used);if(!r.bytesRead)break;used+=r.bytesRead}
   const next=parseAppManifest(b.subarray(0,used));current=next;source="local";status="ready";
  }catch(e){status=(e as NodeJS.ErrnoException).code==="ENOENT"?"missing":"invalid";if(source==="builtin"){const recovered=await recoverLastGood(filename,parseAppManifest);if(recovered){current=recovered;source="local"}}}finally{await h?.close()}
 }
 async function read(raw:unknown){
  const args=z.object({appId:id.optional()}).strict().parse(raw);
  if(!loading)loading=reload().finally(()=>{loading=undefined});
  await loading;
  const selected=args.appId?current.value.apps.find(a=>a.id===args.appId):current.value.apps[0];
  if(!selected)throw Error("Unknown v2 app ID");
  const snapshot=current, origin=source, validity=status;
  const result={schema:"mauroprime-app-runtime-v2",revision:snapshot.revision,source:origin,status:validity,app:structuredClone(selected),apps:snapshot.value.apps.map(({id,title})=>({id,title})),writes:false};
  if(selected.id!=="bridge-dashboard"||origin!=="local"||validity!=="ready")return result;
  const sample=await telemetry.read(selected);
  // Effective data revision is distinct from the durable publication CAS revision.
  const effective=createHash("sha256").update(JSON.stringify({manifestRevision:snapshot.revision,app:sample.app})).digest("hex");
  return {...result,revision:effective,manifestRevision:snapshot.revision,app:sample.app,telemetryState:sample.state};
 }
 return {read};
}
const registry=createDynamicAppRegistryV2(path.resolve(process.env.BRIDGE_APP_RUNTIME_V2_MANIFEST||path.join(process.cwd(),".mssr","runtime","app-runtime-v2","manifest.json")));
export const appRuntimeV2Read=(args:unknown)=>registry.read(args);
