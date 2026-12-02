// Experimental sequential reuse evidence. No process pool, automatic resume, or authorization.
import {createHash} from "node:crypto";
import {bindNativeReadiness,assertNativeTurnReady} from "./codex-native-readiness.mjs";
import {nativeItemSignature,reconcileNativeLedger} from "./codex-native-ledger.mjs";
import {createCodexEvidence} from "./codex-scoped-evidence.mjs";
import {projectCapabilityResult} from "./codex-native-result-projection.mjs";
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const key=x=>typeof x==="string"&&/^[A-Za-z0-9._:-]{1,120}$/.test(x);
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const canonical=x=>Array.isArray(x)?x.map(canonical):x!==null&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const prefixDigest=turn=>digest(canonical(turn));
const usageKeys=["inputTokens","cachedInputTokens","outputTokens"];
export function createNativeReuseEvidence({serverName,toolName,sameTask=false,phase=null,checkpoint=null,projectResults=false}){
 if(typeof sameTask!=="boolean"||sameTask&&(serverName!=="MSSR"||toolName!=="mssr_capability_search"))throw Error("unsupported-continuation-mode");
 if(phase!==null&&(!sameTask||!["prepare","resume"].includes(phase))||phase==="resume"&&!checkpoint||phase!=="resume"&&checkpoint)throw Error("invalid-continuation-phase");
 if(projectResults&&(phase!==null||serverName!=="MSSR"||toolName!=="mssr_capability_search"))throw Error("unsupported-result-projection");
 const rows=[],threads=new Set(),tasks=new Set(),turns=new Set();
 let active=null,fault=null,finished=false,prior=null,continuationChecked=false,resumeUsageReplays=0;
 if(phase==="resume"){
  const {row,prefixSha256}=checkpoint;
  const u=row?.usage?.cumulative;
  if(!key(row?.taskKey)||!uuid(row.threadId)||!uuid(row.turnId)||typeof prefixSha256!=="string"||!/^[a-f0-9]{64}$/.test(prefixSha256)||row.ledger?.coverage!=="full-ledger-reconciled"||row.receipt?.gatePassed!==true||row.receipt?.usageCoverage!==true||row.receipt?.nativeThreadId!==row.threadId||!u||!usageKeys.every(k=>Number.isSafeInteger(u[k])&&u[k]>=0)||u.inputTokens<=0||u.cachedInputTokens>u.inputTokens)throw Error("invalid-continuation-checkpoint");
  rows.push(row);threads.add(row.threadId);tasks.add(row.taskKey);turns.add(row.turnId);
  prior={taskKey:row.taskKey,threadId:row.threadId,turnId:row.turnId,hash:prefixSha256,usage:{...u}};
 }
 const deny=reason=>{fault??=reason;throw Error(fault)};
 const guard=()=>{if(fault||finished)throw Error(fault??"session-finished")};
 const event=(a,e)=>a.evidence.push(Buffer.from(JSON.stringify(e)+"\n"));
 function acquire({taskKey,threadId,response,elapsedMs,expectedCall}){
  guard();const continuing=sameTask&&rows.length===1;
  if(active||rows.length>=2||!key(taskKey)||!uuid(threadId)||(continuing?(!prior||prior.taskKey!==taskKey||prior.threadId!==threadId||!continuationChecked):(tasks.has(taskKey)||threads.has(threadId))))deny("task-or-thread-identity-conflict");
  continuationChecked=false;
  const readiness=bindNativeReadiness({threadId,serverName,toolName,response,elapsedMs});
  try{assertNativeTurnReady({threadId,serverName,toolName,readiness})}catch{deny("thread-readiness-unverified")}
  if(!expectedCall)deny("strict-call-required");
  let evidence;try{evidence=createCodexEvidence({requiredTool:serverName+"/"+toolName,expectedCall})}catch{deny("invalid-strict-call")}
  active={taskKey,threadId,readiness,evidence,turnId:null,requested:false,completion:null,seen:new Map(),signatures:[],usage:null,baseline:continuing?prior.usage:null};
  event(active,{type:"thread.started",thread_id:threadId});tasks.add(taskKey);threads.add(threadId);
  return readiness;
 }
 function assertContinuation({taskKey,threadId,readback}){
  guard();const t=readback?.thread;
  if(!sameTask||active||rows.length!==1||!prior||prior.taskKey!==taskKey||prior.threadId!==threadId||t?.id!==threadId||!Array.isArray(t.turns)||t.turns.length!==1||t.turns[0]?.id!==prior.turnId||prefixDigest(t.turns[0])!==prior.hash)deny("continuation-prefix-mismatch");
  continuationChecked=true;return {verified:true,priorTurnId:prior.turnId,prefixSha256:prior.hash};
 }
 function begin({taskKey,threadId}){
  guard();if(!active||active.requested||active.taskKey!==taskKey||active.threadId!==threadId)deny("turn-request-identity-conflict");
  active.requested=true;
 }
 function bindTurn({threadId,turnId}){
  guard();if(!active?.requested||active.threadId!==threadId||!uuid(turnId)||turns.has(turnId)||active.turnId&&active.turnId!==turnId)deny("turn-response-identity-conflict");
  active.turnId=turnId;return turnId;
 }
 function observe({method,params:p}){
  guard();
  if(!["item/started","item/completed","thread/tokenUsage/updated","turn/started","turn/completed"].includes(method))return;
  if(phase==="resume"&&!active&&rows.length===1&&!continuationChecked&&method==="thread/tokenUsage/updated"&&p?.threadId===prior.threadId&&p.turnId===prior.turnId){
   const u=p.tokenUsage?.total;
   if(!u||!usageKeys.every(k=>u[k]===prior.usage[k])||++resumeUsageReplays>4)deny("resume-usage-replay-mismatch");
   return;
  }
  const a=active;if(!a?.requested||p?.threadId!==a.threadId)deny("foreign-thread-event");
  const id=method.startsWith("turn/")?p.turn?.id:p.turnId;
  if(!uuid(id)||turns.has(id)||a.turnId&&a.turnId!==id)deny("foreign-turn-event");
  a.turnId=id;
  if(a.completion)deny("event-after-completion");
  if(method==="turn/started")return;
  if(method==="item/started"){
   if(!["userMessage","agentMessage","reasoning","plan","mcpToolCall"].includes(p.item?.type))deny("unexpected-started-item");
   if(p.item.type==="mcpToolCall"&&(p.item.server!==serverName||p.item.tool!==toolName))deny("unexpected-started-tool");
   return;
  }
  if(method==="item/completed"){
   let sig,hash;try{sig=nativeItemSignature(p.item);hash=digest(p.item)}catch{deny("invalid-native-item")}
   if(a.seen.has(sig.id)){if(a.seen.get(sig.id)!==hash)deny("conflicting-item");return}
   if(a.seen.size>=128||sig.action&&(sig.type!=="mcpToolCall"||sig.server!==serverName||sig.tool!==toolName))deny("unexpected-completed-item");
   a.seen.set(sig.id,hash);a.signatures.push(sig);
   if(sig.type==="mcpToolCall")event(a,{type:"item.completed",item:{...p.item,type:"mcp_tool_call"}});
  }else if(method==="thread/tokenUsage/updated"){
   const u=p.tokenUsage?.total,keys=usageKeys;
   if(!u||!keys.every(k=>Number.isSafeInteger(u[k])&&u[k]>=0)||u.cachedInputTokens>u.inputTokens||a.usage&&keys.some(k=>u[k]<a.usage[k])||a.baseline&&keys.some(k=>u[k]<a.baseline[k]))deny("usage-invalid");
   a.usage=Object.fromEntries(keys.map(k=>[k,u[k]]));
  }else{
   if(p.turn.status!=="completed"||p.turn.error!=null)deny("turn-not-completed");
   a.completion={id};
  }
 }
 function verify({taskKey,threadId,turnId,readback}){
  guard();const a=active;
  if(!a?.completion||a.taskKey!==taskKey||a.threadId!==threadId||a.turnId!==turnId||a.completion.id!==turnId||!a.usage)deny("verification-identity-or-usage-missing");
  let finalReadback=readback,prefix=null;
  if(sameTask&&rows.length===1){
   const t=readback?.thread;
   if(t?.id!==threadId||!Array.isArray(t.turns)||t.turns.length!==2||t.turns[0]?.id!==prior.turnId||prefixDigest(t.turns[0])!==prior.hash||t.turns[1]?.id!==turnId)deny("continuation-prefix-mismatch");
   prefix={verified:true,priorTurnId:prior.turnId,prefixSha256:prior.hash};
   finalReadback={thread:{id:threadId,turns:[t.turns[1]]}};
  }
  const ledger=reconcileNativeLedger({threadId,turnId,serverName,toolName,observed:a.signatures,readback:finalReadback});
  if(ledger.coverage!=="full-ledger-reconciled")deny("ledger-"+ledger.reason);
  const incremental=Object.fromEntries(usageKeys.map(k=>[k,a.usage[k]-(a.baseline?.[k]??0)]));
  if(incremental.cachedInputTokens>incremental.inputTokens||sameTask&&incremental.inputTokens===0)deny("usage-delta-invalid");
  event(a,{type:"turn.completed",usage:{input_tokens:incremental.inputTokens,cached_input_tokens:incremental.cachedInputTokens,output_tokens:incremental.outputTokens}});
  const receipt=a.evidence.finish({exitCode:0});if(!receipt.gatePassed||!receipt.usageCoverage||receipt.nativeThreadId!==threadId.toLowerCase())deny("strict-evidence-gate");
  const row={taskKey,threadId,turnId,readiness:a.readiness,ledger,receipt};
  if(projectResults){try{const item=finalReadback.thread.turns[0].items.find(i=>i.type==="mcpToolCall");row.resultProjection=projectCapabilityResult(item,nativeItemSignature(item).digest)}catch{deny("result-projection-unverified")}}
  if(sameTask){row.usage={cumulative:{...a.usage},incremental};row.prefix=prefix;if(rows.length===0)prior={taskKey,threadId,turnId,hash:prefixDigest(finalReadback.thread.turns[0]),usage:{...a.usage}}}
  rows.push(row);turns.add(turnId);active=null;return row;
 }
 function finish({cleanup,framingFailed=false}){
  guard();if(active||rows.length!==(phase==="prepare"?1:2)||threads.size!==(sameTask?1:2)||tasks.size!==(sameTask?1:2)||turns.size!==(phase==="prepare"?1:2)||!cleanup?.processExited||cleanup.forced||cleanup.exitCode!==0||cleanup.signal!==null||!cleanup.stdioClosed||framingFailed)deny("session-cleanup-or-coverage-unverified");
  finished=true;return {schema:"codex-native-reuse-evidence-v1",status:"verified",tasks:rows.slice(),taskCount:rows.length,distinctThreads:threads.size,distinctTurns:turns.size,cleanup};
 }
 function exportCheckpoint(){
  if(phase!=="prepare"||!finished||fault||rows.length!==1||!prior)throw Error("checkpoint-not-qualified");
  return {row:structuredClone(rows[0]),prefixSha256:prior.hash};
 }
 return {acquire,assertContinuation,begin,bindTurn,observe,verify,finish,exportCheckpoint};
}
