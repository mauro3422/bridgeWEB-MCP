import fs from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {publish,status} from "./publish.mjs";
const BASE="http://127.0.0.1:3001",ID="bridge-dashboard",MAX=2*1024*1024;
const n=(v)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>1e12)throw Error("Invalid metric");return v};
const count=(v)=>{v=n(v);if(!Number.isInteger(v))throw Error("Invalid count");return v};
const pct=(v)=>{v=n(v);if(v>100)throw Error("Invalid percentage");return v};
const fmt=v=>new Intl.NumberFormat("es-AR",{maximumFractionDigits:2}).format(v);
const label=v=>{if(typeof v!=="string"||v.length<1||v.length>120)throw Error("Invalid label");return v};
const allowedSurfaces=new Set(["chatgpt-web","codex-local","opencode-local","other"]);
async function readJson(route){
 if(!["/status","/api/metrics/summary?scope=active&limit=8"].includes(route))throw Error("Route denied");
 const r=await fetch(BASE+route,{signal:AbortSignal.timeout(15000),redirect:"error"});
 if(!r.ok||!r.body)throw Error("Bridge query failed "+r.status);
 const reader=r.body.getReader(),chunks=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>MAX)throw Error("Response limit");chunks.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export function projectDashboard(before,metrics,after,observedAt){
 if(before.ready!==true||after.ready!==true||typeof before.runtimeBootId!=="string"||before.runtimeBootId!==after.runtimeBootId||before.runtimeBootId!==metrics.runtime?.bootId||before.pid!==after.pid||before.pid!==metrics.runtime?.pid)throw Error("Runtime identity changed");
 if(metrics.enabled!==true||metrics.sqliteAvailable!==true||metrics.scope!=="active"||!Array.isArray(metrics.surfaces)||!metrics.surfaces.length||metrics.surfaces.length>4||!Array.isArray(metrics.summary)||!metrics.summary.length||metrics.summary.length>8)throw Error("Missing active telemetry");
 const surfaces=metrics.surfaces.map(s=>{if(!allowedSurfaces.has(s.caller))throw Error("Unknown surface");const calls=count(s.calls),errors=count(s.error_calls);if(errors>calls)throw Error("Invalid errors");return {caller:s.caller,calls,errors,coverage:pct(s.mssr_trace_coverage),routing:pct(s.mssr_routed_chain_coverage)}});
 if(new Set(surfaces.map(s=>s.caller)).size!==surfaces.length)throw Error("Duplicate surface");
 const total=surfaces.reduce((a,s)=>a+s.calls,0),errors=surfaces.reduce((a,s)=>a+s.errors,0);
 if(!total)throw Error("No active calls");
 const top=metrics.summary.map(s=>({tool:label(s.tool),calls:count(s.calls),errors:count(s.error_calls),ms:n(s.avg_duration_ms)}));
 const p=metrics.persistence;if(!p||typeof p.workerActive!=="boolean")throw Error("Missing persistence state");
 const pending=count(p.pending),failed=count(p.failed),dropped=count(p.dropped);
 if(typeof observedAt!=="string"||!Number.isFinite(Date.parse(observedAt)))throw Error("Invalid timestamp");
 return {id:ID,title:"Bridge · Telemetría",description:"Snapshot real · alcance activo · "+observedAt+" · actualización por publicación, no streaming",components:[
 {id:"calls",kind:"metric",title:"Llamadas registradas",value:fmt(total),detail:"Suma de superficies del período activo"},
 {id:"errors",kind:"metric",title:"Llamadas con error",value:fmt(errors),detail:fmt(errors/total*100)+" % de llamadas; no equivale a fallos del servidor"},
 {id:"success",kind:"progress",title:"Llamadas sin error",value:Math.round((total-errors)/total*10000)/100,detail:"Período activo"},
 {id:"services",kind:"status",title:"Estado al capturar",items:[{label:"HTTP",state:"ready"},{label:"SQLite",state:"ready"},{label:"Worker de persistencia",state:p.workerActive?"ready":"unknown"},{label:"Cola",state:pending?"pending":"ready",detail:fmt(pending)+" pendientes"},{label:"Fallos de persistencia",state:failed||dropped?"failed":"ready",detail:fmt(failed)+" fallidos · "+fmt(dropped)+" descartados (runtime)"}]},
 {id:"top-tools",kind:"chart",title:"Herramientas con más llamadas (top 8)",style:"bar",unit:"llamadas",points:top.map(x=>({label:x.tool,value:x.calls}))},
 {id:"surfaces",kind:"table",title:"Cobertura MSSR por superficie",columns:[{key:"surface",label:"Superficie"},{key:"calls",label:"Llamadas"},{key:"errors",label:"Errores"},{key:"trace",label:"Trazas (%)"},{key:"route",label:"Cadenas ruteadas (%)"}],rows:surfaces.map(s=>({surface:s.caller,calls:s.calls,errors:s.errors,trace:s.coverage,route:s.routing}))},
 {id:"tools",kind:"table",title:"Herramientas más utilizadas",columns:[{key:"tool",label:"Herramienta"},{key:"calls",label:"Llamadas"},{key:"errors",label:"Errores"},{key:"ms",label:"Promedio (ms)"}],rows:top},
 {id:"scope",kind:"rows",title:"Origen y vigencia",rows:[{label:"Capturado",value:observedAt},{label:"Desde",value:label(metrics.observability?.baselineAt)},{label:"Alcance",value:"active (histórico desde epoch, no sólo hoy)"},{label:"Actualización",value:"Snapshot; publicar nuevamente para actualizar"}]}
 ]};
}
async function main(){
 const expected=process.argv[2];if(expected!=="absent"&&!/^[a-f0-9]{64}$/.test(expected||""))throw Error("Usage: node dashboard-snapshot.mjs <expected revision|absent>");
 const root=process.cwd(),filename=path.resolve(process.env.BRIDGE_APP_RUNTIME_V2_MANIFEST||path.join(root,".mssr/runtime/app-runtime-v2/manifest.json"));
 const {parseAppManifest:parse}=await import(pathToFileURL(path.join(root,"dist/app-runtime-v2.js")).href);
 const current=await status({filename,parse});if(current.revision!==expected)throw Error("Revision conflict before sampling");
 const manifest=expected==="absent"?parse(await fs.readFile(new URL("./d4/manifest.example.json",import.meta.url))).value:parse(await fs.readFile(filename)).value;
 const before=await readJson("/status"),metrics=await readJson("/api/metrics/summary?scope=active&limit=8"),after=await readJson("/status");
 const app=projectDashboard(before,metrics,after,new Date().toISOString()),index=manifest.apps.findIndex(a=>a.id===ID);
 if(index>=0)manifest.apps[index]=app;else manifest.apps.push(app);
 const result=await publish({filename,parse,expected,candidate:Buffer.from(JSON.stringify(manifest))});
 console.log(JSON.stringify({publication:result,boot:after.runtimeBootId,appId:ID,components:app.components.length,apps:manifest.apps.map(a=>a.id)}));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1});
