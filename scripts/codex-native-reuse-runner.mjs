// Finite, opt-in sequential batch. The existing launcher owns inventory and supervision.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {spawn,execFileSync} from "node:child_process";
import {createNativeJsonl} from "./codex-native-jsonl.mjs";
import {shutdownNativeClient} from "./codex-native-shutdown.mjs";
import {createNativeReuseEvidence} from "./codex-native-reuse-evidence.mjs";
import {bindNativeReadiness,assertNativeTurnReady} from "./codex-native-readiness.mjs";
import {reuseProfile,validateReuseTask,reuseTaskSpec,verifyReuseSources} from "./codex-native-reuse-contracts.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===keys;
const elapsed=t=>Math.max(0,Math.round(performance.now()-t));
export function validateNativeReuseManifest(value,cwd){
 if(!exact(value,"owner,profile,schema,tasks")||!["codex-native-reuse-batch-v1","codex-native-same-task-v1"].includes(value.schema)||!["mssr","blender","bambu"].includes(value.profile)||typeof value.owner!=="string"||!path.isAbsolute(value.owner)||fs.realpathSync(value.owner)!==cwd||!Array.isArray(value.tasks)||value.tasks.length!==2)throw Error("Invalid reuse manifest owner/profile/schema");
 const sameTask=value.schema==="codex-native-same-task-v1";
 if(sameTask&&value.profile!=="mssr")throw Error("Same-task continuation requires MSSR profile");
 const tasks=value.tasks.map(t=>validateReuseTask(value.profile,t,cwd));
 if(new Set(tasks.map(t=>t.taskKey)).size!==(sameTask?1:2)||new Set(tasks.map(t=>value.profile==="mssr"?t.query:t.file.toLowerCase())).size!==2)throw Error("Reuse tasks and sources must be distinct");
 return {owner:cwd,profile:value.profile,tasks,...(sameTask?{schema:value.schema}:{})};
}
export function readNativeReuseManifest(file,cwd){
 if(!path.isAbsolute(file))throw Error("Absolute reuse manifest required");
 const s=fs.statSync(file);if(!s.isFile()||s.size<1||s.size>16384)throw Error("Invalid reuse manifest size");
 return validateNativeReuseManifest(JSON.parse(fs.readFileSync(file,"utf8")),cwd);
}
export async function runNativeReuseBatch({entry,cwd,plan,manifest,inventoryTiming,signal,recovery=null,projectResults=false}){
 const batch=validateNativeReuseManifest({schema:"codex-native-reuse-batch-v1",...manifest},cwd);
 const {serverName,toolName,providers}=reuseProfile(batch.profile),sameTask=batch.schema==="codex-native-same-task-v1";
 if(plan.profile!==batch.profile||plan.fullAccess||!plan.appsAndPluginsExcluded||JSON.stringify(plan.retained)!==JSON.stringify(providers)||!plan.args.includes("exec"))throw Error("Reuse requires exact scoped workspace-write launch");
 const report={schema:"codex-native-reuse-run-v1",ownerSha256:sha(cwd),profile:batch.profile,providers:[...providers],access:"workspace-write",historyMode:sameTask?"one-new-persistent-thread-two-turns":"new-persistent-threads",manifestSha256:sha(JSON.stringify(batch)),inventoryTiming,initializeRequests:0,turnStarts:0,rpc:[],tasks:[],status:"unavailable"};
 const phase=recovery?.phase??null,checkpoint=recovery?.checkpoint??null;
 if(phase&&!sameTask)throw Error("Recovery requires same-task mode");
 const gate=createNativeReuseEvidence({serverName,toolName,sameTask,phase,checkpoint,projectResults});
 if(phase){report.recoveryPhase=phase;report.historyMode=phase==="prepare"?"one-new-persistent-thread-one-turn":"resume-owned-persistent-thread-one-turn"}
 let child,framing,closed=false,resolveClose,closing=false,fault=null,seq=0,stderrBytes=0,active=null,cancelled=false;
 const close=new Promise(r=>resolveClose=r),pending=new Map();
 function fail(reason){fault??=reason;for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(fault))}pending.clear();active?.wake()}
 const cancel=()=>{cancelled=true;fail("cancelled")};
 const check=()=>{if(cancelled||signal?.aborted)throw Error("cancelled");if(fault)throw Error(fault)};
 function rpc(method,params,timeout=30000){
  if(fault&&method!=="turn/interrupt")return Promise.reject(Error(fault));
  return new Promise((resolve,reject)=>{const id=++seq,p={method,start:performance.now(),resolve,reject,timer:null};
   p.timer=setTimeout(()=>{pending.delete(id);report.rpc.push({method,ms:elapsed(p.start),ok:false,reason:"timeout"});reject(Error("timeout-"+method))},timeout);pending.set(id,p);
   child.stdin.write(JSON.stringify({jsonrpc:"2.0",id,method,params})+"\n")});
 }
 function receive(x){
  if(x.method&&x.id!==undefined){child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:x.id,error:{code:-32601,message:"Unsupported client request"}})+"\n");return fail("unexpected-server-request")}
  if(x.method){
   if(closing&&(fault||active||report.failure))return;
   try{
    if(phase==="resume"&&!active&&["item/started","item/completed","thread/tokenUsage/updated","turn/started","turn/completed"].includes(x.method)){
     report.resumeStartupEvents??=[];
     const p=x.params,u=p?.tokenUsage?.total;
     if(report.resumeStartupEvents.length<8)report.resumeStartupEvents.push({method:x.method,priorThread:p?.threadId===checkpoint.row.threadId,priorTurn:(p?.turnId??p?.turn?.id)===checkpoint.row.turnId,...(u?{usage:Object.fromEntries(["inputTokens","cachedInputTokens","outputTokens"].map(k=>[k,Number.isSafeInteger(u[k])?u[k]:null]))}:{})});
    }
    gate.observe(x);
    if(active&&x.method.startsWith("turn/")&&x.params?.threadId===active.threadId&&uuid(x.params?.turn?.id)){active.turnId=x.params.turn.id;if(x.method==="turn/completed"){active.completed=true;active.wake()}}
   }catch(e){fail(e.message)}
   return
  }
  const p=pending.get(x.id);if(!p){if(!closing||(!fault&&!active&&!report.failure))fail("unexpected-rpc-response");return}
  pending.delete(x.id);clearTimeout(p.timer);report.rpc.push({method:p.method,ms:elapsed(p.start),ok:!x.error,...(x.error?{code:Number.isSafeInteger(x.error.code)?x.error.code:null}:{})});
  x.error?p.reject(Error("rpc-error-"+p.method)):p.resolve(x.result)
 }
 signal?.addEventListener("abort",cancel,{once:true});
 if(signal?.aborted)cancel();
 try{
  check();
  child=spawn(process.execPath,[entry,...plan.args.slice(0,plan.args.indexOf("exec")),"app-server","--listen","stdio://"],{cwd,windowsHide:true,stdio:["pipe","pipe","pipe"],shell:false});
  child.once("close",()=>{closed=true;resolveClose()});
  child.on("error",()=>fail("spawn-error"));child.on("exit",()=>{if(!closing||pending.size)fail("process-ended")});child.stdin.on("error",()=>{if(!closing)fail("stdin-error")});child.stderr.on("data",b=>stderrBytes+=b.length);
  framing=createNativeJsonl({onMessage:receive,onFault:fail});
  child.stdout.on("data",b=>framing.push(b));child.stdout.on("end",()=>framing.end());
  report.initializeRequests++;await rpc("initialize",{clientInfo:{name:"bridge-native-reuse-batch",version:"1"}});check();
  child.stdin.write(JSON.stringify({jsonrpc:"2.0",method:"initialized"})+"\n");
  let ownedThread=null;
  if(phase==="resume"){
   ownedThread=checkpoint.row.threadId;
   const t=await rpc("thread/resume",{threadId:ownedThread,cwd,model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:"workspace-write"});check();
   if(t.thread?.id!==ownedThread||t.model!=="gpt-6-luna"||t.approvalPolicy!=="on-request"||t.approvalsReviewer!=="auto_review"||t.sandbox?.type!=="workspaceWrite"||typeof t.cwd!=="string"||fs.realpathSync(t.cwd)!==cwd)throw Error("resumed-thread-settings-mismatch");
  }
  for(const task of (phase==="prepare"?batch.tasks.slice(0,1):phase==="resume"?batch.tasks.slice(1):batch.tasks)){
   check();const {taskKey}=task;
   const expectedCall=reuseTaskSpec(batch.profile,task,cwd);
   let threadId;
   if(sameTask&&ownedThread){threadId=ownedThread}else{
    const t=await rpc("thread/start",{cwd,ephemeral:false,model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:"workspace-write"});check();
    threadId=t.thread?.id;
    if(!uuid(threadId)||t.model!=="gpt-6-luna"||t.approvalPolicy!=="on-request"||t.approvalsReviewer!=="auto_review"||t.sandbox?.type!=="workspaceWrite"||typeof t.cwd!=="string"||fs.realpathSync(t.cwd)!==cwd)throw Error("thread-settings-mismatch");
    if(sameTask)ownedThread=threadId;
   }
   if(serverName!=="MSSR"){
    const mStart=performance.now(),m=await rpc("mcpServerStatus/list",{threadId,serverName:"MSSR",limit:100});check();
    const status=bindNativeReadiness({threadId,serverName:"MSSR",toolName:"mssr_capability_search",response:m,elapsedMs:elapsed(mStart)});
    assertNativeTurnReady({threadId,serverName:"MSSR",toolName:"mssr_capability_search",readiness:status});
   }
   const a=performance.now(),s=await rpc("mcpServerStatus/list",{threadId,serverName,limit:100});check();
   const readinessMs=elapsed(a);
   if(sameTask&&(phase==="resume"||report.tasks.length===1)){const prefix=await rpc("thread/read",{threadId,includeTurns:true});check();report.continuationPreflight=gate.assertContinuation({taskKey,threadId,readback:prefix})}
   gate.acquire({taskKey,threadId,response:s,elapsedMs:readinessMs,expectedCall});
   let wake;const done=new Promise(r=>wake=r);
   active={taskKey,threadId,turnId:null,completed:false,wake,requested:false};
   const prompt=(sameTask&&(phase==="resume"||report.tasks.length===1)?"Continue the same read-only task from the previous turn with this next distinct query. Do not repeat the earlier call.\n":"")+"If discovery is needed, look up only exact native catalog name mcp__"+serverName.replaceAll("-","_")+"__"+toolName+" by equality; return at most its one schema. No broad listing. If missing, report unavailable.\nRead-only task: make exactly one call to native "+serverName+" "+toolName+" with arguments "+JSON.stringify(expectedCall.arguments)+". Do not execute commands, modify files, open GUI, contact printer or AMS, load project context, call other tools, or broaden the search. After the result respond only OK.";
   check();if(batch.profile!=="mssr")verifyReuseSources(batch,cwd);gate.begin({taskKey,threadId});active.requested=true;report.turnStarts++;
   const tr=await rpc("turn/start",{threadId,input:[{type:"text",text:prompt}]});
   const turnId=gate.bindTurn({threadId,turnId:tr.turn?.id});active.turnId=turnId;check();
   let timer;try{await Promise.race([done,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("turn-timeout")),60000))])}finally{clearTimeout(timer)}
   check();if(!active.completed)throw Error("completion-unavailable");
   const readback=await rpc("thread/read",{threadId,includeTurns:true});check();
   report.tasks.push(gate.verify({taskKey,threadId,turnId,readback}));active=null;
   if(batch.profile!=="mssr")verifyReuseSources(batch,cwd);
  }
 }catch(e){const m=String(e?.message??"");report.failure=/^[a-z][a-z0-9-]{0,119}$/.test(m)?m:"native-reuse-failed"}
 finally{
  closing=true;
  if(child){
   report.cleanup=await shutdownNativeClient({child,threadId:active?.threadId,turnId:active?.turnId,exitMs:5000,turnStarted:active?.requested??false,turnCompleted:active?.completed??false,requestInterrupt:async ids=>{await rpc("turn/interrupt",ids,1500)},forceOwnedProcess:owned=>{if(process.platform==="win32")execFileSync("taskkill.exe",["/pid",String(owned.pid),"/t","/f"],{stdio:"ignore",windowsHide:true,timeout:5000});else owned.kill("SIGKILL")}});
   let timer;try{await Promise.race([close,new Promise(r=>timer=setTimeout(r,2000))])}finally{clearTimeout(timer)}
   report.cleanup.stdioClosed=closed;if(!closed){child.stdout.destroy();child.stderr.destroy()}framing.end();if(!report.cleanup.processExited)child.unref();
   report.framingFailed=framing.failed;
   if(!report.failure&&!fault){try{report.status=gate.finish({cleanup:report.cleanup,framingFailed:framing.failed}).status;if(phase==="prepare")report.preparedCheckpoint=gate.exportCheckpoint()}catch{report.failure="session-cleanup-or-coverage-unverified"}}
  }
  signal?.removeEventListener("abort",cancel);
 }
 report.stderrBytes=stderrBytes;if(fault)report.failure??=fault;
 if(batch.profile!=="mssr"){try{report.sourcesUnchanged=verifyReuseSources(batch,cwd)}catch{report.sourcesUnchanged=false;report.status="unavailable";report.failure="source-postflight-failed"}}
 if(cancelled||signal?.aborted){report.status="cancelled";report.failure="cancelled";delete report.preparedCheckpoint}
 return report;
}
