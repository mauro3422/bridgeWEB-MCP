import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {runNativeReuseBatch,validateNativeReuseManifest} from "./codex-native-reuse-runner.mjs";
import {planLaunch} from "./codex-scoped-launch.mjs";
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"reuse-cli-")));
try{
 const fake=path.join(root,"fake.mjs"),file=path.join(root,"batch.json");
 const tasks=[{taskKey:"task-a",query:"fixture-a",limit:1},{taskKey:"task-b",query:"fixture-b",limit:2}];
 const manifest={schema:"codex-native-reuse-batch-v1",owner:root,profile:"mssr",tasks};
 fs.writeFileSync(file,JSON.stringify(manifest));
 fs.writeFileSync(fake,`
 import readline from "node:readline";
 import fs from "node:fs";
 import path from "node:path";
 const mode=process.env.FAKE_REUSE_MODE,server="MSSR",tool="mssr_capability_search";
 if(process.argv.includes("--version"))console.log(mode==="version"?"codex-cli 0.159.0":"codex-cli 0.171.0");
 else if(process.argv.includes("list"))console.log(JSON.stringify([{name:server,enabled:true}]));
 else{
  let n=0,turnN=0,active=null;const history=new Map(),rl=readline.createInterface({input:process.stdin});
  const id=(prefix,n)=>prefix+"-1111-4111-8111-"+String(n).padStart(12,"0");
  const emit=x=>console.log(JSON.stringify(x)),reply=(id,result)=>emit({id,result}),notify=(method,params)=>emit({method,params});
  rl.on("line",line=>{const x=JSON.parse(line),p=x.params;
   if(x.method==="initialize")reply(x.id,{});
   else if(x.method==="thread/start"){n++;reply(x.id,{thread:{id:id("11111111",mode==="duplicate"?1:n)},model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:{type:"workspaceWrite"},cwd:p.cwd})}
   else if(x.method==="thread/resume"){const saved=JSON.parse(fs.readFileSync(path.join(process.cwd(),"fake-history.json"),"utf8"));n=1;turnN=saved.length;history.set(p.threadId,saved);active={threadId:p.threadId,turnId:saved.at(-1).id};reply(x.id,{thread:{id:p.threadId},model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:{type:"workspaceWrite"},cwd:p.cwd});notify("thread/tokenUsage/updated",{threadId:p.threadId,turnId:saved.at(-1).id,tokenUsage:{total:{inputTokens:20,cachedInputTokens:10,outputTokens:2}}})}
   else if(x.method==="mcpServerStatus/list")reply(x.id,{data:[{name:server,runtimeStatus:"connected",tools:mode==="missing"?{}:{[tool]:{name:tool}},toolsError:null}],nextCursor:null});
   else if(x.method==="turn/start"){
    const threadId=p.threadId,turnId=id("22222222",++turnN),args=JSON.parse(p.input[0].text.match(/arguments (\\{[^}]+\\})/)[1]);
    const item={id:"item-"+turnN,type:"mcpToolCall",server,tool,status:"completed",arguments:args,result:{structuredContent:{query:mode==="wrong"&&n===2?"wrong":args.query}},error:null};
    const turn={id:turnId,status:"completed",itemsView:"full",items:[item],error:null};
    history.set(threadId,[...(history.get(threadId)??[]),turn]);if(mode==="recovery-prepare")fs.writeFileSync(path.join(process.cwd(),"fake-history.json"),JSON.stringify(history.get(threadId)));active={threadId,turnId};reply(x.id,{turn:{id:turnId}});
    if(mode==="cancel"){notify("turn/started",{threadId,turn:{id:turnId}});return}
    notify("item/started",{threadId,turnId,item});
    notify("item/completed",{threadId:mode==="foreign"&&n===2?id("11111111",1):threadId,turnId,item});
    notify("thread/tokenUsage/updated",{threadId,turnId,tokenUsage:{total:{inputTokens:mode==="reset"?20:20*history.get(threadId).length,cachedInputTokens:mode==="reset"?10:10*history.get(threadId).length,outputTokens:mode==="reset"?2:2*history.get(threadId).length}}});
    notify("turn/completed",{threadId,turn});
   }else if(x.method==="thread/read"){const turns=structuredClone(history.get(p.threadId));if(mode==="changed-prefix"&&turnN===2)turns[0].items[0].result.structuredContent.query="changed";if(mode==="recovery-stale"||mode==="preflight-changed"&&turnN===1&&active.reads)turns[0].items[0].result.structuredContent.query="changed";active.reads=(active.reads??0)+1;reply(x.id,{thread:{id:p.threadId,turns}})}
   else if(x.method==="turn/interrupt"){reply(x.id,{});notify("turn/completed",{threadId:active.threadId,turn:{id:active.turnId,status:"interrupted"}})}
  });if(mode==="exit1")rl.on("close",()=>process.exitCode=1);if(mode==="late")rl.on("close",()=>notify("turn/started",{threadId:active.threadId,turn:{id:active.turnId}}));
 }
 `);
 const launcher=fileURLToPath(new URL("./codex-scoped-launch.mjs",import.meta.url));
 const base=["--profile","mssr","--cwd",root,"--codex-entry",fake,"--summary-only","--native-reuse-manifest",file];
 const run=(mode,extra)=>spawnSync(process.execPath,[launcher,...base,...extra],{env:{...process.env,FAKE_REUSE_MODE:mode},encoding:"utf8",timeout:25000});
 const dry=run("ok",["--dry-run"]);assert.equal(dry.status,0,dry.stderr);assert.equal(JSON.parse(dry.stdout).taskCount,2);
 for(const [mode,status,turns,verified] of [["ok",0,2,2],["missing",2,0,0],["foreign",2,2,1],["wrong",2,2,1],["duplicate",2,1,1],["exit1",2,2,2],["late",2,2,2]]){
  const dest=path.join(root,mode+".json"),r=run(mode,["--native-reuse-receipt",dest]);assert.equal(r.status,status,r.stderr+" "+r.stdout);
  const v=JSON.parse(fs.readFileSync(dest,"utf8"));assert.deepEqual(v,JSON.parse(r.stdout));assert.equal(v.turnStarts,turns);assert.equal(v.tasks.length,verified);assert.equal(v.initializeRequests,1);
  assert.equal(v.status,status===0?"verified":"unavailable");assert(!r.stdout.includes("fixture-a")&&!r.stdout.includes("fixture-b"));assert(v.cleanup.processExited);
 }
 const ok=path.join(root,"ok.json"),before=fs.readFileSync(ok,"utf8");assert.equal(run("ok",["--native-reuse-receipt",ok]).status,1);assert.equal(fs.readFileSync(ok,"utf8"),before);
 assert.equal(run("version",["--dry-run"]).status,1);
 assert.equal(run("ok",["--dry-run","--full-access"]).status,1);
 assert.throws(()=>validateNativeReuseManifest({...manifest,owner:path.dirname(root)},root),/owner/);
 assert.throws(()=>validateNativeReuseManifest({...manifest,tasks:[tasks[0],tasks[0]]},root),/distinct/);
 const plan=planLaunch({profile:"mssr",inventory:[{name:"MSSR",enabled:true}],cwd:root,fullAccess:false});
 const validated=validateNativeReuseManifest(manifest,root);
 const pre=new AbortController();pre.abort();
 const cancelled=await runNativeReuseBatch({entry:fake,cwd:root,plan,manifest:validated,signal:pre.signal});assert.equal(cancelled.status,"cancelled");assert.equal(cancelled.initializeRequests,0);assert.equal(cancelled.turnStarts,0);
 process.env.FAKE_REUSE_MODE="cancel";
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1500);
 try{const v=await runNativeReuseBatch({entry:fake,cwd:root,plan,manifest:validated,signal:controller.signal});assert.equal(v.status,"cancelled");assert.equal(v.turnStarts,1);assert.equal(v.cleanup.interrupt,"acknowledged");assert(v.cleanup.processExited);assert.equal(v.tasks.length,0)}finally{clearTimeout(timer);delete process.env.FAKE_REUSE_MODE}
 const continuation={...manifest,schema:"codex-native-same-task-v1",tasks:[tasks[0],{...tasks[1],taskKey:tasks[0].taskKey}]};
 fs.writeFileSync(file,JSON.stringify(continuation));
 const sameDry=run("ok",["--dry-run"]);assert.equal(sameDry.status,0,sameDry.stderr);assert.equal(JSON.parse(sameDry.stdout).historyMode,"one-new-persistent-thread-two-turns");
 for(const [mode,status,turns,verified] of [["same-ok",0,2,2],["reset",2,2,1],["changed-prefix",2,2,1],["preflight-changed",2,1,1]]){
  const dest=path.join(root,mode+".json"),r=run(mode,["--native-reuse-receipt",dest]);assert.equal(r.status,status,r.stdout+" "+r.stderr);
  const v=JSON.parse(fs.readFileSync(dest,"utf8"));assert.equal(v.turnStarts,turns);assert.equal(v.tasks.length,verified);assert.equal(v.rpc.filter(x=>x.method==="thread/start").length,1);assert(v.cleanup.processExited);
  if(status===0){assert.equal(v.tasks[0].threadId,v.tasks[1].threadId);assert.equal(v.tasks[0].taskKey,v.tasks[1].taskKey);assert.notEqual(v.tasks[0].turnId,v.tasks[1].turnId);assert.equal(v.tasks[1].usage.incremental.inputTokens,20);assert.equal(v.tasks[1].usage.cumulative.inputTokens,40);assert.equal(v.continuationPreflight.prefixSha256,v.tasks[1].prefix.prefixSha256)}
 }
 assert.throws(()=>validateNativeReuseManifest({...continuation,tasks},root),/distinct/);
 const checkpoint=path.join(root,"checkpoint.json");
 const flags=(phase,cp=checkpoint)=>["--native-reuse-phase",phase,"--native-reuse-checkpoint",cp];
 assert.equal(run("ok",[...flags("prepare"),"--dry-run"]).status,0);
 assert(!fs.existsSync(checkpoint)&&!fs.existsSync(checkpoint+".prepare-claim"));
 assert.equal(run("ok",[...flags("resume"),"--dry-run"]).status,1);
 const prep=run("recovery-prepare",[...flags("prepare"),"--native-reuse-receipt",path.join(root,"prepare.json")]);
 assert.equal(prep.status,0,prep.stdout+" "+prep.stderr);
 const pr=JSON.parse(prep.stdout);assert.equal(pr.turnStarts,1);assert(pr.cleanup.processExited);assert(pr.recoveryCheckpoint);
 assert.equal(run("ok",[...flags("prepare"),"--dry-run"]).status,1);
 const cpBefore=fs.readFileSync(checkpoint);
 fs.writeFileSync(file,JSON.stringify({...continuation,tasks:[continuation.tasks[0],{...continuation.tasks[1],query:"other-query"}]}));
 assert.equal(run("ok",[...flags("resume"),"--dry-run"]).status,1);
 assert(!fs.existsSync(checkpoint+".resume-claim"));
 fs.writeFileSync(file,JSON.stringify(continuation));
 const resume=run("recovery-resume",[...flags("resume"),"--native-reuse-receipt",path.join(root,"resume.json")]);
 assert.equal(resume.status,0,resume.stdout+" "+resume.stderr);
 const rr=JSON.parse(resume.stdout);assert.equal(rr.turnStarts,1);assert.equal(rr.tasks[0].threadId,pr.tasks[0].threadId);assert.notEqual(rr.tasks[0].turnId,pr.tasks[0].turnId);
 assert.equal(rr.rpc.filter(x=>x.method==="thread/start").length,0);assert.equal(rr.rpc.filter(x=>x.method==="thread/resume").length,1);
 assert.equal(rr.tasks[0].usage.incremental.inputTokens,20);assert.equal(rr.continuationPreflight.prefixSha256,rr.tasks[0].prefix.prefixSha256);
 assert(fs.existsSync(checkpoint+".resume-claim"));assert.deepEqual(fs.readFileSync(checkpoint),cpBefore);
 assert.equal(run("ok",[...flags("resume"),"--dry-run"]).status,1);
 const stale=path.join(root,"stale.json");
 assert.equal(run("recovery-prepare",[...flags("prepare",stale),"--native-reuse-receipt",path.join(root,"stale-prepare.json")]).status,0);
 const sr=run("recovery-stale",[...flags("resume",stale),"--native-reuse-receipt",path.join(root,"stale-resume.json")]);
 assert.equal(sr.status,2,sr.stdout+" "+sr.stderr);assert.equal(JSON.parse(sr.stdout).turnStarts,0);assert(fs.existsSync(stale+".resume-claim"));
 assert.equal(run("ok",[...flags("resume",stale),"--dry-run"]).status,1);
 console.log("CODEX_NATIVE_REUSE_CLI_PASS");
}finally{fs.rmSync(root,{recursive:true,force:true})}
