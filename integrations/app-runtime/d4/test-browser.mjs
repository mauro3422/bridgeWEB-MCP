import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {parseManifest} from "./schema.mjs";
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"app-d4-browser-"));
const edge="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const sample=parseManifest(await fs.readFile(new URL("./manifest.example.json",import.meta.url)));
sample.apps[0].components.push({id:"literal",kind:"text",title:"Literal",text:"<img src=x onerror=alert(1)>"});
const data=JSON.stringify(parseManifest(Buffer.from(JSON.stringify(sample))));
const routes=new Map([["/",["text/html",await fs.readFile(new URL("./preview.html",import.meta.url))]],["/components.css",["text/css",await fs.readFile(new URL("./components.css",import.meta.url))]],["/components.mjs",["text/javascript",await fs.readFile(new URL("./components.mjs",import.meta.url))]],["/manifest",["application/json",data]]]);
const server=createServer((req,res)=>{const entry=routes.get(req.url);if(!entry){res.writeHead(404).end();return}res.setHeader("Content-Type",entry[0]+"; charset=utf-8");res.end(entry[1])});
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



 await waitFor('document.querySelectorAll(".component").length===6');
 assert.equal(await evalJS('document.querySelector(".metric").textContent'),"128");
 assert.equal(await evalJS('document.querySelectorAll("img").length'),0);
 assert.equal(await evalJS('document.querySelector(\'[data-component-id="literal"] p\').textContent'),"<img src=x onerror=alert(1)>");
 assert.equal(await evalJS('document.querySelectorAll(".datum").length'),5);
 await evalJS('document.querySelector(".datum").dispatchEvent(new MouseEvent("click",{bubbles:true}))');
 assert.equal(await evalJS('document.querySelector(".chart-controls output").textContent'),"Lun: 12 eventos");
 await evalJS('(()=>{const s=document.querySelector(".chart-controls select");s.value="bar";s.dispatchEvent(new Event("change"))})()');
 assert.equal(await evalJS('document.querySelectorAll("rect.datum").length'),5);
 await evalJS('document.querySelectorAll(".datum")[1].focus()');
 assert.equal(await evalJS('document.querySelector(".chart-controls output").textContent'),"Mar: 18 eventos");
 await evalJS('document.querySelectorAll("th button")[1].click()');
 assert.deepEqual(await evalJS('[...document.querySelectorAll("tbody tr")].map(r=>r.cells[1].textContent)'),["12","28","42"]);
 await evalJS('document.querySelectorAll("th button")[1].click()');
 assert.deepEqual(await evalJS('[...document.querySelectorAll("tbody tr")].map(r=>r.cells[1].textContent)'),["42","28","12"]);
 await evalJS('(()=>{const s=document.querySelector("input");s.value="proy";s.dispatchEvent(new Event("input"))})()');
 assert.equal(await evalJS('document.querySelector("tbody tr").cells[0].textContent'),"Proyección");
 assert.equal(await evalJS('document.querySelector(".wide output").textContent'),"1 / 3 filas");
 await evalJS('(()=>{const s=document.querySelector("input");s.value="zzzz";s.dispatchEvent(new Event("input"))})()');
 assert.equal(await evalJS('document.querySelector("tbody tr").textContent'),"Sin resultados");
 await evalJS('(()=>{const s=document.querySelector("input");s.value="proy";s.dispatchEvent(new Event("input"))})()');
 await evalJS('(async()=>{const {renderApp}=await import("/components.mjs");const m=await (await fetch("/manifest")).json();m.apps[0].components[0].value="256";renderApp(m.apps[0],document.getElementById("root"))})()');
 assert.equal(await evalJS('document.querySelector(".metric").textContent'),"256");
 assert.equal(await evalJS('document.querySelector(".chart-controls select").value'),"bar");
 assert.equal(await evalJS('document.querySelector("input").value'),"proy");
 assert.equal(await evalJS('document.querySelector(".wide output").textContent'),"1 / 3 filas");
 assert.equal(await evalJS('document.querySelectorAll("th")[1].getAttribute("aria-sort")'),"descending");
 console.log("PASS: component state survives new data revision");
 await call("Emulation.setDeviceMetricsOverride",{width:320,height:640,deviceScaleFactor:1,mobile:false});
 assert.ok(await evalJS('document.documentElement.scrollWidth<=320'));
 await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 assert.equal(await evalJS('getComputedStyle(document.querySelector(".datum")).transitionDuration'),"0s");
 console.log("PASS: Edge actual DOM, chart selection and style, table numeric sorting/filter/empty, literal text, 320px layout, reduced motion");
}finally{
 if(ws)ws.close();if(browser&&browser.exitCode===null){browser.kill();await sleep(1200)}await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{});
}
