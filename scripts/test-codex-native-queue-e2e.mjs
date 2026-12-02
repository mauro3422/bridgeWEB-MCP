import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {createHash} from "node:crypto";
import {nativeManifestDigest} from "./codex-native-dependencies.mjs";
const source=path.dirname(fileURLToPath(import.meta.url)),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"native-queue-e2e-")));
const scripts=path.join(root,"scripts"),data=path.join(root,"data"),slots=path.join(root,".mssr","runtime","native-admission-v1");
fs.mkdirSync(scripts);fs.mkdirSync(data);
for(const f of fs.readdirSync(source).filter(x=>/^codex-.*\.mjs$/.test(x)))fs.copyFileSync(path.join(source,f),path.join(scripts,f));
// Explicitly test-only preload: mocks node:os in the isolated process.
// No production env or CLI resource override is added.
const preload=path.join(root,"memory.mjs"),GiB=1024**3;
fs.writeFileSync(preload,'import os from "node:os";import {syncBuiltinESMExports} from "node:module";os.totalmem=()=>16*1024**3;os.freemem=()=>8*1024**3;syncBuiltinESMExports();');
const snapshot=path.join(data,"runtime-health.json");
function setFree(bytes){const tmp=snapshot+".new";fs.writeFileSync(tmp,JSON.stringify({version:1,snapshots:[{resources:{schemaVersion:1,status:"ready",advisoryOnly:true,physicalTotalBytes:16*GiB,physicalFreeBytes:bytes,commitPercent:60,observedAt:new Date().toISOString()}}]}));fs.renameSync(tmp,snapshot)}
setFree(8*GiB);
const fake=path.join(root,"fake.mjs");
fs.writeFileSync(fake,[
'import readline from "node:readline";',
'import fs from "node:fs";',
'import path from "node:path";',
'import {randomUUID} from "node:crypto";',
'const id=process.env.FIXTURE_ID,dir=process.env.FIXTURE_ROOT,mode=process.env.FIXTURE_MODE;',
'if(process.argv.includes("--version"))console.log("codex-cli 0.171.0");',
'else if(process.argv.includes("list"))console.log(JSON.stringify([{name:"MSSR",enabled:true}]));',
'else{',
' const rl=readline.createInterface({input:process.stdin}),emit=x=>console.log(JSON.stringify(x)),reply=(id,result)=>emit({id,result}),notify=(method,params)=>emit({method,params});',
' const histories=new Map();let count=0;',
' fs.writeFileSync(path.join(dir,id+".started"),String(process.pid));',
' rl.on("line",line=>{const x=JSON.parse(line),p=x.params;',
'  if(x.method==="initialize")reply(x.id,{});',
'  else if(x.method==="thread/start"){const tid=randomUUID();histories.set(tid,[]);reply(x.id,{thread:{id:tid},model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:{type:"workspaceWrite"},cwd:p.cwd})}',
'  else if(x.method==="mcpServerStatus/list")reply(x.id,{data:[{name:"MSSR",runtimeStatus:"connected",tools:{mssr_capability_search:{name:"mssr_capability_search"}},toolsError:null}],nextCursor:null});',
'  else if(x.method==="thread/read")reply(x.id,{thread:{id:p.threadId,turns:histories.get(p.threadId)}});',
'  else if(x.method==="turn/start"){',
'   const threadId=p.threadId,turnId=randomUUID(),args=JSON.parse(p.input[0].text.match(/arguments (\\{[^}]+\\})/)[1]);',
'   count++;reply(x.id,{turn:{id:turnId}});',
'   if(mode==="crash"){process.exit(17)}',
'   const item={id:randomUUID(),type:"mcpToolCall",server:"MSSR",tool:"mssr_capability_search",status:"completed",arguments:args,result:{structuredContent:{query:args.query,matches:[{name:"fixture-capability-"+count,kind:"tool",description:"DO_NOT_TRANSFER",schema:{private:"DO_NOT_TRANSFER"}}]}},error:null};',
'   const turn={id:turnId,status:"completed",itemsView:"full",items:[item],error:null};',
'   const finish=()=>{histories.get(threadId).push(turn);notify("item/started",{threadId,turnId,item});notify("item/completed",{threadId,turnId,item});notify("thread/tokenUsage/updated",{threadId,turnId,tokenUsage:{total:{inputTokens:20,cachedInputTokens:10,outputTokens:2}}});notify("turn/completed",{threadId,turn})};',
'   if(count===1&&mode==="hold"){const timer=setInterval(()=>{if(fs.existsSync(path.join(dir,id+".release"))){clearInterval(timer);finish()}},20)}else finish();',
'  }',
' });',
'}'
].join("\n"));
const jobs=[],launcher=path.join(scripts,"codex-scoped-launch.mjs"),ownerA=path.join(root,"owner-a"),ownerB=path.join(root,"owner-b");fs.mkdirSync(ownerA);fs.mkdirSync(ownerB);
const hash=x=>createHash("sha256").update(x).digest("hex");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const records=()=>fs.existsSync(slots)?fs.readdirSync(slots).filter(x=>x.endsWith(".json")).map(x=>read(path.join(slots,x))):[];
const queued=id=>records().some(r=>r.schema==="codex-native-admission-queue-v1"&&r.taskDigests?.includes(hash(id+"-a")));
const active=()=>records().filter(r=>r.schema==="codex-native-admission-slot-v1");
const started=id=>fs.existsSync(path.join(root,id+".started"));
const release=id=>fs.writeFileSync(path.join(root,id+".release"),"release");
async function waitFor(fn,ms=12000){const end=Date.now()+ms;while(Date.now()<end){try{if(fn())return}catch(e){if(e.code!=="ENOENT"&&!(e instanceof SyntaxError))throw e}await delay(30)}throw Error("queue fixture deadline: "+JSON.stringify(await Promise.all(jobs.filter(j=>j.child.exitCode!==null).map(async j=>({id:j.id,...await j.done}))))) }
function start(id,{owner=ownerA,task=id,priority="normal",mode="hold",wait=20000,recovery=false,prerequisites=null,bindings=null,queries=null,projectResults=false}={}){
 const manifest=path.join(owner,id+"-manifest.json"),receipt=path.join(owner,id+"-receipt.json"),control=path.join(owner,id+"-control.json"),checkpoint=path.join(owner,id+"-checkpoint.json");
 fs.writeFileSync(manifest,JSON.stringify({schema:recovery?"codex-native-same-task-v1":"codex-native-reuse-batch-v1",owner,profile:"mssr",tasks:[{taskKey:task+"-a",query:queries?.[0]??id+"-q-a",limit:1},{taskKey:recovery?task+"-a":task+"-b",query:queries?.[1]??id+"-q-b",limit:1}]}));
 const args=["--import",pathToFileURL(preload).href,launcher,"--profile","mssr","--cwd",owner,"--codex-entry",fake,"--summary-only","--native-reuse-manifest",manifest,"--native-reuse-receipt",receipt,"--native-reuse-admission","--native-reuse-wait-ms",String(wait),"--native-reuse-priority",priority,"--native-reuse-cancel-file",control];
 if(recovery)args.push("--native-reuse-phase","prepare","--native-reuse-checkpoint",checkpoint);
 if(projectResults)args.push("--native-reuse-project-results");
 if(prerequisites){const dep=path.join(owner,id+"-dependencies.json");fs.writeFileSync(dep,JSON.stringify({schema:bindings?"codex-native-dependencies-v2":"codex-native-dependencies-v1",consumerManifestSha256:nativeManifestDigest(read(manifest),owner),prerequisites,...(bindings?{bindings}:{})}));args.push("--native-reuse-dependencies",dep)}
 const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,FIXTURE_ROOT:root,FIXTURE_ID:id,FIXTURE_MODE:mode},stdio:["ignore","pipe","pipe"],windowsHide:true});
 let out="",err="";child.stdout.on("data",b=>out+=b);child.stderr.on("data",b=>err+=b);
 const done=new Promise((resolve,reject)=>{child.once("error",reject);child.once("close",(code,signal)=>resolve({code,signal,out,err}))});
 const job={id,child,done,owner,manifest,receipt,control,checkpoint};jobs.push(job);return job;
}
async function finish(job,code){let timer;const r=await Promise.race([job.done,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error(job.id+" deadline")),25000))]).finally(()=>clearTimeout(timer));assert.equal(r.code,code,job.id+" "+r.out+" "+r.err);return JSON.parse(r.out.trim())}
function success(v,job){assert.equal(v.status,"verified");assert.equal(v.admissionRetirement.released,true);assert.equal(v.turnStarts,2);const persisted=read(job.receipt);assert.equal(persisted.status,"verified");assert.equal(persisted.admission.runId,v.admission.runId);assert(!active().some(x=>x.runId===v.admission.runId))}
try{
 const first=start("first",{task:"shared",projectResults:true});
 await waitFor(()=>started("first"));
 const second=start("second",{owner:ownerB,task:"shared"});
 await waitFor(()=>started("second"));
 assert.equal(active().length,2);
 assert.notEqual(active()[0].ownerSha256,active()[1].ownerSha256);
 const duplicate=start("duplicate",{task:"shared",wait:3000});
 const dup=await finish(duplicate,3);assert.equal(dup.admission.reason,"duplicate-owner-task");assert(!started("duplicate"));assert(!fs.existsSync(duplicate.receipt));
 const low=start("low",{priority:"low"});await waitFor(()=>queued("low"));
 const high=start("high",{priority:"high"});await waitFor(()=>queued("high"));
 const cancelled=start("cancelled",{priority:"normal",recovery:true});await waitFor(()=>queued("cancelled"));
 const control=read(cancelled.control);fs.writeFileSync(cancelled.control+".request",JSON.stringify({schema:"codex-native-cancel-request-v1",runId:control.runId}));
 const cr=await finish(cancelled,130);assert.equal(cr.status,"cancelled");assert(!started("cancelled"));assert(!fs.existsSync(cancelled.receipt));assert(!fs.existsSync(cancelled.checkpoint+".prepare-claim"));assert(!queued("cancelled"));
 const dupWait=start("dup-wait",{task:"low",wait:3000});assert.equal((await finish(dupWait,3)).admission.reason,"duplicate-owner-task");assert(!started("dup-wait"));
 assert(!started("low")&&!started("high"));
 release("first");success(await finish(first,0),first);
 await waitFor(()=>started("high"));assert(!started("low"));assert.equal(active().length,2);
 release("second");success(await finish(second,0),second);
 await waitFor(()=>started("low"));assert.equal(active().length,2);
 release("high");release("low");success(await finish(high,0),high);success(await finish(low,0),low);
 assert.equal(records().length,0);
 console.log("QUEUE_E2E_TWO_SLOTS_PRIORITY_OWNER_CANCEL_PASS");
 const prerequisite={owner:ownerA,manifest:first.manifest,manifestSha256:hash(fs.readFileSync(first.manifest)),receipt:first.receipt,receiptSha256:hash(fs.readFileSync(first.receipt))};
 const another={owner:ownerA,manifest:high.manifest,manifestSha256:hash(fs.readFileSync(high.manifest)),receipt:high.receipt,receiptSha256:hash(fs.readFileSync(high.receipt))};
 const dependent=start("dependent",{owner:ownerB,mode:"ok",prerequisites:[prerequisite,another]});const dep=await finish(dependent,0);success(dep,dependent);assert.equal(dep.dependencies.status,"verified");assert.deepEqual(dep.dependencies.prerequisites.map(x=>x.receiptSha256),[prerequisite.receiptSha256,another.receiptSha256]);assert.deepEqual(read(dependent.receipt).dependencies,dep.dependencies);
 const refuse=async(job,reason)=>{const r=await job.done;assert.equal(r.code,1,r.out+" "+r.err);assert(r.err.includes(reason),r.err);assert(!started(job.id));assert(!fs.existsSync(job.receipt))};
 await refuse(start("wrong-hash",{owner:ownerB,prerequisites:[{...prerequisite,receiptSha256:"0".repeat(64)}]}),"dependency-bytes-changed");
 await refuse(start("same-owner",{prerequisites:[prerequisite]}),"dependency-owner-must-differ");
 await refuse(start("duplicate-dependency",{owner:ownerB,prerequisites:[prerequisite,prerequisite]}),"dependency-duplicate");
 await refuse(start("too-many-dependencies",{owner:ownerB,prerequisites:[prerequisite,another,prerequisite,another,prerequisite]}),"dependency-manifest-invalid");
 const badSource=path.join(ownerA,"wrong-receipt.json");fs.writeFileSync(badSource,JSON.stringify({...read(first.receipt),status:"unavailable"}));
 await refuse(start("unverified",{owner:ownerB,prerequisites:[{...prerequisite,receipt:badSource,receiptSha256:hash(fs.readFileSync(badSource))}]}),"dependency-receipt-unverified");
 await refuse(start("foreign-receipt",{owner:ownerB,prerequisites:[{...prerequisite,receipt:second.receipt,receiptSha256:hash(fs.readFileSync(second.receipt))}]}),"dependency-path-invalid");
 // Verified dependency changes while awaiting memory; recheck before reserving, not after launch.
 setFree(GiB);const waiting=start("dependency-drift",{owner:ownerB,prerequisites:[prerequisite]});await waitFor(()=>queued("dependency-drift"));const original=fs.readFileSync(first.receipt);fs.writeFileSync(first.receipt,Buffer.concat([original,Buffer.from(" ")]));setFree(8*GiB);const drift=await finish(waiting,3);assert.equal(drift.admission.reason,"dependency-unverified");assert(!started("dependency-drift"));assert(!fs.existsSync(waiting.receipt));assert.equal(records().length,0);fs.writeFileSync(first.receipt,original);
 console.log("QUEUE_E2E_CROSS_OWNER_DEPENDENCY_PASS");
 const typedBindings=[{consumerTaskIndex:0,prerequisiteIndex:0,producerTaskIndex:0,matchIndex:0},{consumerTaskIndex:1,prerequisiteIndex:0,producerTaskIndex:1,matchIndex:0}],queries=["fixture-capability-1","fixture-capability-2"];
 const projected=read(first.receipt);assert.equal(projected.tasks[0].resultProjection.matches[0].name,queries[0]);assert(!JSON.stringify(projected).includes("DO_NOT_TRANSFER"));
 const typed=start("typed-handoff",{owner:ownerB,mode:"ok",prerequisites:[prerequisite],bindings:typedBindings,queries});const typedResult=await finish(typed,0);success(typedResult,typed);assert.equal(typedResult.dependencies.schema,"codex-native-dependency-evidence-v2");assert.deepEqual(typedResult.dependencies.bindings.map(b=>b.name),queries);assert(!JSON.stringify(typedResult).includes("DO_NOT_TRANSFER"));
 await refuse(start("typed-wrong-query",{owner:ownerB,prerequisites:[prerequisite],bindings:typedBindings,queries:["unbound-query",queries[1]]}),"dependency-binding-mismatch");
 await refuse(start("typed-duplicate-binding",{owner:ownerB,prerequisites:[prerequisite],bindings:[typedBindings[0],typedBindings[0]],queries}),"dependency-binding-invalid");
 await refuse(start("typed-missing-match",{owner:ownerB,prerequisites:[prerequisite],bindings:[{...typedBindings[0],matchIndex:1}],queries}),"dependency-binding-mismatch");
 await refuse(start("typed-legacy",{owner:ownerB,prerequisites:[another],bindings:typedBindings,queries}),"dependency-projection-unverified");
 console.log("QUEUE_E2E_TYPED_RESULT_HANDOFF_PASS");
 // A finite dispatch invokes the actual launcher, in a separate isolated owner per job.
 const dispatch=path.join(scripts,"codex-native-dispatch.mjs"),ownerC=path.join(root,"owner-c");fs.mkdirSync(ownerC);
 const literal=(id,q)=>({taskKey:id,query:q,limit:1}),bound=(id,jobId,taskIndex,matchIndex=0)=>({taskKey:id,from:{jobId,taskIndex,matchIndex},limit:1});
 const job=(id,owner,tasks)=>({id,owner,priority:"normal",tasks});
 const producer=job("producer",ownerA,[literal("producer-a","alpha-query"),literal("producer-b","beta-query")]);
 const consumer=job("consumer",ownerB,[bound("consumer-a","producer",0),bound("consumer-b","producer",1)]);
 const finalJob=job("final",ownerC,[bound("final-a","producer",0),bound("final-b","consumer",1)]);
 const graph=(runKey,jobs)=>({schema:"codex-native-dispatch-v1",runKey,jobs});
 const planFile=(v)=>{const f=path.join(root,v.runKey+".json");fs.writeFileSync(f,JSON.stringify(v));return f};
 const execDispatch=(file,{dry=false,mode="ok",expected=0}={})=>{const r=spawnSync(process.execPath,[dispatch,"--plan",file,"--codex-entry",fake,...(dry?["--dry-run"]:[])],{cwd:root,env:{...process.env,NODE_OPTIONS:"--import="+pathToFileURL(preload).href,FIXTURE_ID:"dispatch-"+path.basename(file,".json"),FIXTURE_ROOT:root,FIXTURE_MODE:mode},encoding:"utf8",timeout:45000,windowsHide:true});assert.equal(r.status,expected,r.stdout+" "+r.stderr);return expected===1?r.stderr:JSON.parse(r.stdout)};
 const ordered=planFile(graph("dispatch-good",[finalJob,consumer,producer]));
 const dry=execDispatch(ordered,{dry:true});assert.deepEqual(dry.order,["producer","consumer","final"]);assert(!fs.existsSync(ordered+".claim"));assert(!fs.existsSync(path.join(ownerA,"native-dispatch-good-producer-manifest.json")));
 const actual=execDispatch(ordered);assert.equal(actual.status,"verified");assert.equal(actual.jobs.length,3);assert.equal(actual.jobs[2].bindings.length,2);assert.deepEqual(actual.notLaunched,[]);assert.deepEqual(read(ordered+".receipt.json"),actual);assert.equal(records().length,0);
 assert(execDispatch(ordered,{expected:1}).includes("dispatch-already-claimed"));
 const cycle=planFile(graph("dispatch-cycle",[job("producer",ownerA,[bound("cycle-a","consumer",0),literal("cycle-b","cycle-q")]),consumer]));assert(execDispatch(cycle,{expected:1}).includes("dispatch-cycle"));assert(!fs.existsSync(cycle+".claim"));
 const missing=planFile(graph("dispatch-missing",[consumer]));assert(execDispatch(missing,{expected:1}).includes("dispatch-missing-or-self-dependency"));assert(!fs.existsSync(missing+".claim"));
 const noMatch=planFile(graph("dispatch-no-match",[producer,job("consumer",ownerB,[bound("missing-a","producer",0,1),bound("missing-b","producer",1)])]));
 const missingResult=execDispatch(noMatch,{expected:2});assert.equal(missingResult.reason,"dispatch-match-missing");assert.deepEqual(missingResult.notLaunched,["consumer"]);assert(!fs.existsSync(path.join(ownerB,"native-dispatch-no-match-consumer-manifest.json")));
 setFree(GiB);const pressure=planFile(graph("dispatch-pressure",[producer,consumer]));const pressureResult=execDispatch(pressure,{expected:2});assert.equal(pressureResult.reason,"dispatch-job-deferred");assert.deepEqual(pressureResult.notLaunched,["consumer"]);assert(!started("dispatch-dispatch-pressure"));assert.equal(records().length,0);setFree(8*GiB);
 console.log("QUEUE_E2E_FINITE_DISPATCH_PASS");
 // Exercise the dispatcher itself, not just the underlying launcher.
 function startDispatch(file,mode="hold",wait=15000){
  const id="dispatch-"+path.basename(file,".json"),child=spawn(process.execPath,[dispatch,"--plan",file,"--codex-entry",fake,"--wait-ms",String(wait)],{cwd:root,env:{...process.env,NODE_OPTIONS:"--import="+pathToFileURL(preload).href,FIXTURE_ID:id,FIXTURE_ROOT:root,FIXTURE_MODE:mode},stdio:["ignore","pipe","pipe"],windowsHide:true});
  let out="",err="";child.stdout.on("data",b=>out+=b);child.stderr.on("data",b=>err+=b);
  const done=new Promise((resolve,reject)=>{child.once("error",reject);child.once("close",(code,signal)=>resolve({code,signal,out,err}))});
  const j={id,child,done};jobs.push(j);return j;
 }
 const dispatchControl=key=>path.join(ownerA,"native-"+key+"-producer-cancel.json");
 const consumerManifest=key=>path.join(ownerB,"native-"+key+"-consumer-manifest.json");
 const driftPlan=planFile(graph("dispatch-plan-drift",[producer,consumer])),driftJob=startDispatch(driftPlan);
 await waitFor(()=>started(driftJob.id));fs.appendFileSync(driftPlan," ");release(driftJob.id);
 const driftResult=await finish(driftJob,2);assert.equal(driftResult.reason,"dispatch-plan-changed");assert.deepEqual(driftResult.notLaunched,["consumer"]);assert.equal(driftResult.jobs[0].status,"verified");assert(!fs.existsSync(consumerManifest("dispatch-plan-drift")));assert.equal(records().length,0);
 setFree(GiB);const cancelPlan=planFile(graph("dispatch-cancel-wait",[producer,consumer])),cancelJob=startDispatch(cancelPlan);
 const dc=dispatchControl("dispatch-cancel-wait");await waitFor(()=>fs.existsSync(dc)&&records().some(r=>r.schema==="codex-native-admission-queue-v1"));
 fs.writeFileSync(dc+".request",JSON.stringify({schema:"codex-native-cancel-request-v1",runId:read(dc).runId}));
 const cancelledDispatch=await finish(cancelJob,2);assert.equal(cancelledDispatch.reason,"dispatch-job-unverified");assert.equal(cancelledDispatch.jobs[0].exitCode,130);assert.deepEqual(cancelledDispatch.notLaunched,["consumer"]);assert(!started(cancelJob.id));assert(!fs.existsSync(consumerManifest("dispatch-cancel-wait")));assert.equal(records().length,0);setFree(8*GiB);
 const crashPlan=planFile(graph("dispatch-crash",[producer,consumer])),crashJob=startDispatch(crashPlan,"crash");const crashDispatch=await finish(crashJob,2);
 assert.equal(crashDispatch.reason,"dispatch-job-unverified");assert.equal(crashDispatch.jobs[0].exitCode,2);assert.deepEqual(crashDispatch.notLaunched,["consumer"]);assert(!fs.existsSync(consumerManifest("dispatch-crash")));assert.equal(active().length,1);
 // The fixture is isolated; verify retention, then reset only its synthetic slot to exercise later cases.
 const crashSlot=active()[0];fs.unlinkSync(path.join(slots,crashSlot.runId+".json"));assert.equal(records().length,0);
 console.log("QUEUE_E2E_DISPATCH_DRIFT_CANCEL_CRASH_PASS");
 setFree(GiB);const blocked=start("blocked",{wait:1200,recovery:true});const br=await finish(blocked,3);assert.equal(br.admission.reason,"queue-timeout");assert(!started("blocked"));assert(!fs.existsSync(blocked.receipt));assert(!fs.existsSync(blocked.checkpoint+".prepare-claim"));assert.equal(records().length,0);
 console.log("QUEUE_E2E_PRESSURE_NO_LAUNCH_PASS");
 // Simulate interruption between durable proof and retirement: hold the exact
 // isolated mutex until the launcher reports its completed job and retained slot.
 setFree(8*GiB);const retained=start("retained");await waitFor(()=>started("retained"));
 const lock=path.join(slots,"lock");await waitFor(()=>!fs.existsSync(lock));fs.mkdirSync(lock);
 release("retained");const held=await finish(retained,0);assert.equal(held.status,"verified");assert.equal(held.admissionRetirement.released,false);assert.equal(held.admissionRetirement.reason,"admission-lock-busy");
 const id=held.admission.runId,slotFile=path.join(slots,id+".json"),proof=path.join(slots+"-terminal",id+".json");
 assert(fs.existsSync(slotFile)&&fs.existsSync(proof));
 const cmd=(owner=ownerA,receipt=retained.receipt,apply=false)=>{const args=[path.join(scripts,"codex-native-reconcile.mjs"),"--cwd",owner,"--run-id",id,"--receipt",receipt,...(apply?["--apply"]:[])];const v=spawnSync(process.execPath,args,{encoding:"utf8",timeout:5000,windowsHide:true});assert([0,3].includes(v.status),v.stderr);return JSON.parse(v.stdout)};
 assert.equal(cmd().reason,"admission-lock-busy");fs.rmdirSync(lock);
 assert.equal(cmd(ownerB).reason,"slot-identity-unverified");assert.equal(cmd(ownerA,first.receipt).reason,"receipt-path-mismatch");
 const proofBytes=fs.readFileSync(proof);fs.renameSync(proof,proof+".backup");assert.equal(cmd().reason,"terminal-proof-missing");fs.renameSync(proof+".backup",proof);
 const receiptBytes=fs.readFileSync(retained.receipt);fs.writeFileSync(retained.receipt,Buffer.concat([receiptBytes,Buffer.from(" ")]));assert.equal(cmd().reason,"terminal-proof-mismatch");fs.writeFileSync(retained.receipt,receiptBytes);
 fs.writeFileSync(proof,JSON.stringify({...JSON.parse(proofBytes),runId:"wrong"}));assert.equal(cmd().reason,"terminal-proof-mismatch");fs.writeFileSync(proof,proofBytes);
 assert.equal(cmd().status,"eligible");assert(fs.existsSync(slotFile));assert.equal(cmd(ownerA,retained.receipt,true).status,"released");assert(!fs.existsSync(slotFile));assert(fs.existsSync(proof));assert.equal(cmd(ownerA,retained.receipt,true).reason,"slot-not-found");assert.equal(records().length,0);
 console.log("QUEUE_E2E_TERMINAL_RECONCILIATION_PASS");
 setFree(8*GiB);const crash=start("crash",{mode:"crash",wait:3000});const bad=await finish(crash,2);assert.equal(bad.status,"unavailable");assert.equal(bad.admissionRetirement.released,false);assert.equal(active().length,1);
 const blockedDuplicate=start("crash-duplicate",{task:"crash",wait:2000});assert.equal((await finish(blockedDuplicate,3)).admission.reason,"duplicate-owner-task");assert(!started("crash-duplicate"));
 assert.equal(active().length,1);console.log("QUEUE_E2E_AMBIGUOUS_SLOT_RETAINED_PASS");
 const during=start("dependency-postflight",{owner:ownerB,prerequisites:[prerequisite]});await waitFor(()=>started("dependency-postflight"));fs.writeFileSync(first.receipt,Buffer.concat([original,Buffer.from(" ")]));release("dependency-postflight");const post=await finish(during,2);assert.equal(post.failure,"dependency-postflight-unverified");assert.equal(post.dependencies.status,"unavailable");assert.equal(post.admissionRetirement.released,false);assert.equal(active().length,2);fs.writeFileSync(first.receipt,original);
 console.log("QUEUE_E2E_DEPENDENCY_POSTFLIGHT_PASS");
 console.log("CODEX_NATIVE_QUEUE_E2E_PASS");
}finally{
 for(const j of jobs)if(j.child.exitCode===null&&j.child.signalCode===null){if(process.platform==="win32")spawnSync("taskkill.exe",["/pid",String(j.child.pid),"/t","/f"],{windowsHide:true});else j.child.kill("SIGKILL")}
 await Promise.allSettled(jobs.map(j=>j.done));fs.rmSync(root,{recursive:true,force:true});
}
