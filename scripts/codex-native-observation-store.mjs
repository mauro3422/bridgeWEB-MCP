// Separate native audit store; never aggregate together with exec observations.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {observationPaths,readObservationEpoch,beginCodexObservation,projectCodexObservation} from "./codex-observation-store.mjs";
const count=x=>Number.isSafeInteger(x)&&x>=0;
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9._:-]{6,128}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const iso=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const statuses=["verified","blocked-before-turn","cancelled","unavailable","evidence-gate-failed"];
export function nativeObservationPaths(){
 const p=observationPaths();return {db:path.join(path.dirname(p.db),"codex-native-audits.sqlite"),epoch:p.epoch};
}
export function beginNativeObservation({profile,traceId=null,paths=nativeObservationPaths()}){
 if(!["mssr","blender","bambu"].includes(profile))throw Error("Invalid native profile");
 return beginCodexObservation({profile,traceId,paths});
}
export function projectNativeObservation(meta,result,endedAt=new Date().toISOString()){
 if(!uuid(meta.runId)||!["mssr","blender","bambu"].includes(meta.profile)||typeof meta.epoch!=="string"||!/^[A-Za-z0-9._:-]{6,160}$/.test(meta.epoch)||!iso(meta.startedAt)||!iso(endedAt)||endedAt<meta.startedAt||(meta.traceId!==null&&!ident(meta.traceId)))throw Error("Invalid native observation identity");
 if(result?.schema!=="codex-native-audit-v1"||result.transport!=="app-server"||result.historyMode!=="persistent"||result.profile!==meta.profile||!statuses.includes(result.status)||result.learningInfluence!==false||![0,1].includes(result.turnStartRequests)||typeof result.requiredTool!=="string"||! /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(result.requiredTool)||result.requiredTool.length>200)throw Error("Invalid native audit result");
 const verified=result.status==="verified",r=result.readiness,c=result.cleanup,l=result.finalLedger;
 const [serverName,toolName]=result.requiredTool.split("/");
 const nativeThreadId=uuid(result.threadId)?result.threadId:null;
 const cleanup={processExited:c?.processExited===true,forced:c?.forced===true,exitCode:count(c?.exitCode)?c.exitCode:null,interrupt:["not-needed","unavailable","unconfirmed","acknowledged"].includes(c?.interrupt)?c.interrupt:null,...(count(c?.graceMs)&&c.graceMs>=1&&c.graceMs<=30000?{graceMs:c.graceMs}:{}),...(count(c?.elapsedMs)?{elapsedMs:c.elapsedMs}:{}),...(typeof c?.stdioClosed==="boolean"?{stdioClosed:c.stdioClosed}:{}),...(count(c?.drainMs)?{drainMs:c.drainMs}:{})};
 const phaseKeys=["startup","turn","verification","cleanup"];
 let stderrPhases;
 if(result.stderrPhases!==undefined){
  if(!result.stderrPhases||!phaseKeys.every(k=>count(result.stderrPhases[k]))||!count(result.stderrBytes)||phaseKeys.reduce((n,k)=>n+result.stderrPhases[k],0)!==result.stderrBytes||typeof c?.stdioClosed!=="boolean"||!count(c?.drainMs))throw Error("Invalid native IO diagnostics");
  stderrPhases=Object.fromEntries(phaseKeys.map(k=>[k,result.stderrPhases[k]]));
 }
 const rpcMethods=["initialize","thread/start","mcpServerStatus/list","turn/start","thread/read","turn/interrupt"];
 let rpcTimings;
 if(result.rpcTimings!==undefined){
  if(!Array.isArray(result.rpcTimings)||result.rpcTimings.length>12||result.rpcTimings.some(x=>!x||!rpcMethods.includes(x.method)||!["completed","timeout","rpc-error","aborted"].includes(x.outcome)||!count(x.elapsedMs)||!count(x.timeoutMs)||x.timeoutMs<1||x.timeoutMs>60000))throw Error("Invalid native RPC diagnostics");
  rpcTimings=result.rpcTimings.map(({method,outcome,elapsedMs,timeoutMs})=>({method,outcome,elapsedMs,timeoutMs}));
 }
 const readiness=r?{ready:r.ready===true,toolCount:count(r.toolCount)?r.toolCount:null,elapsedMs:count(r.elapsedMs)?r.elapsedMs:null}:null;
 const ledger=l?.coverage==="full-ledger-reconciled"&&count(l.ledgerCount)&&l.ledgerCount<=128&&count(l.observedCount)&&l.observedCount<=l.ledgerCount&&l.actionCount===1?{coverage:"full-ledger-reconciled",ledgerCount:l.ledgerCount,observedCount:l.observedCount,actionCount:1}:{coverage:"unverified"};
 // Reuse the established semantic receipt validator only for the nested receipt.
 // Usage without a complete nested receipt is unknown, not zero.
 const evidence=result.receipt?projectCodexObservation(meta,result.receipt,endedAt):null;
 if(verified&&(!nativeThreadId||result.sameThread!==true||result.turnThreadId!==nativeThreadId||!uuid(result.turnId)||result.turnStartRequests!==1||result.model!=="gpt-6-luna"||result.sandbox!=="dangerFullAccess"||result.cwdMatched!==true||r?.threadId!==nativeThreadId||r?.serverName!==serverName||r?.toolName!==toolName||r?.serverCount!==1||r?.runtimeStatus!=="connected"||r?.requiredPresent!==true||r?.toolsError!==false||r?.paginated!==false||!readiness?.ready||!cleanup.processExited||cleanup.forced||cleanup.stdioClosed===false||cleanup.exitCode!==0||c?.signal!==null||ledger.coverage!=="full-ledger-reconciled"||!evidence?.gatePassed||!evidence.usageCoverage||evidence.assertionGate!==true||evidence.nativeThreadId!==nativeThreadId||evidence.requiredTool!==result.requiredTool||evidence.completedTurns!==1||evidence.mcpCallsCompleted!==1||result.receipt.commandCallsCompleted!==0||result.receipt.resultChecksPassed!==result.receipt.expectedResultChecks))throw Error("Contradictory native success evidence");
 if(result.status==="blocked-before-turn"&&(result.turnStartRequests!==0||r?.ready!==false))throw Error("Contradictory native readiness block");
 const usageCovered=!!evidence?.usageCoverage;
 return {schema:"codex-native-observation-v1",transport:"app-server",historyMode:"persistent",runId:meta.runId,epoch:meta.epoch,traceId:meta.traceId,profile:meta.profile,startedAt:meta.startedAt,endedAt,requiredTool:result.requiredTool,status:result.status,verified,nativeThreadId,turnStartRequests:result.turnStartRequests,readiness,ledger,cleanup,...(stderrPhases?{stderrPhases}:{}),...(rpcTimings?{rpcTimings}:{}),usageCovered,
 inputTokens:usageCovered?evidence.inputTokens:null,cachedTokens:usageCovered?evidence.cachedInputTokens:null,uncachedTokens:usageCovered?evidence.uncachedInputTokens:null,outputTokens:usageCovered?evidence.outputTokens:null,
 resultChecksPassed:count(result.receipt?.resultChecksPassed)&&result.receipt.resultChecksPassed<=32?result.receipt.resultChecksPassed:null,
 cancellationSignal:["SIGINT","SIGTERM"].includes(result.cancellationSignal)?result.cancellationSignal:null,
 finalTurnStatus:["interrupted","completed","failed","inProgress"].includes(result.finalTurnStatus)?result.finalTurnStatus:null,learningInfluence:false};
}
export function recordNativeObservation(meta,result,{paths=nativeObservationPaths(),endedAt=new Date().toISOString()}={}){
 const row=projectNativeObservation(meta,result,endedAt),payload=JSON.stringify(row),hash=createHash("sha256").update(payload).digest("hex");
 fs.mkdirSync(path.dirname(paths.db),{recursive:true});
 const db=new DatabaseSync(paths.db);
 try{
  db.exec("PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS native_audits (run_id TEXT PRIMARY KEY, epoch TEXT NOT NULL, ended_at TEXT NOT NULL, trace_id TEXT, profile TEXT NOT NULL, status TEXT NOT NULL, usage_covered INTEGER NOT NULL, input_tokens INTEGER, cached_tokens INTEGER, uncached_tokens INTEGER, output_tokens INTEGER, payload_hash TEXT NOT NULL, payload TEXT NOT NULL); CREATE INDEX IF NOT EXISTS native_epoch_time ON native_audits(epoch,ended_at); CREATE INDEX IF NOT EXISTS native_trace_time ON native_audits(trace_id,ended_at);");
  db.prepare("INSERT OR IGNORE INTO native_audits VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").run(row.runId,row.epoch,row.endedAt,row.traceId,row.profile,row.status,Number(row.usageCovered),row.inputTokens,row.cachedTokens,row.uncachedTokens,row.outputTokens,hash,payload);
  if(db.prepare("SELECT payload_hash FROM native_audits WHERE run_id=?").get(row.runId)?.payload_hash!==hash)throw Error("Native observation identity collision");
  return {recorded:true,runId:row.runId,epoch:row.epoch,traceId:row.traceId,transport:"app-server"};
 }finally{db.close()}
}
export function queryNativeObservations({paths=nativeObservationPaths(),scope="active",days=30,limit=12,traceId=null,now=new Date().toISOString()}={}){
 if(!["active","all"].includes(scope)||!count(days)||days<1||days>365||!count(limit)||limit<1||limit>100||(traceId!==null&&!ident(traceId))||!iso(now))throw Error("Invalid native observation query");
 const epoch=readObservationEpoch(paths),base={schema:"codex-native-observation-summary-v1",transport:"app-server",historyMode:"persistent",scope,epoch:epoch?.epoch??null,days,traceId,learningInfluence:false,usageSemantics:"Observed cumulative turn usage only when covered; not comparable to exec totals or billing."};
 if(scope==="active"&&!epoch)return {...base,status:"epoch-unavailable",totals:null,groups:[],recent:[]};
 if(!fs.existsSync(paths.db))return {...base,status:"no-store",totals:null,groups:[],recent:[]};
 const clauses=["ended_at>=?","ended_at<=?"],args=[new Date(Date.parse(now)-days*86400000).toISOString(),now];
 if(scope==="active"){clauses.push("epoch=?");args.push(epoch.epoch)}
 if(traceId){clauses.push("trace_id=?");args.push(traceId)}
 const where=clauses.join(" AND "),agg="COUNT(*) AS runs, SUM(CASE WHEN status='verified' THEN 1 ELSE 0 END) AS verified, SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) AS cancelled, SUM(CASE WHEN status='blocked-before-turn' THEN 1 ELSE 0 END) AS blocked, SUM(usage_covered) AS usageCovered, SUM(input_tokens) AS inputTokens, SUM(cached_tokens) AS cachedTokens, SUM(uncached_tokens) AS uncachedTokens, SUM(output_tokens) AS outputTokens";
 const db=new DatabaseSync(paths.db,{readOnly:true});
 try{
  db.exec("PRAGMA busy_timeout=1000; BEGIN");
  const totals=db.prepare("SELECT "+agg+" FROM native_audits WHERE "+where).get(...args);
  for(const key of ["verified","cancelled","blocked","usageCovered"])totals[key]??=0;
  totals.other=totals.runs-totals.verified-totals.cancelled-totals.blocked;
  const groups=db.prepare("SELECT profile,"+agg+" FROM native_audits WHERE "+where+" GROUP BY profile ORDER BY profile").all(...args);
  const recent=db.prepare("SELECT payload,payload_hash FROM native_audits WHERE "+where+" ORDER BY ended_at DESC,run_id LIMIT ?").all(...args,limit).map(r=>{if(createHash("sha256").update(r.payload).digest("hex")!==r.payload_hash)throw Error("Native observation integrity mismatch");return JSON.parse(r.payload)});
  db.exec("COMMIT");return {...base,status:"ready",totals,groups,recent};
 }finally{db.close()}
}
