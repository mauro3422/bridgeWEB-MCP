import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createCodexEvidence} from "./codex-scoped-evidence.mjs";
import {beginCodexObservation,recordCodexObservation,queryCodexObservations,projectCodexObservation} from "./codex-observation-store.mjs";
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"codex-observe-"));
const paths={db:path.join(dir,"codex-observations.sqlite"),epoch:path.join(dir,"epoch.json")};
const at="2026-11-24T12:00:00.000Z",end="2026-11-24T12:00:05.000Z",now="2026-11-24T13:00:00.000Z";
function epoch(id){fs.writeFileSync(paths.epoch,JSON.stringify({schemaVersion:1,activeEpoch:id,baselineAt:"2026-11-23T00:00:00.000Z",legacyScope:"preserved"}))}
const meta=(id,ep="epoch-one")=>({runId:id,profile:"mssr",traceId:"trace-test",epoch:ep,startedAt:at});
function receipt(mode){
 const e=createCodexEvidence({requiredTool:"MSSR/mssr_capability_search"});
 if(mode==="ok")e.push(Buffer.from(JSON.stringify({type:"item.completed",item:{type:"mcp_tool_call",server:"MSSR",tool:"mssr_capability_search",status:"completed",result:{content:[{text:"PRIVATE_PAYLOAD"}]}}})+"\n"));
 e.push(Buffer.from(JSON.stringify({type:"turn.completed",...(mode==="partial"?{}:{usage:{input_tokens:100,cached_input_tokens:70,output_tokens:10}})})+"\n"));
 return e.finish({exitCode:0});
}
try{
 assert.equal(queryCodexObservations({paths,now}).status,"epoch-unavailable");
 assert.throws(()=>beginCodexObservation({profile:"mssr",paths}),/epoch unavailable/);
 epoch("epoch-one");
 assert.equal(queryCodexObservations({paths,now}).status,"no-store");
 assert.equal(beginCodexObservation({profile:"mssr",paths}).epoch,"epoch-one");
 const add=(id,mode,ep)=>recordCodexObservation(meta(id,ep),receipt(mode),{paths,endedAt:end});
 const a=add("run-one","ok");assert(a.recorded);
 add("run-one","ok");assert.throws(()=>add("run-one","missing"),/collision/);
 add("run-two","missing");add("run-three","partial");
 assert.throws(()=>projectCodexObservation(meta("run-bad"),{...receipt("ok"),uncachedInputTokens:99},end),/Invalid/);
 const nativeThreadId="01a20e96-aac6-7f62-afc9-bc803cb660c2";
 const linked=projectCodexObservation(meta("run-link"),{...receipt("ok"),nativeThreadId,threadIdentityStatus:"observed"},end);
 assert.equal(linked.nativeThreadId,nativeThreadId);
 const timed=projectCodexObservation(meta("run-timed"),{...receipt("ok"),inventoryTiming:{baseMs:21500,effectiveMs:1300,timeoutMs:45000,private:"do-not-project"}},end);
 assert.deepEqual(timed.inventoryTiming,{baseMs:21500,effectiveMs:1300,timeoutMs:45000});
 assert.throws(()=>projectCodexObservation(meta("run-bad"),{...receipt("ok"),inventoryTiming:{baseMs:-1,effectiveMs:0,timeoutMs:45000}},end),/Invalid inventory timing/);
 assert.throws(()=>projectCodexObservation(meta("run-bad"),{...receipt("ok"),inventoryTiming:{baseMs:1,effectiveMs:2,timeoutMs:60001}},end),/Invalid inventory timing/);
 assert.throws(()=>projectCodexObservation(meta("run-bad"),{...receipt("ok"),nativeThreadId:"private",threadIdentityStatus:"observed"},end),/Invalid native thread identity/);
 assert.throws(()=>projectCodexObservation(meta("run-bad"),{...receipt("ok"),nativeThreadId,threadIdentityStatus:"unavailable"},end),/Invalid native thread identity/);
 const q=queryCodexObservations({paths,now,uncachedThreshold:30});
 assert.equal(q.totals.runs,3);assert.equal(q.totals.passed,1);assert.equal(q.totals.failed,2);
 assert.equal(q.totals.usageCovered,2);assert.equal(q.totals.inputTokens,200);assert.equal(q.totals.uncachedTokens,60);
 assert.equal(q.overThreshold,2);assert.equal(q.failures[0].failure,"required-call-missing");
 assert(!JSON.stringify(q).includes("PRIVATE_PAYLOAD"));
 assert.equal(queryCodexObservations({paths,now,traceId:"trace-other"}).totals.runs,0);
 epoch("epoch-two");add("run-four","ok","epoch-two");
 assert.equal(queryCodexObservations({paths,now}).totals.runs,1);
 assert.equal(queryCodexObservations({paths,now,scope:"all"}).totals.runs,4);
 assert.equal(queryCodexObservations({paths,now,scope:"all",limit:1}).recent.length,1);
 const cli=fileURLToPath(new URL("./query-bridge-metrics.mjs",import.meta.url));
 const p=spawnSync(process.execPath,[cli,"codex","5","all","365"],{encoding:"utf8",env:{...process.env,BRIDGE_MCP_METRICS_DIR:dir,BRIDGE_MCP_MSSR_STATE:paths.epoch},timeout:5000});
 assert.equal(p.status,0,p.stderr);assert.equal(JSON.parse(p.stdout).schema,"codex-observation-summary-v1");
 console.log("CODEX_OBSERVATION_STORE_PASS");
}finally{fs.rmSync(dir,{recursive:true,force:true})}
