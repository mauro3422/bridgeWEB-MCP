import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
const html=await fs.readFile(new URL("./shell-v2.html",import.meta.url),"utf8"),sample=JSON.parse(await fs.readFile(new URL("./manifest.example.json",import.meta.url),"utf8"));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"app-v2-browser-"));
const edge="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const hostHtml='<!doctype html><html><body><script>window.events=[];window.value="128";window.invalid=false;window.sample='+JSON.stringify(sample).replaceAll("<","\\u003c")+';window.data=()=>{const app=structuredClone(window.sample.apps[0]);app.components[0].value=window.value;return {schema:window.invalid?"mauroprime-app-runtime-v1":"mauroprime-app-runtime-v2",revision:(window.value==="128"?"a":"b").repeat(64),source:"local",status:"ready",app,apps:[{id:app.id,title:app.title}],writes:false}};window.addEventListener("message",e=>{const app=document.getElementById("app");if(e.source!==app?.contentWindow||e.data?.jsonrpc!=="2.0")return;const q=e.data;window.events.push(q);const send=x=>app.contentWindow.postMessage({jsonrpc:"2.0",...x},"*");if(q.method==="ui/initialize")send({id:q.id,result:{protocolVersion:"2026-01-26",hostInfo:{name:"fixture",version:"1"},hostCapabilities:{},hostContext:{}}});else if(q.method==="ui/notifications/initialized")send({method:"ui/notifications/tool-result",params:{structuredContent:window.data()}});else if(q.method==="tools/call"){if(q.params.name!=="app_runtime_v2_read")throw Error("Unexpected tool");send({id:q.id,result:{structuredContent:window.data()}})}else if(q.method==="ui/notifications/size-changed")app.style.height=q.params.height+"px";});</script><iframe id="app" style="width:760px;height:240px;border:0" src="/view"></iframe></body></html>';
const server=createServer((req,res)=>{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url==="/view"?html:hostHtml)});
let browser,ws;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const url="http://127.0.0.1:"+server.address().port;
 browser=spawn(edge,["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+temp,"--window-size=950,850",url],{stdio:"ignore",windowsHide:true});
 let port;
 for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(temp,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0]);if(port)break}catch{}await sleep(150)}
 assert.ok(port,"Edge CDP port unavailable");
 const pages=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();
 const page=pages.find(p=>p.type==="page"&&p.url.startsWith(url));assert.ok(page,"test page missing");
 ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true})});
 const pending=new Map();let id=0;
 ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 function call(method,params={}){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))})}
 async function evalJS(expression){const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
 const waitFor=async expression=>{for(let i=0;i<100;i++){if(await evalJS(expression))return;await sleep(100)}throw Error("Timed out: "+expression)};



 const d='document.getElementById("app")?.contentDocument';
 await waitFor(d+'?.querySelector(".metric")?.textContent==="128"');
 await evalJS('(()=>{const s='+d+'.querySelector("input");s.value="proy";s.dispatchEvent(new Event("input"))})()');
 await evalJS('(()=>{const s='+d+'.querySelector(".chart-controls select");s.value="bar";s.dispatchEvent(new Event("change"))})()');
 await evalJS('window.value="256"');await evalJS(d+'.getElementById("refresh").click()');
 await waitFor(d+'.querySelector(".metric").textContent==="256"');
 assert.equal(await evalJS(d+'.querySelector("input").value'),"proy");
 assert.equal(await evalJS(d+'.querySelector(".chart-controls select").value'),"bar");
 assert.equal(await evalJS(d+'.querySelector(".wide output").textContent'),"1 / 3 filas");
 await evalJS('window.invalid=true');await evalJS(d+'.getElementById("refresh").click()');
 await waitFor(d+'.getElementById("status").textContent==="No se pudo actualizar."');
 assert.equal(await evalJS(d+'.querySelector(".metric").textContent'),"256");
 assert.equal(await evalJS('window.events.filter(e=>e.method==="ui/initialize").length'),1);
 assert.equal(await evalJS('window.events.filter(e=>e.method==="tools/call").length'),2);
 console.log("PASS: v2 host fixture handshake, same iframe reload, chart/table state, incompatible v1 response rejected");
}finally{
 if(ws)ws.close();if(browser&&browser.exitCode===null){browser.kill();await sleep(1200)}await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{});
}
