import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
const html=await fs.readFile(new URL("./shell.html",import.meta.url),"utf8");
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"app-runtime-browser-"));
const edge="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const hostHtml='<!doctype html><html><body style="margin:0"><script>window.events=[];window.value="A";window.invalid=false;window.data=(id)=>({schema:"mauroprime-app-runtime-v1",revision:(window.value==="A"?"a":"b").repeat(64),source:"local",status:window.invalid?"invalid":"ready",writes:false,apps:[{id:"runtime-demo",title:"Demo"},{id:"second",title:"Second"}],app:{id,title:id==="second"?"Second":"Demo",description:"Fixture",components:[{kind:"metric",title:"Revision",value:window.value},{kind:"text",title:"Literal text",text:"<img src=x onerror=alert(1)>"}]}});window.addEventListener("message",e=>{const app=document.getElementById("app");if(e.source!==app?.contentWindow||e.data?.jsonrpc!=="2.0")return;const q=e.data;window.events.push(q);const send=x=>app.contentWindow.postMessage({jsonrpc:"2.0",...x},"*");if(q.method==="ui/initialize")send({id:q.id,result:{protocolVersion:"2026-01-26",hostInfo:{name:"fixture",version:"1"},hostCapabilities:{},hostContext:{}}});else if(q.method==="ui/notifications/initialized")send({method:"ui/notifications/tool-result",params:{structuredContent:window.data("runtime-demo")}});else if(q.method==="tools/call"){if(q.params.name!=="app_runtime_read")throw Error("Unexpected tool");send({id:q.id,result:{structuredContent:window.data(q.params.arguments.appId)}})}else if(q.method==="ui/notifications/size-changed")app.style.height=q.params.height+"px";});</script><iframe id="app" style="display:block;width:760px;height:240px;border:0" src="/view"></iframe></body></html>';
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
 await waitFor(d+'?.querySelector(".metric")?.textContent==="A"');
 assert.equal(await evalJS(d+'.querySelectorAll("img").length'),0);
 assert.equal(await evalJS(d+'.querySelectorAll(".card")[1].querySelector("p").textContent'),"<img src=x onerror=alert(1)>");
 await evalJS('window.value="B"');await evalJS(d+'.getElementById("refresh").click()');
 await waitFor(d+'.querySelector(".metric").textContent==="B"');
 await evalJS('window.invalid=true');await evalJS(d+'.getElementById("refresh").click()');
 await waitFor(d+'.getElementById("status").textContent.includes("inválido")');
 assert.equal(await evalJS(d+'.querySelector(".metric").textContent'),"B");
 await evalJS('window.invalid=false');await evalJS('(()=>{const s='+d+'.getElementById("appSelect");s.value="second";s.dispatchEvent(new Event("change"))})()');
 await waitFor(d+'.getElementById("title").textContent==="Second"');
 assert.equal(await evalJS('window.events.filter(e=>e.method==="ui/initialize").length'),1);
 assert.equal(await evalJS('window.events.filter(e=>e.method==="tools/call").length'),3);
 console.log("PASS: browser same iframe, data refresh, last-known-good status, app switch, HTML rendered as literal text, one handshake");
}finally{
 if(ws)ws.close();if(browser&&browser.exitCode===null){browser.kill();await sleep(1200)}await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{});
}
