import assert from "node:assert/strict";
import fs from "node:fs/promises";import path from "node:path";import os from "node:os";import net from "node:net";import {spawn} from "node:child_process";import {pathToFileURL} from "node:url";import {performance} from "node:perf_hooks";
import {waitIsolatedHttpReady} from "../../scripts/wait-isolated-http-ready.mjs";import {publish} from "./publish.mjs";
const dist=path.resolve(process.argv[2]||"dist"),imp=f=>import(pathToFileURL(path.join(dist,f)).href),temp=await fs.mkdtemp(path.join(os.tmpdir(),"app-http-load-"));
let child,stderr="",id=0;
const data=path.join(temp,"data"),logs=path.join(temp,"logs");await fs.mkdir(data);await fs.mkdir(logs);
const reserve=net.createServer();await new Promise((resolve,reject)=>{reserve.once("error",reject);reserve.listen(0,"127.0.0.1",resolve)});const port=reserve.address().port;await new Promise(r=>reserve.close(r));const base="http://127.0.0.1:"+port;
const env={...process.env,BRIDGE_MCP_ALLOWED_ROOTS:temp,BRIDGE_MCP_HTTP_HOST:"127.0.0.1",BRIDGE_MCP_HTTP_PORT:String(port),BRIDGE_MCP_HTTP_PATH:"/mcp",BRIDGE_MEDIA_RECEIPT_DB:path.join(data,"media-receipts.sqlite"),BRIDGE_MCP_METRICS_DIR:data,BRIDGE_MCP_LOG_DIR:logs,BRIDGE_MCP_METRICS_SQLITE:path.join(data,"metrics.sqlite"),BRIDGE_MCP_MSSR_EVENTS_JSONL:path.join(logs,"events.jsonl"),BRIDGE_MCP_MSSR_INGEST_TOKEN_FILE:path.join(data,"ingest.token"),BRIDGE_MCP_SKILL_HEALTH_PATH:path.join(data,"skill-health.json"),BRIDGE_MCP_PROJECT_HEALTH_PATH:path.join(data,"project-health.json"),BRIDGE_MCP_PROJECT_HEALTH_ROOT:temp,BRIDGE_MCP_RUNTIME_HEALTH_PATH:path.join(data,"runtime-health.json"),BRIDGE_MCP_PROJECT_SITUATION_PATH:path.join(data,"project-situation.json"),BRIDGE_MCP_PROJECT_SITUATION_ROOT:temp,BRIDGE_APP_RUNTIME_MANIFEST:path.join(temp,"v1","manifest.json"),BRIDGE_APP_RUNTIME_V2_MANIFEST:path.join(temp,"v2","manifest.json")};
const v1=await imp("app-runtime.js"),v2=await imp("app-runtime-v2.js"),fixtures=[];
for(const [version,mod,filename] of [["v1",v1,env.BRIDGE_APP_RUNTIME_MANIFEST],["v2",v2,env.BRIDGE_APP_RUNTIME_V2_MANIFEST]]){
 await fs.mkdir(path.dirname(filename));const sample=JSON.parse(await fs.readFile(new URL(version==="v1"?"./manifest.example.json":"./d4/manifest.example.json",import.meta.url))),parse=mod.parseAppManifest,make=value=>{const s=structuredClone(sample);s.apps[0].components[0].value=value;return Buffer.from(JSON.stringify(s))},opts={filename,parse};
 const first=await publish({...opts,expected:"absent",candidate:make("initial-"+version)});fixtures.push({version,opts,make,revision:first.revision,value:"initial-"+version,tool:version==="v1"?"app_runtime_read":"app_runtime_v2_read"});
}
function decode(body){try{return JSON.parse(body)}catch{const l=body.split(/\r?\n/).find(l=>l.startsWith("data: ")&&l.includes('"id"'));if(l)return JSON.parse(l.slice(6));throw Error("RPC invalid: "+body.slice(0,300))}}
async function rpc(method,params,modern,session,notification=false){
 const headers={"Content-Type":"application/json",Accept:"application/json, text/event-stream"},n=++id;
 if(modern){headers["Mcp-Protocol-Version"]="2026-07-28";headers["Mcp-Method"]=method;if(method==="tools/call")headers["Mcp-Name"]=params.name;if(method==="resources/read")headers["Mcp-Name"]=params.uri;params={...params,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{name:"app-runtime-load",version:"1.0.0"}}}}else if(session){headers["Mcp-Session-Id"]=session;headers["Mcp-Protocol-Version"]="2025-06-18"}
 const r=await fetch(base+"/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",...(notification?{}:{id:n}),method,params}),signal:AbortSignal.timeout(15000)}),body=await r.text();if(notification){assert.ok(r.ok);return null}
 assert.equal(r.status,200,body.slice(0,300));const msg=decode(body);assert.equal(msg.id,n);assert.ok(!msg.error,JSON.stringify(msg.error));return {result:msg.result,session:r.headers.get("mcp-session-id")};
}
const stats=a=>{a.sort((x,y)=>x-y);return {n:a.length,p50:+a[Math.floor((a.length-1)*.5)].toFixed(2),p95:+a[Math.floor((a.length-1)*.95)].toFixed(2),max:+a.at(-1).toFixed(2)}};
try{
 child=spawn(process.execPath,[path.join(dist,"http.js")],{cwd:temp,env,stdio:["ignore","ignore","pipe"],windowsHide:true});child.stderr.on("data",c=>{stderr=(stderr+c.toString()).slice(-8000)});
 await waitIsolatedHttpReady({child,baseUrl:base,label:"App Runtime D5.4",diagnostics:()=>stderr});const boot=(await(await fetch(base+"/status")).json()).runtimeBootId;
 for(const modern of [true,false]){
  const protocol=modern?"2026-07-28":"2025-06-18";let session=null;
  if(!modern){const init=await rpc("initialize",{protocolVersion:protocol,capabilities:{},clientInfo:{name:"app-load",version:"1"}},false,null);assert.ok(init.session);session=init.session;await rpc("notifications/initialized",{},false,session,true)}
  const list=(await rpc("tools/list",{},modern,session)).result.tools,resources=(await rpc("resources/list",{},modern,session)).result.resources;
  const times={v1:[],v2:[]};let count=0;const call=async(f)=>{const start=performance.now();const {result}=await rpc("tools/call",{name:f.tool,arguments:{}},modern,session);times[f.version].push(performance.now()-start);assert.ok(!result.isError);const v=result.structuredContent;assert.equal(v.source,"local");assert.equal(v.status,"ready");assert.equal(v.writes,false);return v};
  for(let i=0;i<8;i++){
   const jobs=fixtures.map(async f=>{const old=f.revision,oldValue=f.value,value=protocol+"-"+i+"-"+f.version,candidate=f.make(value),next=f.opts.parse(candidate).revision;
    const writes=publish({...f.opts,expected:old,candidate}),reads=Promise.all(Array.from({length:8},()=>call(f)));const [w,observed]=await Promise.all([writes,reads]);assert.equal(w.revision,next);for(const v of observed){assert.ok(v.revision===old||v.revision===next,"Torn revision");assert.equal(v.app.components[0].value,v.revision===old?oldValue:value);count++}f.revision=next;f.value=value;const fresh=await call(f);assert.equal(fresh.revision,next);assert.equal(fresh.app.components[0].value,value);
   });await Promise.all(jobs);
  }
  assert.equal((await(await fetch(base+"/status")).json()).runtimeBootId,boot);assert.deepEqual((await rpc("tools/list",{},modern,session)).result.tools,list);assert.deepEqual((await rpc("resources/list",{},modern,session)).result.resources,resources);
  console.log(JSON.stringify({protocol,concurrentReads:count,postPublicationReads:16,publications:16,v1HttpMs:stats(times.v1),v2HttpMs:stats(times.v2),stableBoot:true,stableCatalog:true,stableResources:true}));
 }
 console.log("App Runtime D5.4 isolated HTTP load PASS");
}catch(e){console.error(e,stderr);process.exitCode=1}finally{if(child&&child.exitCode===null){const done=new Promise(r=>child.once("exit",r));child.kill();await Promise.race([done,new Promise(r=>setTimeout(r,2000))])}await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100})}
