import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const root=fs.mkdtempSync(path.join(os.tmpdir(),"native-audit-cli-"));
try{
 const cli=path.join(root,"fake.mjs"),prompt=path.join(root,"prompt.txt"),spec=path.join(root,"spec.json");
 fs.writeFileSync(prompt,"PRIVATE_PROMPT_FIXTURE");fs.writeFileSync(spec,JSON.stringify({arguments:{limit:1},resultEquals:{"/ok":true}}));
 fs.writeFileSync(cli,`
 import readline from "node:readline";
 import fs from "node:fs";
 const mode=process.env.FAKE_MODE,threadId="01a20ebe-e6fb-79c2-af79-de2777bf578e",turnId="01a20ebe-f0e1-7443-9525-24b778f76d22",tool="mssr_capability_search";
 if(process.argv.includes("--version"))console.log(mode==="bad-version"?"codex-cli 0.159.0":"codex-cli 0.171.0");
 else if(process.argv.includes("list"))console.log(JSON.stringify([{name:"MSSR",enabled:true}]));
 else{
  const rl=readline.createInterface({input:process.stdin});
  const emit=x=>console.log(JSON.stringify(x)),reply=(id,result)=>emit({id,result}),notify=(method,params)=>emit({method,params});
  const item={id:"fixture-item",type:"mcpToolCall",server:"MSSR",tool,status:"completed",arguments:{limit:1},result:{content:[{type:"text",text:"PRIVATE_RESULT"}],structuredContent:{ok:true}},error:null};
  const turn={id:turnId,status:"completed",itemsView:"full",items:[item],error:null};
  rl.on("line",line=>{const x=JSON.parse(line),p=x.params;
   if(x.method==="initialize")reply(x.id,{});
   else if(x.method==="thread/start")reply(x.id,{thread:{id:threadId},model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:{type:"dangerFullAccess"},cwd:p.cwd});
   else if(x.method==="mcpServerStatus/list")reply(x.id,{data:[{name:"MSSR",runtimeStatus:"connected",tools:mode==="missing"?{}:{[tool]:{name:tool}},toolsError:null}],nextCursor:null});
   else if(x.method==="turn/start"){
    if(mode==="missing")throw Error("must not start turn");
    reply(x.id,{turn:{id:turnId}});
    if(mode==="cancel"){fs.writeFileSync(process.env.FAKE_MARKER,"started");return}
    notify("item/started",{threadId,turnId,item});
    notify("item/completed",{threadId:mode==="foreign"?"01a20ebf-429c-73d1-84dd-487a4f0133b5":threadId,turnId,item});
    if(mode==="duplicate")notify("item/completed",{threadId,turnId,item:{...item,arguments:{limit:2}}});
    notify("thread/tokenUsage/updated",{threadId,turnId,tokenUsage:{total:{inputTokens:9,cachedInputTokens:4,outputTokens:2}}});
    notify("turn/completed",{threadId,turn:{id:turnId,status:"completed",itemsView:"summary",items:[]}});
   }else if(x.method==="thread/read")reply(x.id,{thread:{id:threadId,turns:[mode==="extra"?{...turn,items:[item,{id:"extra",type:"commandExecution"}]}:turn]}});
   else if(x.method==="turn/interrupt"){reply(x.id,{});if(mode==="cancel")notify("turn/completed",{threadId,turn:{id:turnId,status:"interrupted",itemsView:"summary",items:[]}})}
  });
 }
 `);
 const launcher=fileURLToPath(new URL("./codex-scoped-launch.mjs",import.meta.url));
 const base=["--profile","mssr","--cwd",root,"--codex-entry",cli,"--prompt-file",prompt,"--full-access","--summary-only","--require-tool","MSSR/mssr_capability_search","--expect-call-file",spec];
 const launch=(mode,args)=>spawnSync(process.execPath,[launcher,...base,...args],{env:{...process.env,FAKE_MODE:mode},encoding:"utf8",timeout:18000});
 const flags=dest=>["--native-audit","--native-audit-receipt",dest];
 for(const [mode,code,status] of [["ok",0,"verified"],["missing",2,"blocked-before-turn"],["foreign",2,"unavailable"],["duplicate",2,"unavailable"],["extra",2,"unavailable"]]){
  const dest=path.join(root,mode+".json"),r=launch(mode,flags(dest));assert.equal(r.status,code,r.stderr+" "+r.stdout);
  const v=JSON.parse(fs.readFileSync(dest,"utf8"));assert.deepEqual(JSON.parse(r.stdout),v);assert.equal(v.status,status);
  assert(!r.stdout.includes("PRIVATE")&&!r.stderr.includes("PRIVATE"));
  if(mode==="ok"){assert(v.sameThread&&v.receipt.gatePassed&&v.cleanup.processExited&&v.cleanup.stdioClosed);assert.deepEqual(v.rpcTimings.map(x=>x.method),["initialize","thread/start","mcpServerStatus/list","turn/start","thread/read"]);assert(v.rpcTimings.every(x=>x.outcome==="completed"&&x.elapsedMs>=0&&x.timeoutMs===30000));assert.equal(Object.values(v.stderrPhases).reduce((a,b)=>a+b,0),v.stderrBytes);assert.equal(v.finalLedger.coverage,"full-ledger-reconciled");assert.equal(v.receipt.resultChecksPassed,1)}
  if(mode==="missing")assert.equal(v.turnStartRequests,0);
  if(mode==="extra")assert.equal(v.finalLedger.reason,"unexpected-action-count");
 }
 const fresh=path.join(root,"fresh.json"),existing=path.join(root,"ok.json");
 assert.equal(launch("ok",["--native-audit"]).status,1);
 assert.equal(launch("ok",["--native-audit-receipt",fresh]).status,1);
 assert.equal(launch("ok",[...flags(fresh),"--record-observation"]).status,1);
 assert.equal(launch("bad-version",flags(fresh)).status,1);
 assert(!fs.existsSync(fresh));
 const before=fs.readFileSync(existing,"utf8");assert.equal(launch("ok",flags(existing)).status,1);assert.equal(fs.readFileSync(existing,"utf8"),before);
 const epochPath=path.join(root,"native-epoch.json"),metricDir=path.join(root,"native-metrics"),savedMetrics=process.env.BRIDGE_MCP_METRICS_DIR,savedEpoch=process.env.BRIDGE_MCP_MSSR_STATE;
 try{
  process.env.BRIDGE_MCP_METRICS_DIR=metricDir;process.env.BRIDGE_MCP_MSSR_STATE=epochPath;
  const recordFlags=dest=>[...flags(dest),"--record-native-observation","--observation-trace","trace-native-test"];
  const missingEpoch=path.join(root,"missing-epoch.json");
  assert.equal(launch("ok",recordFlags(missingEpoch)).status,1);assert(!fs.existsSync(missingEpoch));
  fs.writeFileSync(epochPath,JSON.stringify({schemaVersion:1,activeEpoch:"epoch-native-test",baselineAt:new Date().toISOString(),legacyScope:"preserved"}));
  for(const [mode,exitCode] of [["ok",0],["missing",2]]){
   const dest=path.join(root,"record-"+mode+".json"),run=launch(mode,recordFlags(dest));assert.equal(run.status,exitCode,run.stderr+" "+run.stdout);
   const v=JSON.parse(fs.readFileSync(dest,"utf8"));assert(v.observation.recorded);assert.equal(v.observation.transport,"app-server");
  }
  const {queryNativeObservations}=await import("./codex-native-observation-store.mjs");
  const summary=queryNativeObservations({traceId:"trace-native-test"});assert.equal(summary.totals.runs,2);assert.equal(summary.totals.verified,1);assert.equal(summary.totals.blocked,1);
  assert.equal(summary.totals.usageCovered,1);assert.equal(summary.totals.inputTokens,9);assert(!fs.existsSync(path.join(metricDir,"codex-observations.sqlite")));
  const dbPath=path.join(metricDir,"codex-native-audits.sqlite");fs.rmSync(dbPath);fs.mkdirSync(dbPath);
  const failurePath=path.join(root,"native-store-failure.json"),failedRecord=launch("ok",recordFlags(failurePath));
  assert.equal(failedRecord.status,3,failedRecord.stderr+" "+failedRecord.stdout);
  assert.equal(JSON.parse(fs.readFileSync(failurePath,"utf8")).observation.recorded,false);
 }finally{if(savedMetrics===undefined)delete process.env.BRIDGE_MCP_METRICS_DIR;else process.env.BRIDGE_MCP_METRICS_DIR=savedMetrics;if(savedEpoch===undefined)delete process.env.BRIDGE_MCP_MSSR_STATE;else process.env.BRIDGE_MCP_MSSR_STATE=savedEpoch}
 const {runNativeAudit}=await import("./codex-native-audit.mjs");
 const {planLaunch}=await import("./codex-scoped-launch.mjs");
 const nativeArgs={entry:cli,cwd:root,plan:planLaunch({profile:"mssr",cwd:root,fullAccess:true,inventory:[{name:"MSSR",enabled:true}]}),prompt:Buffer.from("PRIVATE_PROMPT_FIXTURE"),requiredTool:"MSSR/mssr_capability_search",expectedCall:JSON.parse(fs.readFileSync(spec,"utf8"))};
 const previousMode=process.env.FAKE_MODE,previousMarker=process.env.FAKE_MARKER;
 try{
  const pre=new AbortController();pre.abort();
  const blocked=await runNativeAudit({...nativeArgs,signal:pre.signal});
  assert.equal(blocked.status,"cancelled");assert.equal(blocked.turnStartRequests,0);assert(blocked.cleanup.processExited);
  const active=new AbortController(),marker=path.join(root,"cancel-marker");
  process.env.FAKE_MODE="cancel";process.env.FAKE_MARKER=marker;
  let timedOut=false;
  const started=Date.now(),poll=setInterval(()=>{if(fs.existsSync(marker))active.abort();else if(Date.now()-started>5000){timedOut=true;active.abort()}},20);
  let cancelled;
  try{cancelled=await runNativeAudit({...nativeArgs,signal:active.signal})}finally{clearInterval(poll)}
  assert(!timedOut);assert.equal(cancelled.status,"cancelled");assert.equal(cancelled.turnStartRequests,1);
  assert.equal(cancelled.finalTurnStatus,"interrupted");assert.equal(cancelled.cleanup.interrupt,"acknowledged");
  assert(cancelled.cleanup.processExited&&!cancelled.cleanup.forced);assert(!cancelled.receipt?.gatePassed);
 }finally{if(previousMode===undefined)delete process.env.FAKE_MODE;else process.env.FAKE_MODE=previousMode;if(previousMarker===undefined)delete process.env.FAKE_MARKER;else process.env.FAKE_MARKER=previousMarker}
 console.log("CODEX_NATIVE_AUDIT_CLI_PASS");
}finally{fs.rmSync(root,{recursive:true,force:true})}
