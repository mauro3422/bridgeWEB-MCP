import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.argv[2]||"dist");
const g=await import(pathToFileURL(path.join(dist,"geometry-patch-resource.js")).href);
const m=await import(pathToFileURL(path.join(dist,"mcp-app-resources.js")).href);
const viewport=process.env.BRIDGE_TEST_GEOMETRY_VIEWPORT==="1"?await import(pathToFileURL(path.join(dist,"geometry-viewport-resource.js")).href):null;
if(viewport){assert.equal(m.bridgeMcpAppResources.read(viewport.GEOMETRY_VIEWPORT_URI).text,viewport.GEOMETRY_VIEWPORT_HTML);assert.equal(m.mcpAppStructuredContent(viewport.GEOMETRY_VIEWPORT_OPEN,g.geometryPatchOpen({})).writes,false);}
const base=g.geometryPatchOpen({});
const input={revision:base.revision,vertices:base.vertices,recessDepthMm:5};
const initial=g.geometryPatchValidate(input);
assert.equal(initial.valid,true);
assert.equal(initial.metrics.edgeCount,24);
const changed=structuredClone(input);changed.vertices[0].x+=3;
assert.equal(g.geometryPatchValidate(changed).valid,true);
assert.equal(g.geometryPatchValidate(changed).movedVertices,1);
const invalid=structuredClone(input);invalid.vertices[0].x=invalid.vertices[4].x;invalid.vertices[0].z=invalid.vertices[4].z;
assert.equal(g.geometryPatchValidate(invalid).valid,false);
const boundary=structuredClone(input);boundary.vertices[0].x=100;
assert.equal(g.geometryPatchValidate(boundary).valid,false);
assert.throws(()=>g.geometryPatchValidate({...input,revision:"stale"}));
assert.throws(()=>g.geometryPatchValidate({...input,vertices:[...input.vertices.slice(0,7),input.vertices[0]]}));
assert.throws(()=>g.geometryPatchValidate({...input,vertices:[...input.vertices.slice(0,7),{id:"V7",x:Infinity,z:70}]}));
assert.throws(()=>g.geometryPatchValidate({...input,extra:"file path"}));
assert.equal(m.bridgeMcpAppResources.read(g.GEOMETRY_PATCH_URI).text,g.GEOMETRY_PATCH_HTML);
assert.equal(m.mcpAppStructuredContent(g.GEOMETRY_PATCH_OPEN,base).revision,base.revision);
assert.equal(m.mcpAppStructuredContent(g.GEOMETRY_PATCH_VALIDATE,initial).valid,true);
assert.equal(m.mcpAppStructuredContent("system_info",initial),undefined);
assert.ok(m.mcpAppsToolModule.tools.find(t=>t.name===g.GEOMETRY_PATCH_VALIDATE)._meta.ui.visibility.includes("app"));
console.log("Geometry contract and negative fixtures PASS");
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"geometry-patch-browser-"));
const edge="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const hostHtml='<!doctype html><html><body style="margin:0"><iframe id="app" style="width:720px;height:680px;border:0" src="/view"></iframe><script>window.events=[];window.addEventListener("message",async e=>{const app=document.getElementById("app");if(e.source!==app.contentWindow||e.data?.jsonrpc!=="2.0")return;const q=e.data;window.events.push(q);const send=(x)=>app.contentWindow.postMessage(x,"*");if(q.method==="ui/initialize")send({jsonrpc:"2.0",id:q.id,result:{protocolVersion:"2026-01-26",hostInfo:{name:"test-host",version:"1"},hostCapabilities:{},hostContext:{}}});else if(q.method==="ui/notifications/initialized"){send({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:{structuredContent:'+JSON.stringify(base)+'}})}else if(q.method==="tools/call"){const r=await fetch("/validate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(q.params.arguments)});send({jsonrpc:"2.0",id:q.id,result:{structuredContent:await r.json()}})}else if(q.method==="ui/message")send({jsonrpc:"2.0",id:q.id,result:{}});});</script></body></html>';
const server=createServer(async(req,res)=>{try{if(req.url==="/view"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(viewport?viewport.GEOMETRY_VIEWPORT_HTML:g.GEOMETRY_PATCH_HTML)}else if(req.url==="/validate"&&req.method==="POST"){let body="";for await(const chunk of req){body+=chunk;if(body.length>16384)throw Error("too large")}res.setHeader("Content-Type","application/json");res.end(JSON.stringify(g.geometryPatchValidate(JSON.parse(body))))}else{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(hostHtml)}}catch(e){res.statusCode=400;res.end(JSON.stringify({error:String(e)}))}});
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
 const doc='document.getElementById("app").contentDocument';
 await waitFor('document.getElementById("app")?.contentDocument?.getElementById("send")?.disabled===false');
 if(viewport){
  const before=await evalJS(doc+'.getElementById("view3").toDataURL()');
  const center=await evalJS('(()=>{const r='+doc+'.getElementById("view3").getBoundingClientRect(),f=document.getElementById("app").getBoundingClientRect();return {x:f.left+r.left+r.width*.5,y:f.top+r.top+r.height*.5}})()');
  await call("Input.dispatchMouseEvent",{type:"mousePressed",x:center.x,y:center.y,button:"left",buttons:1,clickCount:1});
  await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:center.x+60,y:center.y+20,button:"left",buttons:1});
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",x:center.x+60,y:center.y+20,button:"left",buttons:0,clickCount:1});
  assert.notEqual(await evalJS(doc+'.getElementById("view3").toDataURL()'),before,"Camera orbit should change canvas");
  await evalJS(doc+'.getElementById("front3").click()');
  await evalJS(doc+'.getElementById("orbit3").click()');
 }
 const pos=viewport?await evalJS('(()=>{const r='+doc+'.getElementById("view3").getBoundingClientRect(),f=document.getElementById("app").getBoundingClientRect();return {x:f.left+r.left+(360-35*3.2)/720*r.width,y:f.top+r.top+(240-30*3.2)/480*r.height}})()'):await evalJS('(()=>{const d='+doc+';const p=d.querySelector("[data-index=\\\"0\\\"] circle:last-of-type").getBoundingClientRect();const f=document.getElementById("app").getBoundingClientRect();return {x:f.left+p.left+p.width/2,y:f.top+p.top+p.height/2}})()'); await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:pos.x,y:pos.y});
 await call("Input.dispatchMouseEvent",{type:"mousePressed",x:pos.x,y:pos.y,button:"left",buttons:1,clickCount:1});
 await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:pos.x+18,y:pos.y+5,button:"left",buttons:1});
 await call("Input.dispatchMouseEvent",{type:"mouseReleased",x:pos.x+18,y:pos.y+5,button:"left",buttons:0,clickCount:1});
 await evalJS(doc+'.getElementById("audit").click()');
 await waitFor(doc+'.getElementById("status").textContent.includes("válida")');
 const first=await evalJS('window.events.find(e=>e.method==="tools/call").params.arguments');
 assert.notEqual(first.vertices[0].x,135,"Pointer drag failed");assert.equal(g.geometryPatchValidate(first).valid,true);
 await evalJS(doc+'.getElementById("send").click()');
 await waitFor('window.events.some(e=>e.method==="ui/message")');
 const message=await evalJS('window.events.find(e=>e.method==="ui/message").params.content[0].text');
 assert.ok(message.includes('"movedVertices":1'));
 if(viewport){const image=await evalJS('window.events.find(e=>e.method==="ui/message").params.content[1]');assert.equal(image.type,"image");assert.equal(image.mimeType,"image/png");const bytes=Buffer.from(image.data,"base64");assert.ok(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));console.log(JSON.stringify({viewport3d:true,orbit:true,vertexEdit:true,pngBytes:bytes.length}));}
 await waitFor(doc+'.getElementById("status").textContent.includes("enviada")');
 await evalJS(doc+'.getElementById("undo").click()');
 await evalJS(doc+'.getElementById("audit").click()');
 await waitFor(doc+'.getElementById("status").textContent.includes("0 vértices modificados")');
 console.log(JSON.stringify({browser:"Edge headless",realPointerDrag:true,initialX:135,edited:first.vertices[0],serverValidation:true,uiMessageRoundTrip:true,undo:true,host:"local MCP Apps protocol fixture",chatgptRenderingVerified:false}));
}finally{
 if(ws)ws.close();if(browser&&browser.exitCode===null){browser.kill();await sleep(1200)}await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:150}).catch(()=>{});
}
