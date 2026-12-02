import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root=fs.mkdtempSync(path.join(os.tmpdir(),"scoped-evidence-"));
const epoch=path.join(root,"epoch.json");
try {
  const cli=path.join(root,"fake.mjs"), prompt=path.join(root,"prompt.txt");
  fs.writeFileSync(prompt,"fixture only");
  fs.writeFileSync(cli,`
    if(process.argv.includes("list")) {
      if(process.env.FAKE_MODE==="inventory-exit"){console.error("PRIVATE_INVENTORY");process.exit(7)}
      if(process.env.FAKE_MODE==="inventory-invalid"){console.log("PRIVATE_INVALID");process.exit(0)}
      if(process.env.FAKE_MODE==="effective-exit"&&process.argv.includes("approvals_reviewer=auto_review")){console.error("PRIVATE_EFFECTIVE");process.exit(8)}
      console.log(JSON.stringify([{name:"MSSR",enabled:true}]));
    }
    else { process.stdin.resume(); process.stdin.on("end",()=>{
      if(process.env.FAKE_MODE==="ok")console.log(JSON.stringify({type:"item.completed",item:{type:"mcp_tool_call",server:"MSSR",tool:"mssr_capability_search",arguments:{limit:0},status:"completed",error:null,result:{content:[{text:"PRIVATE_FIXTURE"}],structured_content:{ok:true,total:50}}}}));
      console.error("PRIVATE_STDERR");
      console.log(JSON.stringify({type:"turn.completed",usage:{input_tokens:9,cached_input_tokens:4,output_tokens:2}}));
    }); }
  `);
  const launcher=fileURLToPath(new URL("./codex-scoped-launch.mjs",import.meta.url));
  function run(mode,extra=[]) {return spawnSync(process.execPath,[launcher,"--profile","mssr","--cwd",root,"--prompt-file",prompt,"--codex-entry",cli,"--summary-only","--require-tool","MSSR/mssr_capability_search",...extra],{env:{...process.env,FAKE_MODE:mode,BRIDGE_MCP_METRICS_DIR:root,BRIDGE_MCP_MSSR_STATE:epoch},encoding:"utf8",timeout:15000});}
  for(const [mode,stage,reason] of [["inventory-exit","base","nonzero-exit"],["inventory-invalid","base","invalid-json"],["effective-exit","effective","nonzero-exit"]]){
    const r=run(mode);
    assert.equal(r.status,1);assert.equal(r.stdout,"");
    const diagnostic=JSON.parse(r.stderr.match(/Codex inventory preflight (.+)/)[1]);
    assert.equal(diagnostic.stage,stage);assert.equal(diagnostic.reason,reason);
    assert(!r.stderr.includes("PRIVATE"));
  }
  const {inventoryFailure}=await import("./codex-scoped-launch.mjs");
  assert.equal(inventoryFailure("base",{error:{code:"ETIMEDOUT"},stdout:"secret"},15000).reason,"timeout");
  assert.equal(inventoryFailure("effective",{error:{code:"ENOBUFS"}},15).reason,"output-limit");
  for(const value of ["999","60001","bad","1000.5"])assert.equal(run("ok",["--inventory-timeout-ms",value]).status,1);
  assert.equal(run("ok",["--inventory-timeout-ms","45000"]).status,0);
  assert.equal(run("ok",["--exact-discovery-name","mcp__MSSR__mssr_capability_search"]).status,0);
  for(const name of ["mcp__MSSR__other","mcp__OTHER__mssr_capability_search","bad name"])assert.equal(run("ok",["--exact-discovery-name",name]).status,1);
  const {exactDiscoveryPrompt}=await import("./codex-scoped-launch.mjs");
  const composed=exactDiscoveryPrompt(Buffer.from("original fixture"),"MSSR/mssr_capability_search","mcp__MSSR__mssr_capability_search").toString("utf8");
  assert(composed.endsWith("original fixture")&&composed.includes("at most its one schema"));
  assert.throws(()=>exactDiscoveryPrompt(Buffer.from("fixture"),"MSSR/mssr_capability_search","mcp__OTHER__mssr_capability_search"));
  const ok=run("ok"), bad=run("empty");
  assert.equal(ok.status,0,ok.stderr); assert.equal(bad.status,2,bad.stderr);
  const good=JSON.parse(ok.stdout), fail=JSON.parse(bad.stdout);
  assert(good.gatePassed&&good.requiredToolCompleted===1&&good.stderrBytes>0);
  assert(Number.isSafeInteger(good.inventoryTiming.baseMs)&&good.inventoryTiming.baseMs>=0);
  assert(Number.isSafeInteger(good.inventoryTiming.effectiveMs)&&good.inventoryTiming.effectiveMs>=0);
  assert.equal(good.inventoryTiming.timeoutMs,15000);
  assert(!fail.gatePassed&&fail.requiredToolCompleted===0&&fail.exitCode===0);
  assert(!ok.stdout.includes("PRIVATE")&&!ok.stderr.includes("PRIVATE"));
  const invalid=run("ok",["--dry-run","--provider","absent"]);
  assert.notEqual(invalid.status,0);
  const dry=spawnSync(process.execPath,[launcher,"--profile","mssr","--cwd",root,"--codex-entry",cli,"--dry-run","--require-tool","MSSR/mssr_capability_search","--summary-only"],{encoding:"utf8",timeout:15000});
  assert.equal(dry.status,0,dry.stderr);assert.equal(JSON.parse(dry.stdout).requiredTool,"MSSR/mssr_capability_search");
  const foreign=spawnSync(process.execPath,[launcher,"--profile","mssr","--cwd",root,"--codex-entry",cli,"--dry-run","--require-tool","OTHER/tool"],{encoding:"utf8",timeout:15000});
  assert.notEqual(foreign.status,0);
  const spec=path.join(root,"spec.json");
  fs.writeFileSync(spec,JSON.stringify({arguments:{limit:0},resultEquals:{"/ok":true,"/total":50}}));
  const exact=run("ok",["--expect-call-file",spec]);
  assert.equal(exact.status,0,exact.stderr);
  assert.equal(JSON.parse(exact.stdout).resultChecksPassed,2);
  fs.writeFileSync(spec,JSON.stringify({arguments:{limit:1},resultEquals:{"/ok":true}}));
  const wrong=run("ok",["--expect-call-file",spec]);
  assert.equal(wrong.status,2,wrong.stderr);assert.equal(JSON.parse(wrong.stdout).argumentsMatched,0);
  fs.writeFileSync(spec,"not json");
  assert.notEqual(run("ok",["--expect-call-file",spec]).status,0);
  const opts=["--record-observation","--observation-trace","trace-fixture"];
  assert.notEqual(run("ok",opts).status,0);assert(!fs.existsSync(path.join(root,"codex-observations.sqlite")));
  fs.writeFileSync(epoch,JSON.stringify({schemaVersion:1,activeEpoch:"epoch-fixture",baselineAt:"2026-01-01T00:00:00.000Z",legacyScope:"preserved"}));
  const persisted=run("ok",opts), failed=run("empty",opts);
  assert.equal(persisted.status,0,persisted.stderr);assert.equal(failed.status,2,failed.stderr);
  assert(JSON.parse(persisted.stdout).observation.recorded&&JSON.parse(failed.stdout).observation.recorded);
  const {queryCodexObservations}=await import("./codex-observation-store.mjs");
  const q=queryCodexObservations({paths:{db:path.join(root,"codex-observations.sqlite"),epoch},traceId:"trace-fixture"});
  assert.equal(q.totals.runs,2);assert.equal(q.totals.failed,1);assert.equal(q.totals.uncachedTokens,10);
  assert(!JSON.stringify(q).includes("PRIVATE"));
  // A storage failure must not be reported as successful observation.
  fs.rmSync(path.join(root,"codex-observations.sqlite"),{force:true});
  fs.mkdirSync(path.join(root,"codex-observations.sqlite"));
  const noStore=run("ok",opts);
  assert.equal(noStore.status,3,noStore.stderr);
  const noStoreReceipt=JSON.parse(noStore.stdout);
  assert(noStoreReceipt.gatePassed&&!noStoreReceipt.observation.recorded);
  console.log("CODEX_SCOPED_EVIDENCE_CLI_PASS");
} finally {fs.rmSync(root,{recursive:true,force:true});}
