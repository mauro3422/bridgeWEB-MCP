import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { waitIsolatedHttpReady } from "./wait-isolated-http-ready.mjs";
const dist=path.resolve(process.argv[2]||"dist");
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-startup-evidence-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const children=[];
const servers=[];
async function reserve(){const s=net.createServer();servers.push(s);await new Promise((res,rej)=>{s.once("error",rej);s.listen(0,"127.0.0.1",res)});return s;}
function envFor(dir,port){const data=path.join(dir,"data"),logs=path.join(dir,"logs");return {...process.env,BRIDGE_MCP_HTTP_HOST:"127.0.0.1",BRIDGE_MCP_HTTP_PORT:String(port),BRIDGE_MCP_HTTP_PATH:"/mcp",BRIDGE_MCP_PROJECT_ROOT:dir,BRIDGE_MCP_METRICS_DIR:data,BRIDGE_MCP_LOG_DIR:logs,BRIDGE_MCP_METRICS_SQLITE:path.join(data,"metrics.sqlite"),BRIDGE_MCP_MSSR_EVENTS_JSONL:path.join(logs,"mssr.jsonl"),BRIDGE_MCP_MSSR_INGEST_TOKEN_FILE:path.join(data,"ingest.token"),BRIDGE_MCP_SKILL_HEALTH_PATH:path.join(data,"skill-health.json"),BRIDGE_MCP_PROJECT_HEALTH_PATH:path.join(data,"project-health.json"),BRIDGE_MCP_PROJECT_HEALTH_ROOT:dir,BRIDGE_MCP_RUNTIME_HEALTH_PATH:path.join(data,"runtime-health.json"),BRIDGE_MCP_PROJECT_SITUATION_PATH:path.join(data,"project-situation.json"),BRIDGE_MCP_PROJECT_SITUATION_ROOT:dir};}
function launch(args,dir,env){const c=spawn(process.execPath,args,{cwd:dir,env,stdio:["ignore","ignore","pipe"],windowsHide:true});children.push(c);let stderr="";c.stderr.on("data",x=>stderr=(stderr+String(x)).slice(-4000));const done=new Promise((res,rej)=>{c.once("error",rej);c.once("exit",(code,signal)=>res({code,signal}))});return {c,done,stderr:()=>stderr};}
async function waitDone(o){return Promise.race([o.done,sleep(30000).then(()=>{throw Error("child exit timeout")})]);}
async function receipt(dir,phase){const folder=path.join(dir,"logs","http-startup");for(let i=0;i<150;i++){try{const names=(await fs.readdir(folder)).filter(n=>/^http-startup-[a-f0-9-]{36}\.jsonl$/.test(n));for(const n of names){const raw=await fs.readFile(path.join(folder,n),"utf8");const rows=raw.trim().split("\n").map(JSON.parse);if(rows.some(x=>x.phase===phase)){assert.ok(rows.length<=11);assert.equal(new Set(rows.map(x=>x.phase)).size,rows.length);for(const x of rows){assert.ok(Object.keys(x).every(k=>["schemaVersion","bootId","pid","observedAt","uptimeMs","phase","errorCategory"].includes(k)));assert.equal(x.schemaVersion,1);assert.equal(x.bootId,rows[0].bootId);assert.equal(x.pid,rows[0].pid);}return rows}}}catch(e){if(e.code!=="ENOENT"&&!(e instanceof SyntaxError))throw e;}await sleep(200)}throw Error("missing "+phase);}
try{
 const good=path.join(tmp,"good");await fs.mkdir(good);
 const sock=await reserve();const port=sock.address().port;await new Promise(r=>sock.close(r));
 const a=launch([path.join(dist,"http.js")],good,envFor(good,port));const base="http://127.0.0.1:"+port;
 await waitIsolatedHttpReady({child:a.c,baseUrl:base,label:"startup evidence",diagnostics:a.stderr});
 const rows=await receipt(good,"storage-ready");assert.deepEqual(rows.map(x=>x.phase),["module-graph-ready","main-enter","telemetry-token-ready","snapshot-cache-restored","schedulers-configured","listen-ready","storage-initializing","storage-ready"]);const status=await(await fetch(base+"/status")).json();assert.equal(status.runtimeBootId,rows[0].bootId);assert.equal(status.pid,a.c.pid);assert.equal(status.observabilityStorage.state,"ready");
 const bad=path.join(tmp,"bad");await fs.mkdir(bad);const occupied=await reserve();const b=launch([path.join(dist,"http.js")],bad,envFor(bad,occupied.address().port));const failure=await waitDone(b);assert.equal(failure.code,1);const errors=await receipt(bad,"listen-failed");assert.equal(errors.at(-1).errorCategory,"EADDRINUSE");assert.ok(!errors.some(x=>x.phase==="listen-ready"));
 const unit=path.join(tmp,"unit");const log=path.join(unit,"logs","http-startup");await fs.mkdir(log,{recursive:true});for(let i=0;i<40;i++)await fs.writeFile(path.join(log,"http-startup-"+i.toString(16).padStart(36,"0")+".jsonl"),"fixture");await fs.writeFile(path.join(log,"unrelated.txt"),"keep");
 const uri=pathToFileURL(path.join(dist,"http-startup-evidence.js")).href;
 const c=launch(["--input-type=module","-e","const {recordHttpStartupPhase:r}=await import("+JSON.stringify(uri)+");r('module-graph-ready');r('module-graph-ready');r('storage-failed',new Error('database is locked PRIVATE_TEST_SENTINEL'));"],unit,envFor(unit,1));assert.equal((await waitDone(c)).code,0);const names=await fs.readdir(log);assert.equal(names.filter(n=>n.endsWith(".jsonl")).length,32);assert.ok(names.includes("unrelated.txt"));const own=names.find(n=>n.includes("-")&&n.slice(13).includes("-")&&n.endsWith(".jsonl"));const actual=await fs.readFile(path.join(log,own),"utf8");assert.ok(!actual.includes("PRIVATE_TEST_SENTINEL"));const unitRows=actual.trim().split("\n").map(JSON.parse);assert.equal(unitRows.length,2);assert.equal(unitRows[1].errorCategory,"sqlite-contention");
 const blocked=path.join(tmp,"blocked");await fs.mkdir(blocked);await fs.writeFile(path.join(blocked,"logs"),"not a directory");const d=launch(["--input-type=module","-e","const {recordHttpStartupPhase:r}=await import("+JSON.stringify(uri)+");r('module-graph-ready');r('main-enter');"],blocked,envFor(blocked,1));assert.equal((await waitDone(d)).code,0);
 console.log(JSON.stringify({ok:true,normalPhases:rows.map(x=>x.phase),startupMs:rows.find(x=>x.phase==="listen-ready").uptimeMs,storageMs:rows.at(-1).uptimeMs,collisionCategory:errors.at(-1).errorCategory,retention:32,duplicateRejected:true,secretNotPersisted:true,unwritableLogNonfatal:true}));
}finally{for(const s of servers)if(s.listening)s.close();for(const c of children)if(c.exitCode===null&&c.signalCode===null){c.kill();await Promise.race([new Promise(r=>c.once("exit",r)),sleep(3000)])}await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
