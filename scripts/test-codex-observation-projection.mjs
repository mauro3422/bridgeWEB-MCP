import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import vm from "node:vm";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {DatabaseSync} from "node:sqlite";
import {createCodexEvidence} from "./codex-scoped-evidence.mjs";
import {recordCodexObservation} from "./codex-observation-store.mjs";
const root=process.cwd(),temp=fs.mkdtempSync(path.join(os.tmpdir(),"bridge-codex-projection-"));
const data=path.join(temp,"data"),logs=path.join(temp,"logs");
fs.mkdirSync(data);fs.mkdirSync(logs);
const paths={db:path.join(data,"codex-observations.sqlite"),epoch:path.join(data,"mssr-observability-state.json")};
Object.assign(process.env,{BRIDGE_MCP_METRICS_DIR:data,BRIDGE_MCP_LOG_DIR:logs,BRIDGE_MCP_MSSR_STATE:paths.epoch,BRIDGE_MCP_METRICS_SQLITE:path.join(data,"metrics.sqlite"),BRIDGE_MCP_MSSR_EVENTS_JSONL:path.join(logs,"mssr-events.jsonl"),BRIDGE_MCP_MSSR_INGEST_TOKEN_FILE:path.join(data,"mssr-ingest.token"),BRIDGE_MCP_DASHBOARD_SNAPSHOT_STATE:path.join(data,"dashboard-cache.json"),BRIDGE_MCP_SKILL_HEALTH_PATH:path.join(data,"skill-health.json"),BRIDGE_MCP_PROJECT_HEALTH_PATH:path.join(data,"project-health.json"),BRIDGE_MCP_PROJECT_HEALTH_ROOT:temp,BRIDGE_MCP_RUNTIME_HEALTH_PATH:path.join(data,"runtime-health.json"),BRIDGE_MCP_PROJECT_SITUATION_PATH:path.join(data,"project-situation.json"),BRIDGE_MCP_PROJECT_SITUATION_ROOT:temp,BRIDGE_MCP_CONTEXT_INVENTORY_STATE:path.join(data,"context-inventory.json"),BRIDGE_MCP_NOTICE_PERSISTENCE_ENABLED:"0"});
let child;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 const epoch="trace-contract-v1-fixture-01",now=new Date().toISOString();
 fs.writeFileSync(paths.epoch,JSON.stringify({schemaVersion:1,contractVersion:"trace-contract-v1",activeEpoch:epoch,baselineAt:now,createdAt:now,legacyScope:"preserved"}));
 const {queryCodexObservationProjection:q}=await import("../dist/codex-observation-projection.js");
 assert.equal((await q()).status,"no-store");
 function receipt(success,usage=true){
   const e=createCodexEvidence({requiredTool:"MSSR/mssr_capability_search"});
   if(success)e.push(Buffer.from(JSON.stringify({type:"item.completed",item:{type:"mcp_tool_call",server:"MSSR",tool:"mssr_capability_search",status:"completed",result:{content:[{text:"PRIVATE_PAYLOAD"}]}}})+"\n"));
   e.push(Buffer.from(JSON.stringify({type:"turn.completed",...(usage?{usage:{input_tokens:100,cached_input_tokens:70,output_tokens:10}}:{})})+"\n"));
   return e.finish({exitCode:0});
 }
 const traceId="mssr-test-codex-fixture";
 for(const [id,success,usage] of [["run-fixture-1",true,true],["run-fixture-2",false,true],["run-fixture-3",false,false]])recordCodexObservation({runId:id,profile:"mssr",traceId,epoch,startedAt:now},receipt(success,usage),{paths});
 const query={scope:"active",days:30,limit:200,traceId,uncachedThreshold:30};
 const result=await q(query);
 assert.equal(result.status,"ready");assert.equal(result.limit,20);assert.equal(result.totals.runs,3);assert.equal(result.totals.usageCovered,2);assert.equal(result.totals.uncachedTokens,60);assert.equal(result.overThreshold,2);
 assert(!JSON.stringify(result).includes("PRIVATE_PAYLOAD"));
 const [a,b,c]=await Promise.all([q(),q(),q()]);assert.equal(c.status,"busy");assert.equal(a.status,"ready");assert.equal(b.status,"ready");
 await assert.rejects(q({days:366}),/bound/);await assert.rejects(q({traceId:"../bad"}),/traceId/);
 fs.renameSync(paths.db,paths.db+".bak");fs.writeFileSync(paths.db,"broken db");
 assert.equal((await q()).status,"unavailable");fs.rmSync(paths.db);fs.renameSync(paths.db+".bak",paths.db);
 const {dashboardScript}=await import("../dist/dashboard/script.js");
 const {dashboardMarkup}=await import("../dist/dashboard/markup.js");
 new vm.Script(dashboardScript);
 for(const id of ["codex-observation-runs","codex-observation-input","codex-observation-coverage","codex-observation-groups"])assert(dashboardMarkup.includes('id="'+id+'"'));
 const start=dashboardScript.indexOf("function renderCodexObservations("),end=dashboardScript.indexOf("function updateMssr(",start);
 assert(start>=0&&end>start);
 const labels={},target={innerHTML:""},ctx=vm.createContext({data:result,labels,target,setText:(k,v)=>labels[k]=v,setPill:()=>{},num:v=>String(v),esc:v=>String(v).replaceAll("<","&lt;"),byId:()=>target});
 vm.runInContext(dashboardScript.slice(start,end)+"\nrenderCodexObservations(data);",ctx);
 assert.equal(labels["codex-observation-runs"],"3");assert.equal(labels["codex-observation-coverage"],"2 / 3 con uso completo");assert(target.innerHTML.includes("MSSR/mssr_capability_search"));
 ctx.data={status:"unavailable"};vm.runInContext("renderCodexObservations(data)",ctx);assert.equal(labels["codex-observation-input"],"—");
 const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once("error",reject);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p));});});
 child=spawn(process.execPath,[path.join(root,"dist/http.js")],{cwd:root,stdio:["ignore","ignore","pipe"],env:{...process.env,BRIDGE_MCP_HTTP_HOST:"127.0.0.1",BRIDGE_MCP_HTTP_PORT:String(port),BRIDGE_MCP_HTTP_PATH:"/mcp"}});
 let stderr="";child.stderr.on("data",b=>{stderr=(stderr+b).slice(-3000)});
 const base="http://127.0.0.1:"+port;let ready=false;
 for(let i=0;i<200;i++){try{const r=await fetch(base+"/readyz",{signal:AbortSignal.timeout(500)});if(r.ok&&await r.text()==="ready"){ready=true;break}}catch{}if(child.exitCode!==null)break;await sleep(100)}
 assert(ready,"isolated server not ready: "+stderr);
 const headers={"content-type":"application/json","mcp-protocol-version":"2026-07-28","mcp-method":"tools/call","mcp-name":"mssr_observatory_query"};
 async function call(id,args,name="mssr_observatory_query"){
   const response=await fetch(base+"/mcp",{method:"POST",headers:{...headers,"mcp-name":name},signal:AbortSignal.timeout(20000),body:JSON.stringify({jsonrpc:"2.0",id,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{name:"codex-projection-fixture",version:"1.0.0"},"io.modelcontextprotocol/clientCapabilities":{}}}})});
   const body=await response.json();assert.equal(response.status,200,JSON.stringify(body).slice(0,500));assert(!body.error&&body.result?.isError!==true,JSON.stringify(body).slice(0,500));
   return JSON.parse(body.result.content.find(x=>x.type==="text").text);
 }
 const probe=(async()=>{const times=[];for(let i=0;i<25;i++){const a=performance.now(),r=await fetch(base+"/readyz",{signal:AbortSignal.timeout(1000)});assert.equal(await r.text(),"ready");times.push(performance.now()-a);await sleep(20)}return times})();
 const [mcp,summaryResponse,times]=await Promise.all([call(1,{kind:"codex",...query}),fetch(base+"/api/mssr/summary?scope=active",{signal:AbortSignal.timeout(30000)}),probe]);
 assert.equal(mcp.status,"ready");assert.equal(mcp.totals.runs,3);assert.equal(mcp.overThreshold,2);
 assert.equal(summaryResponse.status,200);const summary=await summaryResponse.json();assert.equal(summary.codexObservations?.totals?.runs,3);assert.equal(summary.codexObservations?.totals?.usageCovered,2);
 const delegated=(id,arguments_,control)=>call(id,{toolName:"mssr_observatory_query",arguments:arguments_,...(control?{traceId:control}:{})},"bridge_tool_query").then(v=>v.result);
 const missingTrace="trace-projection-not-present";
 const explicit=await delegated(3,{kind:"codex",traceId},traceId);
 assert.equal(explicit.traceId,traceId,"Delegated explicit filter must survive control trace equality");
 assert.equal(explicit.totals.runs,3);
 const nestedOnly=await delegated(4,{kind:"codex",traceId:missingTrace});
 assert.equal(nestedOnly.traceId,missingTrace);assert.equal(nestedOnly.totals.runs,0);
 const distinct=await delegated(5,{kind:"codex",traceId:missingTrace},traceId);
 assert.equal(distinct.traceId,missingTrace);assert.equal(distinct.totals.runs,0);
 const unfiltered=await delegated(6,{kind:"codex"},missingTrace);
 assert.equal(unfiltered.traceId,null);assert.equal(unfiltered.totals.runs,3);
 // The historical filter must not be recorded as the caller's control trace.
 let metricRows=[];
 for(let i=0;i<80;i++){
   const db=new DatabaseSync(path.join(data,"metrics.sqlite"),{readOnly:true});
   try{metricRows=db.prepare("SELECT trace_id FROM tool_calls WHERE tool='bridge_tool_query' ORDER BY started_at,id").all()}finally{db.close()}
   if(metricRows.length>=4)break;
   await sleep(50);
 }
 assert.equal(metricRows.length,4);
 assert.equal(metricRows[0].trace_id,traceId);
 assert.equal(metricRows[1].trace_id,null);
 assert.equal(metricRows[2].trace_id,traceId);
 assert.equal(metricRows[3].trace_id,missingTrace);
 const old=await call(2,{kind:"status"});assert.notEqual(old.schema,"codex-observation-summary-v1");
 const html=await fetch(base+"/dashboard",{signal:AbortSignal.timeout(3000)}).then(r=>r.text());assert(html.includes("codex-observation-groups"));
 console.log("CODEX_OBSERVATION_PROJECTION_PASS "+JSON.stringify({runs:mcp.totals.runs,usageCovered:mcp.totals.usageCovered,readySamples:times.length,readyMaxMs:Math.max(...times),mcpBytes:Buffer.byteLength(JSON.stringify(mcp)),dashboardProjection:true}));
}finally{
 if(child&&child.exitCode===null){child.kill();await Promise.race([once(child,"exit"),sleep(3000)])}
 fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
