import {z} from "zod";
import {Worker} from "node:worker_threads";
import {appSchema} from "./app-runtime-v2-schema.js";
const ID="bridge-dashboard",MAX=2*1024*1024,TTL=30000;
type App=z.infer<typeof appSchema>;
const count=z.number().int().min(0).max(1e12),number=z.number().finite().min(0).max(1e12),pct=z.number().min(0).max(100);
const state=z.object({ready:z.literal(true),pid:z.number().int().positive(),runtimeBootId:z.string().min(1)});
const metrics=z.object({enabled:z.literal(true),sqliteAvailable:z.literal(true),scope:z.literal("active"),runtime:z.object({pid:z.number().int().positive(),bootId:z.string().min(1)}),observability:z.object({baselineAt:z.string().datetime()}),persistence:z.object({workerActive:z.boolean(),pending:count,failed:count,dropped:count}),surfaces:z.array(z.object({caller:z.enum(["chatgpt-web","codex-local","opencode-local","other"]),calls:count,error_calls:count,mssr_trace_coverage:pct.nullable(),mssr_routed_chain_coverage:pct.nullable()})).min(1).max(4),summary:z.array(z.object({tool:z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/),calls:count,error_calls:count,avg_duration_ms:number})).min(1).max(8)});
const fmt=(v:number)=>new Intl.NumberFormat("es-AR",{maximumFractionDigits:2}).format(v);
export function projectLiveDashboard(beforeRaw:unknown,raw:unknown,afterRaw:unknown,observedAt:string,pid:number):App{
 const before=state.parse(beforeRaw),after=state.parse(afterRaw),m=metrics.parse(raw);
 if(before.pid!==pid||after.pid!==pid||m.runtime.pid!==pid||before.runtimeBootId!==after.runtimeBootId||before.runtimeBootId!==m.runtime.bootId)throw Error("Telemetry runtime changed");
 if(new Set(m.surfaces.map(x=>x.caller)).size!==m.surfaces.length||m.surfaces.some(x=>x.error_calls>x.calls)||m.summary.some(x=>x.error_calls>x.calls))throw Error("Invalid telemetry counts");
 const total=m.surfaces.reduce((a,s)=>a+s.calls,0),errors=m.surfaces.reduce((a,s)=>a+s.error_calls,0),p=m.persistence;
 if(!total)throw Error("No active telemetry");
 z.string().datetime().parse(observedAt);
 return appSchema.parse({id:ID,title:"Bridge · Telemetría",description:"Datos consultados · "+observedAt+" · alcance activo · caché de 30 s",components:[
 {id:"calls",kind:"metric",title:"Llamadas registradas",value:fmt(total),detail:"Suma de superficies del período activo"},
 {id:"errors",kind:"metric",title:"Llamadas con error",value:fmt(errors),detail:fmt(errors/total*100)+" %; no equivale a fallos del servidor"},
 {id:"success",kind:"progress",title:"Llamadas sin error",value:Math.round((total-errors)/total*10000)/100,detail:"Período activo"},
 {id:"services",kind:"status",title:"Estado al capturar",items:[{label:"HTTP",state:"ready"},{label:"SQLite",state:"ready"},{label:"Worker de persistencia",state:p.workerActive?"ready":"unknown"},{label:"Cola",state:p.pending?"pending":"ready",detail:fmt(p.pending)+" pendientes"},{label:"Fallos de persistencia",state:p.failed||p.dropped?"failed":"ready",detail:fmt(p.failed)+" fallidos · "+fmt(p.dropped)+" descartados (runtime)"}]},
 {id:"top-tools",kind:"chart",title:"Herramientas con más llamadas (top 8)",style:"bar",unit:"llamadas",points:m.summary.map(x=>({label:x.tool,value:x.calls}))},
 {id:"surfaces",kind:"table",title:"Cobertura MSSR por superficie",columns:[{key:"surface",label:"Superficie"},{key:"calls",label:"Llamadas"},{key:"errors",label:"Errores"},{key:"trace",label:"Trazas (%)"},{key:"route",label:"Cadenas ruteadas (%)"}],rows:m.surfaces.map(s=>({surface:s.caller,calls:s.calls,errors:s.error_calls,trace:s.mssr_trace_coverage,route:s.mssr_routed_chain_coverage}))},
 {id:"tools",kind:"table",title:"Herramientas más utilizadas",columns:[{key:"tool",label:"Herramienta"},{key:"calls",label:"Llamadas"},{key:"errors",label:"Errores"},{key:"ms",label:"Promedio (ms)"}],rows:m.summary.map(s=>({tool:s.tool,calls:s.calls,errors:s.error_calls,ms:s.avg_duration_ms}))},
 {id:"scope",kind:"rows",title:"Origen y vigencia",rows:[{label:"Capturado",value:observedAt},{label:"Desde",value:m.observability.baselineAt},{label:"Alcance",value:"active (desde epoch, no sólo hoy)"},{label:"Actualización",value:"SQLite persistido · caché 30 s · no streaming"}]}
 ]});
}
async function readJson(port:number,route:"/status"|"/api/metrics/status",signal:AbortSignal){
 const response=await fetch("http://127.0.0.1:"+port+route,{signal,redirect:"error"});
 if(!response.ok||!response.body)throw Error("Telemetry unavailable");
 const reader=response.body.getReader(),chunks:Buffer[]=[];let bytes=0;
 try{while(true){const r=await reader.read();if(r.done)break;bytes+=r.value.length;if(bytes>MAX)throw Error("Telemetry response limit");chunks.push(Buffer.from(r.value))}}finally{await reader.cancel().catch(()=>{})}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))) as unknown;
}
const sourceSchema=z.object({enabled:z.literal(true),sqliteAvailable:z.literal(true),sqlitePath:z.string().min(1).max(32768),runtime:z.object({pid:z.number().int(),bootId:z.string()}),observability:z.object({activeEpoch:z.string().min(1),baselineAt:z.string().datetime()}),persistence:z.object({workerActive:z.boolean(),pending:count,failed:count,dropped:count})});
export function queryCompactTelemetry(config:{sqlitePath:string;epoch:string;baseline:string},signal:AbortSignal):Promise<{summary:unknown;surfaces:unknown}>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error("Telemetry deadline"));return}
  const worker=new Worker(new URL("./app-runtime-telemetry-worker.js",import.meta.url),{workerData:config,resourceLimits:{maxOldGenerationSizeMb:64,maxYoungGenerationSizeMb:16}});
  let settled=false;
  const finish=(error?:Error,value?:{summary:unknown;surfaces:unknown})=>{if(settled)return;settled=true;signal.removeEventListener("abort",abort);void worker.terminate().catch(()=>{});if(error)reject(error);else resolve(value!)};
  const abort=()=>finish(Error("Telemetry deadline"));
  signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();
  worker.once("error",()=>finish(Error("Telemetry worker failed")));
  worker.once("exit",()=>finish(Error("Telemetry worker exited")));
  worker.once("message",m=>m?.ok===true?finish(undefined,m.value):finish(Error("Telemetry worker unavailable")));
 });
}
async function load():Promise<App>{
 const port=Number(process.env.BRIDGE_MCP_HTTP_PORT||3001);if(!Number.isInteger(port)||port<1||port>65535)throw Error("Invalid HTTP port");
 const signal=AbortSignal.timeout(8000);
 const before=await readJson(port,"/status",signal),source=sourceSchema.parse(await readJson(port,"/api/metrics/status",signal));
 if(source.runtime.pid!==process.pid)throw Error("Unexpected runtime");
 const compact=await queryCompactTelemetry({sqlitePath:source.sqlitePath,epoch:source.observability.activeEpoch,baseline:source.observability.baselineAt},signal);
 const latest=sourceSchema.parse(await readJson(port,"/api/metrics/status",signal)),after=await readJson(port,"/status",signal);
 if(latest.runtime.bootId!==source.runtime.bootId||latest.observability.activeEpoch!==source.observability.activeEpoch||latest.observability.baselineAt!==source.observability.baselineAt||latest.sqlitePath!==source.sqlitePath)throw Error("Telemetry source changed");
 return projectLiveDashboard(before,{...latest,...compact,scope:"active"},after,new Date().toISOString(),process.pid);
}
type Sample={app:App;state:"fresh"|"cached"|"stale"|"snapshot"};
export function createTelemetryAdapter(loader:()=>Promise<App>=load,clock:()=>number=()=>performance.now(),ttl=TTL){
 let cached:App|undefined,until=0,retryAt=0,pending:Promise<void>|undefined;
 async function read(fallback:App):Promise<Sample>{
  const now=clock();
  if(cached&&now<until)return {app:structuredClone(cached),state:"cached"};
  if(now>=retryAt&&!pending){
   pending=(async()=>{try{const app=appSchema.parse(await Promise.resolve().then(loader));if(app.id!==ID)throw Error("Unexpected telemetry app");cached=app;until=clock()+ttl;retryAt=0}catch{retryAt=clock()+ttl}finally{pending=undefined}})();
  }
  const waited=!!pending;if(pending)await pending;
  if(cached&&clock()<until)return {app:structuredClone(cached),state:waited?"fresh":"cached"};
  const app=structuredClone(cached??fallback);
  // Visible fallback even on the immutable legacy V2 renderer; never change capture timestamp.
  app.description=("Datos no actualizados · "+app.description).slice(0,240);
  if(!app.components.some(x=>x.id==="refresh-status")&&app.components.length<16)app.components.push({id:"refresh-status",kind:"text",title:"Actualización no disponible",text:"Se conserva la última captura disponible. Reintento permitido después de 30 s."});
  return {app,state:cached?"stale":"snapshot"};
 }
 return {read};
}
export const liveDashboardAdapter=createTelemetryAdapter();
