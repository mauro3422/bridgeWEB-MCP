// Test-only loopback host; no production UI route or live receipt store.
import assert from "node:assert/strict";import fs from "node:fs/promises";import os from "node:os";import path from "node:path";import {createServer} from "node:http";import {spawn} from "node:child_process";
import {initializeRegistry,createRegistry} from "./registry.mjs";import {parseCatalog,canonical} from "./catalog.mjs";
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"d64-forms-edge-")),database=path.join(temp,"fixture.sqlite"),profile=path.join(temp,"edge"),catalogBytes=await fs.readFile(new URL("./catalog.example.json",import.meta.url));
initializeRegistry(database,catalogBytes);const registry=createRegistry(database),receipts=[];
const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:8px;font:14px system-ui}*{box-sizing:border-box}main{width:100%}label{display:flex;flex-direction:column;gap:4px}input:not([type=checkbox]),select{width:100%;min-width:0}dd{margin:0 0 6px;overflow-wrap:anywhere}[hidden]{display:none!important}button{margin:4px}</style></head><body><select id="forms"></select><button id="load">Open</button><button id="refresh">Refresh</button><main id="root"></main><script type="module">
import {mountForm} from "/renderer.mjs";const select=document.getElementById("forms"),root=document.getElementById("root");let current=null,ui=null;
const entries=(await(await fetch("/list")).json()).forms;
for(const f of entries){const option=document.createElement("option");option.value=f.appId+"/"+f.formId;option.textContent=f.title;select.append(option)}
async function definition(){const r=await fetch("/open/"+select.value);if(!r.ok)throw Error("open failed");return (await r.json()).form}
async function open(){current=await definition();ui=mountForm(root,current,async p=>{const r=await fetch("/receive",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)});if(!r.ok)throw Error("Receipt rejected");const receipt=await r.json();if(receipt.executed!==false||receipt.executionAuthorized!==false)throw Error("Unexpected execution");return {accepted:true,proposalId:receipt.proposalId}})}
document.getElementById("load").onclick=open;document.getElementById("refresh").onclick=async()=>{try{const next=await definition();if(next.revision!==current.revision)ui.invalidate()}catch{ui.invalidate()}};await open();
</script></body></html>`;
const allowed=new Map([["/renderer.mjs",new URL("../forms/renderer.mjs",import.meta.url)],["/contract.mjs",new URL("../forms/contract.mjs",import.meta.url)]]);
const server=createServer(async(req,res)=>{try{res.setHeader("Content-Type","application/json; charset=utf-8");
 if(req.method==="GET"&&req.url==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(html)}
 else if(req.method==="GET"&&allowed.has(req.url)){res.setHeader("Content-Type","text/javascript; charset=utf-8");res.end(await fs.readFile(allowed.get(req.url)))}
 else if(req.method==="GET"&&req.url==="/list")res.end(JSON.stringify(registry.list()));
 else if(req.method==="GET"&&req.url.startsWith("/open/")){const [app,form]=req.url.slice(6).split("/");res.end(JSON.stringify(registry.open(app,form)))}
 else if(req.method==="POST"&&req.url==="/receive"){let size=0;const parts=[];for await(const chunk of req){size+=chunk.length;if(size>32768)throw Error("Too large");parts.push(chunk)}const r=registry.receive(JSON.parse(Buffer.concat(parts).toString("utf8")));receipts.push(r);res.end(JSON.stringify(r))}
 else{res.statusCode=404;res.end("{}")}
 }catch(e){res.statusCode=400;res.end(JSON.stringify({error:e.message}))}});
let browser,ws;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{await new Promise(r=>server.listen(0,"127.0.0.1",r));const url="http://127.0.0.1:"+server.address().port;
 browser=spawn("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+profile,"--window-size=400,950",url],{stdio:"ignore",windowsHide:true});
 let port;for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0]);if(port)break}catch{}await sleep(150)}assert.ok(port);
 const pages=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json(),page=pages.find(p=>p.type==="page"&&p.url.startsWith(url));assert.ok(page);ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true})});
 const pending=new Map();let id=0;ws.addEventListener("message",e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 function call(method,params){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))})}
 async function ev(expression){const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
 async function wait(expression){for(let i=0;i<100;i++){if(await ev(expression))return;await sleep(50)}throw Error("Condition not reached "+expression)}
 const state=x=>'document.querySelector("#root")?.dataset.state==='+JSON.stringify(x),click=x=>ev('document.querySelector('+JSON.stringify('[data-action="'+x+'"]')+').click()');
 await wait(state("editing"));await call("Emulation.setDeviceMetricsOverride",{width:320,height:850,deviceScaleFactor:1,mobile:false});
 const all=registry.list().forms;
 for(const item of all){
  const f=registry.open(item.appId,item.formId).form;
  await ev('document.querySelector("#forms").value='+JSON.stringify(item.appId+"/"+item.formId)+';document.querySelector("#load").click()');
  await wait(state("editing")+'&&document.querySelector("#root h2")?.textContent==='+JSON.stringify(f.title));
  assert.equal(await ev('document.querySelectorAll("[data-field-id]").length'),f.fields.length);assert.equal(await ev("document.documentElement.scrollWidth<=320"),true);
  for(const field of f.fields)if(field.kind==="text"&&field.required&&!field.initial.trim())await ev('(()=>{const c=document.querySelector('+JSON.stringify('[data-field-id="'+field.id+'"]')+');c.value="synthetic demo";c.dispatchEvent(new Event("input",{bubbles:true}))})()');
  const count=receipts.length;await click("review");await wait(state("review"));assert.equal(receipts.length,count);await click("confirm");await wait(state("accepted"));assert.equal(receipts.length,count+1);assert.equal(receipts.at(-1).revision,item.revision);assert.equal(receipts.at(-1).executed,false);
 }
 // Keep a draft on screen, publish a different definition, refresh and invalidate.
 await click("reset");await wait(state("editing"));await click("review");await wait(state("review"));
 const updated=parseCatalog(catalogBytes);updated.forms.find(f=>f.appId===all.at(-1).appId).title="Changed definition";registry.publish(Buffer.from(canonical(updated)),registry.list().revision);
 await ev('document.querySelector("#refresh").click()');await wait(state("stale"));assert.equal(await ev('document.querySelector("[data-action=confirm]").disabled'),true);assert.equal(receipts.length,3);
 await ev('document.querySelector("#load").click()');await wait(state("editing")+'&&document.querySelector("#root h2")?.textContent==="Changed definition"');
 console.log("PASS actual Edge at 320px: three catalog-defined forms, same renderer, explicit preview and receipt, revision refresh invalidation, reopen current definition");
}finally{if(ws)ws.close();if(browser&&browser.exitCode===null){browser.kill();await sleep(1000)}await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{})}
