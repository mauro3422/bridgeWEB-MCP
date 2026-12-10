import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { validateCohort } from "./codex-observation-cohorts.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
export function observationPaths() {
  const dir=path.resolve(process.env.BRIDGE_MCP_METRICS_DIR || path.join(root,"data"));
  return {db:path.join(dir,"codex-observations.sqlite"),epoch:path.resolve(process.env.BRIDGE_MCP_MSSR_STATE || path.join(dir,"mssr-observability-state.json"))};
}
const ident=(v,max=128)=>typeof v==="string"&&v.length<=max&&/^[A-Za-z0-9._:-]{6,}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const iso=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const profileNames=new Set(["mssr","blender","bambu","general"]);
export function readObservationEpoch(paths=observationPaths()) {
  try {
    const s=JSON.parse(fs.readFileSync(paths.epoch,"utf8"));
    if(s.schemaVersion===1&&ident(s.activeEpoch,160)&&iso(s.baselineAt)&&s.legacyScope==="preserved")return {epoch:s.activeEpoch,baselineAt:s.baselineAt};
  } catch {}
  return null;
}
export function beginCodexObservation({profile,traceId=null,paths=observationPaths()}){
  if(!profileNames.has(profile)||(traceId!==null&&!ident(traceId)))throw Error("Invalid observation metadata");
  const epoch=readObservationEpoch(paths);
  if(!epoch)throw Error("MSSR observation epoch unavailable; recording not started");
  return {runId:randomUUID(),profile,traceId,epoch:epoch.epoch,startedAt:new Date().toISOString()};
}
const fields=["completedTurns","turnsWithUsage","turnFailures","inputTokens","cachedInputTokens","uncachedInputTokens","outputTokens","mcpCallsCompleted","mcpCallsFailed","requiredToolCompleted","requiredToolFailed","commandOutputBytes","mcpResultBytes","stderrBytes","malformedLines","oversizedLines"];
export function projectCodexObservation(meta,receipt,endedAt=new Date().toISOString()){
  if(!ident(meta.runId)||!profileNames.has(meta.profile)||!ident(meta.epoch,160)||!iso(meta.startedAt)||!iso(endedAt)||endedAt<meta.startedAt||(meta.traceId!==null&&!ident(meta.traceId)))throw Error("Invalid observation identity");
  if(receipt?.schema!=="codex-scoped-evidence-v1"||typeof receipt.gatePassed!=="boolean"||typeof receipt.complete!=="boolean"||typeof receipt.usageCoverage!=="boolean"||fields.some(k=>!count(receipt[k]))||receipt.cachedInputTokens+receipt.uncachedInputTokens!==receipt.inputTokens||receipt.turnsWithUsage>receipt.completedTurns||receipt.requiredToolCompleted>receipt.mcpCallsCompleted||receipt.requiredToolFailed>receipt.mcpCallsFailed||receipt.usageCoverage!==(receipt.completedTurns>0&&receipt.turnsWithUsage===receipt.completedTurns))throw Error("Invalid scoped evidence counters");
  const timing=receipt.inventoryTiming;
  if(timing!==undefined&&(!timing||!count(timing.baseMs)||!count(timing.effectiveMs)||!Number.isSafeInteger(timing.timeoutMs)||timing.timeoutMs<1000||timing.timeoutMs>60000))throw Error("Invalid inventory timing");
  const inventoryTiming=timing===undefined?undefined:{baseMs:timing.baseMs,effectiveMs:timing.effectiveMs,timeoutMs:timing.timeoutMs};
  const threadStatus=receipt.threadIdentityStatus;
  const threadId=receipt.nativeThreadId;
  if(threadStatus!==undefined&&(!["observed","unavailable","conflict-or-invalid"].includes(threadStatus)||(threadStatus==="observed"?typeof threadId!=="string"||! /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(threadId):threadId!==null)))throw Error("Invalid native thread identity");
  const tool=receipt.requiredTool;
  if(tool!==null&&(typeof tool!=="string"||tool.length>200||!(/^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/).test(tool)))throw Error("Invalid required tool");
  const hasAssertions=Object.hasOwn(receipt,"assertionGate");
  if(hasAssertions&&(typeof receipt.assertionGate!=="boolean"||!count(receipt.expectedResultChecks)||receipt.expectedResultChecks<1||receipt.expectedResultChecks>32||!count(receipt.resultChecksPassed)||!count(receipt.argumentsMatched)||!count(receipt.resultMatched)||!count(receipt.commandCallsCompleted)))throw Error("Invalid assertion evidence");
  if(receipt.exitCode!==null&&(!Number.isSafeInteger(receipt.exitCode)||receipt.exitCode<0))throw Error("Invalid process exit");
  if(receipt.gatePassed&&(receipt.exitCode!==0||receipt.signal!==null||!receipt.complete||receipt.completedTurns===0||receipt.turnFailures>0||(tool!==null&&(receipt.requiredToolCompleted===0||receipt.requiredToolFailed>0))||(hasAssertions&&!receipt.assertionGate)))throw Error("Contradictory gate evidence");
  const cohort=meta.cohort===undefined?undefined:validateCohort(meta.cohort);
  if(cohort&&(receipt.expectedCallSpecSha256!==cohort.specSha256||!hasAssertions||tool===null||meta.profile==="general"))throw Error("Cohort requires matching strict call spec");
  const failure=receipt.gatePassed?null:receipt.exitCode!==0||receipt.signal!==null?"process-failure":!receipt.complete?"incomplete-evidence":receipt.turnFailures>0||receipt.completedTurns===0?"turn-failure":receipt.requiredToolFailed>0?"tool-failure":tool&&receipt.requiredToolCompleted===0?"required-call-missing":hasAssertions&&!receipt.assertionGate?"assertion-failure":"gate-failure";
  return {schema:"codex-observation-v1",runId:meta.runId,profile:meta.profile,traceId:meta.traceId,epoch:meta.epoch,startedAt:meta.startedAt,endedAt,modelRequested:"gpt-6-luna",requiredTool:tool,gatePassed:receipt.gatePassed,failure,usageCoverage:receipt.usageCoverage,assertionGate:hasAssertions?receipt.assertionGate:null,...(cohort?{cohort}:{}),...(threadStatus!==undefined?{nativeThreadId:threadId,threadIdentityStatus:threadStatus}:{}),...(inventoryTiming?{inventoryTiming}:{}),...Object.fromEntries(fields.map(k=>[k,receipt[k]]))};
}
export function recordCodexObservation(meta,receipt,{paths=observationPaths(),endedAt=new Date().toISOString()}={}){
  const row=projectCodexObservation(meta,receipt,endedAt);
  const payload=JSON.stringify(row),hash=createHash("sha256").update(payload).digest("hex");
  fs.mkdirSync(path.dirname(paths.db),{recursive:true});
  const db=new DatabaseSync(paths.db);
  try{
    db.exec("PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS codex_runs (run_id TEXT PRIMARY KEY, epoch TEXT NOT NULL, ended_at TEXT NOT NULL, profile TEXT NOT NULL, trace_id TEXT, required_tool TEXT, gate_passed INTEGER NOT NULL, failure TEXT, usage_coverage INTEGER NOT NULL, input_tokens INTEGER NOT NULL, cached_tokens INTEGER NOT NULL, uncached_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, command_bytes INTEGER NOT NULL, mcp_bytes INTEGER NOT NULL, payload_hash TEXT NOT NULL, payload TEXT NOT NULL); CREATE INDEX IF NOT EXISTS codex_epoch_time ON codex_runs(epoch,ended_at); CREATE INDEX IF NOT EXISTS codex_trace ON codex_runs(trace_id,ended_at);");
    db.prepare("INSERT OR IGNORE INTO codex_runs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(row.runId,row.epoch,row.endedAt,row.profile,row.traceId,row.requiredTool,Number(row.gatePassed),row.failure,Number(row.usageCoverage),row.inputTokens,row.cachedInputTokens,row.uncachedInputTokens,row.outputTokens,row.commandOutputBytes,row.mcpResultBytes,hash,payload);
    const persisted=db.prepare("SELECT payload_hash FROM codex_runs WHERE run_id=?").get(row.runId);
    if(persisted?.payload_hash!==hash)throw Error("Observation identity collision");
    return {recorded:true,runId:row.runId,epoch:row.epoch,traceId:row.traceId};
  }finally{db.close()}
}
export function queryCodexObservations({paths=observationPaths(),scope="active",days=30,limit=12,traceId=null,uncachedThreshold=null,now=new Date().toISOString()}={}){
  if(!["active","all"].includes(scope)||!count(days)||days<1||days>365||!count(limit)||limit<1||limit>100||(traceId!==null&&!ident(traceId))||(uncachedThreshold!==null&&(!count(uncachedThreshold)||uncachedThreshold<1))||!iso(now))throw Error("Invalid observation query");
  const epoch=readObservationEpoch(paths);
  const base={schema:"codex-observation-summary-v1",scope,epoch:epoch?.epoch??null,days,traceId,uncachedThreshold,learningInfluence:false,usageSemantics:"Observed cumulative turn usage; not billing or paired savings. Partial usage excluded from totals.",status:"ready"};
  if(scope==="active"&&!epoch)return {...base,status:"epoch-unavailable"};
  if(!fs.existsSync(paths.db))return {...base,status:"no-store",totals:null,groups:[],failures:[],recent:[]};
  const since=new Date(Date.parse(now)-days*86400000).toISOString(),clauses=["ended_at>=?","ended_at<=?"],args=[since,now];
  if(scope==="active"){clauses.push("epoch=?");args.push(epoch.epoch)}
  if(traceId){clauses.push("trace_id=?");args.push(traceId)}
  const where=clauses.join(" AND ");
  const aggregates="COUNT(*) AS runs, COALESCE(SUM(gate_passed),0) AS passed, COALESCE(SUM(1-gate_passed),0) AS failed, COALESCE(SUM(usage_coverage),0) AS usageCovered, COALESCE(SUM(CASE WHEN usage_coverage=1 THEN input_tokens ELSE 0 END),0) AS inputTokens, COALESCE(SUM(CASE WHEN usage_coverage=1 THEN cached_tokens ELSE 0 END),0) AS cachedTokens, COALESCE(SUM(CASE WHEN usage_coverage=1 THEN uncached_tokens ELSE 0 END),0) AS uncachedTokens, COALESCE(SUM(CASE WHEN usage_coverage=1 THEN output_tokens ELSE 0 END),0) AS outputTokens, COALESCE(SUM(command_bytes),0) AS commandBytes, COALESCE(SUM(mcp_bytes),0) AS mcpBytes";
  const db=new DatabaseSync(paths.db,{readOnly:true});
  try{
    db.exec("PRAGMA busy_timeout=1000; BEGIN");
    const totals=db.prepare("SELECT "+aggregates+" FROM codex_runs WHERE "+where).get(...args);
    const groupCount=db.prepare("SELECT COUNT(*) AS n FROM (SELECT profile,required_tool FROM codex_runs WHERE "+where+" GROUP BY profile,required_tool)").get(...args).n;
    const groups=db.prepare("SELECT profile,required_tool AS requiredTool,"+aggregates+" FROM codex_runs WHERE "+where+" GROUP BY profile,required_tool ORDER BY runs DESC,profile,required_tool LIMIT ?").all(...args,limit);
    const failures=db.prepare("SELECT failure,COUNT(*) AS runs FROM codex_runs WHERE "+where+" AND gate_passed=0 GROUP BY failure ORDER BY runs DESC,failure").all(...args);
    const recent=db.prepare("SELECT run_id AS runId,trace_id AS traceId,ended_at AS endedAt,profile,required_tool AS requiredTool,gate_passed AS gatePassed,failure,usage_coverage AS usageCoverage,uncached_tokens AS uncachedTokens FROM codex_runs WHERE "+where+" ORDER BY ended_at DESC,run_id LIMIT ?").all(...args,limit);
    const overThreshold=uncachedThreshold===null?null:db.prepare("SELECT COUNT(*) AS runs FROM codex_runs WHERE "+where+" AND usage_coverage=1 AND uncached_tokens>=?").get(...args,uncachedThreshold).runs;
    db.exec("COMMIT");
    return {...base,totals,groups,omittedGroups:groupCount-groups.length,failures,recent,overThreshold};
  }finally{db.close()}
}
