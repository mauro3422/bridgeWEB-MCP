// Experimental, explicitly persistent native transport; no exec-observation mixing.
import path from "node:path";
import {spawn,execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {createNativeJsonl} from "./codex-native-jsonl.mjs";
import {bindNativeReadiness,assertNativeTurnReady} from "./codex-native-readiness.mjs";
import {nativeItemSignature,reconcileNativeLedger} from "./codex-native-ledger.mjs";
import {shutdownNativeClient} from "./codex-native-shutdown.mjs";
import {createCodexEvidence} from "./codex-scoped-evidence.mjs";
const sha=s=>createHash("sha256").update(s).digest("hex");
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export async function runNativeAudit({entry,cwd,plan,prompt,requiredTool,expectedCall,inventoryTiming,signal}){
 if(!["mssr","blender","bambu"].includes(plan?.profile)||!plan.fullAccess||!expectedCall||!Buffer.isBuffer(prompt)||prompt.length<1||prompt.length>131072||typeof requiredTool!=="string")throw Error("Native audit requires scoped strict full-access launch");
 const evidence=createCodexEvidence({requiredTool,expectedCall});
 const [serverName,toolName]=requiredTool.split("/");
 if(!plan.retained.includes(serverName))throw Error("Native audit provider not retained");
 const result={schema:"codex-native-audit-v1",transport:"app-server",historyMode:"persistent",profile:plan.profile,promptSha256:sha(prompt),requiredTool,inventoryTiming,turnStartRequests:0,status:"unavailable",learningInfluence:false};
 const child=spawn(process.execPath,[entry,...plan.args.slice(0,plan.args.indexOf("exec")),"app-server","--listen","stdio://"],{cwd,windowsHide:true,stdio:["pipe","pipe","pipe"],shell:false});
 let seq=0,threadId=null,turnId=null,notificationTurn=null,completion=null,fault=null,closing=false,stderrBytes=0,usage=null,usageUpdates=0,resolveDone,cancelled=false;
 const checkCancellation=()=>{if(cancelled||signal?.aborted)throw Error("cancelled")};
 let ioPhase="startup",stdioClosed=false,resolveStdioClose;
 const stderrPhases={startup:0,turn:0,verification:0,cleanup:0};
 const stdioClose=new Promise(r=>resolveStdioClose=r);
 child.once("close",()=>{stdioClosed=true;resolveStdioClose()});
 const pending=new Map(),seen=new Map(),signatures=[],itemTypes=Object.create(null);
 const rpcTimings=[];
 const finishRpc=(p,outcome)=>{if(rpcTimings.length<12)rpcTimings.push({method:p.method,outcome,elapsedMs:Math.max(0,Math.round(performance.now()-p.started)),timeoutMs:p.timeout})};
 let resolveCompletion;
 const completed=new Promise(r=>resolveCompletion=r);
 const done=new Promise(r=>resolveDone=r);
 const cancel=()=>{cancelled=true;resolveDone()};
 signal?.addEventListener("abort",cancel,{once:true});if(signal?.aborted)cancel();
 function abort(reason){if(!fault)fault=reason;for(const p of pending.values()){clearTimeout(p.timer);finishRpc(p,"aborted");p.reject(Error(reason))}pending.clear();resolveDone()}
 child.on("error",()=>abort("spawn-error"));child.on("exit",()=>{if(!closing||pending.size)abort("process-ended")});child.stdin.on("error",()=>{if(!closing)abort("stdin-error")});
 child.stderr.on("data",b=>{stderrBytes+=b.length;stderrPhases[ioPhase]+=b.length;evidence.stderr(b)});
 const event=e=>evidence.push(Buffer.from(JSON.stringify(e)+"\n"));
 function notification(x){
  if(!["item/started","item/completed","thread/tokenUsage/updated","turn/started","turn/completed"].includes(x.method))return;
  const p=x.params??{};
  if(!threadId||p.threadId!==threadId)return abort("foreign-thread-event");
  if(result.turnStartRequests!==1)return abort("unexpected-turn-event");
  const id=x.method.startsWith("turn/")?p.turn?.id:p.turnId;
  if(!uuid(id)||(turnId&&id!==turnId)||(notificationTurn&&id!==notificationTurn))return abort("turn-identity-conflict");
  notificationTurn=id;
  if(x.method==="turn/started")return;
  if(x.method==="item/started"){
   if(!["userMessage","agentMessage","reasoning","plan","mcpToolCall"].includes(p.item?.type))return abort("unexpected-started-item");
   if(p.item.type==="mcpToolCall"&&(p.item.server!==serverName||p.item.tool!==toolName))return abort("unexpected-started-tool");
   return;
  }
  if(x.method==="item/completed"){
   const item=p.item,sig=nativeItemSignature(item),digest=sha(JSON.stringify(item));
   if(seen.has(sig.id)){if(seen.get(sig.id)!==digest)abort("conflicting-item");return}
   if(seen.size>=128)return abort("item-limit");
   seen.set(sig.id,digest);signatures.push(sig);
   itemTypes[sig.type]=(itemTypes[sig.type]??0)+1;
   if(sig.action&&sig.type!=="mcpToolCall")return abort("unexpected-completed-item");
   if(sig.type==="mcpToolCall")event({type:"item.completed",item:{...item,type:"mcp_tool_call"}});
  }else if(x.method==="thread/tokenUsage/updated"){
   const u=p.tokenUsage?.total,keys=["inputTokens","cachedInputTokens","outputTokens"];
   if(!u||!keys.every(k=>Number.isSafeInteger(u[k])&&u[k]>=0)||u.cachedInputTokens>u.inputTokens||(usage&&keys.some(k=>u[k]<usage[k])))return abort("invalid-or-nonmonotonic-usage");
   usage=Object.fromEntries(keys.map(k=>[k,u[k]]));usageUpdates++;
  }else{
   if(completion)return abort("duplicate-completion");
   completion={id,status:p.turn.status,errorPresent:p.turn.error!=null,itemsView:p.turn.itemsView??null};
   resolveCompletion();resolveDone();
  }
 }
 function handle(x){
  if(x.method&&x.id!==undefined){
   // Never approve an unexpected request in this strict experimental transport.
   child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:x.id,error:{code:-32601,message:"Unsupported client request"}})+"\n");return abort("unexpected-server-request");
  }
  if(x.method)return notification(x);
  const p=pending.get(x.id);if(!p)return abort("unexpected-rpc-response");
  pending.delete(x.id);clearTimeout(p.timer);finishRpc(p,x.error?"rpc-error":"completed");
  if(x.error){result.rpcFailure={method:p.method,code:Number.isSafeInteger(x.error.code)?x.error.code:null};p.reject(Error("rpc-error-"+p.method))}else p.resolve(x.result);
 }
 const framing=createNativeJsonl({onMessage:handle,onFault:abort});
 child.stdout.on("data",b=>framing.push(b));child.stdout.on("end",()=>framing.end());
 function rpc(method,params,timeout=30000){
  if(fault)return Promise.reject(Error(fault));
  return new Promise((resolve,reject)=>{const id=++seq,started=performance.now(),p={method,resolve,reject,started,timeout,timer:null};p.timer=setTimeout(()=>{pending.delete(id);finishRpc(p,"timeout");reject(Error(method+"-timeout"))},timeout);pending.set(id,p);child.stdin.write(JSON.stringify({jsonrpc:"2.0",id,method,params})+"\n")});
 }
 try{
  checkCancellation();let a=Date.now();await rpc("initialize",{clientInfo:{name:"mauroprime-native-audit",version:"1"}});result.initializeMs=Date.now()-a;checkCancellation();
  child.stdin.write(JSON.stringify({jsonrpc:"2.0",method:"initialized"})+"\n");
  a=Date.now();const t=await rpc("thread/start",{cwd,ephemeral:false,model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:"danger-full-access"});
  result.threadStartMs=Date.now()-a;threadId=t.thread.id;result.threadId=threadId;result.model=t.model;result.reasoningEffort=t.reasoningEffort??null;
  result.sandbox=t.sandbox?.type??null;result.cwdMatched=typeof t.cwd==="string"&&path.resolve(t.cwd).toLowerCase()===path.resolve(cwd).toLowerCase();
  if(!uuid(threadId)||t.model!=="gpt-6-luna"||t.approvalPolicy!=="on-request"||t.approvalsReviewer!=="auto_review"||result.sandbox!=="dangerFullAccess"||!result.cwdMatched)throw Error("thread-settings-mismatch");
  checkCancellation();event({type:"thread.started",thread_id:threadId});
  a=Date.now();const s=await rpc("mcpServerStatus/list",{threadId,serverName,limit:100});
  result.readiness=bindNativeReadiness({threadId,serverName,toolName,response:s,elapsedMs:Date.now()-a});
  checkCancellation();
  if(!result.readiness.ready){result.status="blocked-before-turn";result.failure=result.readiness.reason}
  else{
   assertNativeTurnReady({threadId,serverName,toolName,readiness:result.readiness});
   ioPhase="turn";result.turnStartRequests++;a=Date.now();
   const tr=await rpc("turn/start",{threadId,input:[{type:"text",text:prompt.toString("utf8")}]});
   turnId=tr.turn.id;result.turnId=turnId;result.turnThreadId=threadId;
   if(!uuid(turnId)||(notificationTurn&&notificationTurn!==turnId))throw Error("turn-identity-conflict");
   let timer;try{await Promise.race([done,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("turn-timeout")),60000))])}finally{clearTimeout(timer)}
   checkCancellation();if(fault)throw Error(fault);
   if(!completion||completion.id!==turnId||completion.status!=="completed"||completion.errorPresent)throw Error("turn-not-completed");
   ioPhase="verification";result.completionItemsView=completion.itemsView;
   const readback=await rpc("thread/read",{threadId,includeTurns:true});
   result.finalLedger=reconcileNativeLedger({threadId,turnId,serverName,toolName,observed:signatures,readback});
   if(result.finalLedger.coverage!=="full-ledger-reconciled")throw Error("final-ledger-"+result.finalLedger.reason);
   checkCancellation();if(!usage||fault)throw Error("usage-or-transport-unavailable");
   event({type:"turn.completed",usage:{input_tokens:usage.inputTokens,cached_input_tokens:usage.cachedInputTokens,output_tokens:usage.outputTokens}});
   result.receipt=evidence.finish({exitCode:0});result.usageUpdates=usageUpdates;result.turnMs=Date.now()-a;
   result.status=result.receipt.gatePassed&&result.receipt.usageCoverage?"verified":"evidence-gate-failed";
  }
 }catch(e){result.failure=String(e.message).slice(0,100);result.status="unavailable"}
 finally{
  closing=true;ioPhase="cleanup";
  const cleanupStarted=Date.now(),graceMs=3000;
  result.cleanup=await shutdownNativeClient({child,threadId,turnId,exitMs:graceMs,turnStarted:result.turnStartRequests===1,turnCompleted:!!completion,requestInterrupt:async ids=>{await rpc("turn/interrupt",ids,1500);let timer;try{await Promise.race([completed,new Promise(r=>timer=setTimeout(r,1000))])}finally{clearTimeout(timer)}},forceOwnedProcess:owned=>execFileSync("taskkill.exe",["/pid",String(owned.pid),"/t","/f"],{stdio:"ignore",windowsHide:true,timeout:5000})});
  result.cleanup.graceMs=graceMs;result.cleanup.elapsedMs=Date.now()-cleanupStarted;
  const drainStarted=Date.now();let drainTimer;
  try{await Promise.race([stdioClose,new Promise(r=>drainTimer=setTimeout(r,2000))])}finally{clearTimeout(drainTimer)}
  result.cleanup.stdioClosed=stdioClosed;result.cleanup.drainMs=Date.now()-drainStarted;
  if(!stdioClosed){child.stdout.destroy();child.stderr.destroy()}
  framing.end();
  signal?.removeEventListener("abort",cancel);
  if(!result.cleanup.processExited){child.stdout.destroy();child.stderr.destroy();child.unref()}
  if(!result.cleanup.processExited||result.cleanup.forced||result.cleanup.exitCode!==0||result.cleanup.signal!==null||!stdioClosed||framing.failed||fault){result.status="unavailable";result.failure=result.failure??"cleanup-or-transport-unverified"}
 }
 if(cancelled||signal?.aborted){result.cancelled=true;result.finalTurnStatus=completion?.status??null;result.status="cancelled";result.failure="cancelled";}
 result.rpcTimings=rpcTimings;result.stderrPhases=stderrPhases;result.itemTypes=itemTypes;result.stdoutBytes=framing.totalBytes;result.stderrBytes=stderrBytes;result.sameThread=result.turnThreadId===result.readiness?.threadId&&result.turnStartRequests===1;
 return result;
}
