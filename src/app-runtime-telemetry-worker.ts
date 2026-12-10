import { createRequire } from "node:module";
type Row=Record<string,unknown>;
type Db={exec(sql:string):void;prepare(sql:string):{all(...args:unknown[]):Row[];iterate(...args:unknown[]):Iterable<Row>};close():void};
const {DatabaseSync}=createRequire(import.meta.url)("node:sqlite") as {DatabaseSync:new(path:string,opts:{readOnly:boolean})=>Db};
import { parentPort, workerData } from "node:worker_threads";
import { z } from "zod";
const input=z.object({sqlitePath:z.string().min(1).max(32768),epoch:z.string().min(1).max(256),baseline:z.string().datetime()}).strict();
export function compactTelemetry(raw:unknown){
 const {sqlitePath,epoch,baseline}=input.parse(raw);
 const db=new DatabaseSync(sqlitePath,{readOnly:true});
 const filter="tool NOT LIKE '__test_%' AND tool <> 'metrics_regression' AND observability_epoch = ? AND started_at >= ?";
 const args=[epoch,baseline];
 try{
  db.exec("PRAGMA busy_timeout=100; PRAGMA query_only=ON; BEGIN DEFERRED;");
  // One read-only streaming pass. Keep only bounded aggregates, never raw rows.
  type Totals={calls:number;errors:number;sum:number;eligible:number;traced:number};
  const tools=new Map<string,Totals>(),surfaces=new Map<string,Totals>(),chains=new Map<string,{caller:string;substantive:boolean;hook:boolean}>();
  function take(map:Map<string,Totals>,key:string,limit:number){
   let v=map.get(key);if(!v){if(map.size>=limit)throw Error("Aggregate cardinality limit");v={calls:0,errors:0,sum:0,eligible:0,traced:0};map.set(key,v)}return v;
  }
  const round=(v:number)=>Math.round(v*100)/100;
  let scanned=0;
  for(const row of db.prepare(`SELECT tool,COALESCE(caller,'other') AS caller,ok,duration_ms,trace_id,mssr_eligible,routing_status,session_key,task_key,project,workflow_key FROM tool_calls NOT INDEXED WHERE ${filter}`).iterate(...args)){
   if(++scanned>2000000)throw Error("Aggregate row limit");
   const tool=String(row.tool),caller=String(row.caller),duration=Number(row.duration_ms??0),eligible=Number(row.mssr_eligible??0)===1,traced=row.trace_id!==null;
   if(!Number.isFinite(duration)||duration<0)throw Error("Invalid duration");
   for(const v of [take(tools,tool,4096),take(surfaces,caller,32)]){v.calls++;v.errors+=Number(row.ok===0);v.sum+=duration;v.eligible+=Number(eligible);v.traced+=Number(eligible&&traced)}
   const hook=row.routing_status==="bootstrap";
   if(eligible||hook){
    const chain=typeof row.trace_id==="string"&&row.trace_id!==""?"trace:"+row.trace_id:["unrouted",caller,row.session_key??"unknown",row.task_key??"unknown",row.project??"unknown",row.workflow_key??"unscoped"].join("\u0000");
    const key=JSON.stringify([caller,chain]);let flags=chains.get(key);
    if(!flags){if(chains.size>=200000)throw Error("Chain limit");flags={caller,substantive:false,hook:false};chains.set(key,flags)}
    flags.substantive||=eligible;flags.hook||=hook;
   }
  }
  const routeCounts=new Map<string,{total:number;routed:number}>();
  for(const c of chains.values()){if(!c.substantive)continue;const v=routeCounts.get(c.caller)??{total:0,routed:0};v.total++;v.routed+=Number(c.hook);routeCounts.set(c.caller,v)}
  db.exec("COMMIT");
  const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
  return {summary:[...tools].sort((a,b)=>b[1].calls-a[1].calls||cmp(a[0],b[0])).slice(0,8).map(([tool,v])=>({tool,calls:v.calls,error_calls:v.errors,avg_duration_ms:round(v.sum/v.calls)})),surfaces:[...surfaces].sort((a,b)=>b[1].calls-a[1].calls||cmp(a[0],b[0])).map(([caller,v])=>{const c=routeCounts.get(caller);return {caller,calls:v.calls,error_calls:v.errors,mssr_trace_coverage:v.eligible?round(100*v.traced/v.eligible):null,mssr_routed_chain_coverage:c?.total?round(100*c.routed/c.total):null}})};
 }catch(e){try{db.exec("ROLLBACK")}catch{}throw e}finally{db.close()}
}
if(parentPort){try{parentPort.postMessage({ok:true,value:compactTelemetry(workerData)})}catch{parentPort.postMessage({ok:false,error:"Compact telemetry unavailable"})}}
