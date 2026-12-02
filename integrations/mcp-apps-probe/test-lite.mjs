import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import vm from "node:vm";
import {spawnSync} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const html=await fs.readFile(path.join(dir,"probe-lite.html"),"utf8");
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function fake(){
  const status={dataset:{state:"loading"},textContent:""},result={dataset:{state:"waiting"},textContent:""},messages=[];
  const parent={postMessage:(m)=>messages.push(m)};
  let listener,timer;
  const window={parent,addEventListener:(name,fn)=>{assert.equal(name,"message");listener=fn;}};
  vm.runInNewContext(script,{window,document:{getElementById:id=>id==="status"?status:result,documentElement:{scrollWidth:300},body:{scrollHeight:100}},setTimeout:fn=>{timer=fn;return 1;},clearTimeout:()=>{}});
  return {status,result,messages,parent,send:(m,source=parent)=>listener({source,data:{jsonrpc:"2.0",...m}}),expire:()=>timer()};
}
const a=fake();
assert.equal(a.messages[0].method,"ui/initialize");
assert.equal(a.messages[0].params.protocolVersion,"2026-01-26");
const response={id:1,result:{protocolVersion:"2026-01-26",hostCapabilities:{},hostContext:{},hostInfo:{name:"test",version:"1"}}};
a.send(response,{});
assert.equal(a.status.dataset.state,"loading");
a.send(response);
assert.equal(a.status.dataset.state,"connected");
assert.equal(a.messages[1].method,"ui/notifications/initialized");
a.send({method:"ui/notifications/tool-result",params:{structuredContent:{schema:"bridge-mcp-app-probe-v1",ready:true}}});
assert.equal(a.result.dataset.state,"received");
a.send({method:"ping",id:7});
assert.equal(a.messages.at(-1).id,7);
a.send({method:"ui/resource-teardown",id:8});
assert.equal(a.messages.at(-1).id,8);
const b=fake();b.expire();assert.equal(b.status.dataset.state,"error");
const c=fake();c.send({id:1,error:{code:-32603,message:"x"}});assert.equal(c.status.dataset.state,"error");
console.log("PASS: handshake, sender validation, tool data, ping, teardown, timeout and error");
if(process.argv.includes("--browser")){
 const edge="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"mcp-apps-probe-"));
 try{
  const fixture='<!doctype html><html><body><p id="summary">WAIT</p><script>const f=document.createElement("iframe");f.setAttribute("sandbox","allow-scripts");let init=false,ready=false,sizes=0;window.addEventListener("message",e=>{if(e.source!==f.contentWindow||e.data?.jsonrpc!=="2.0")return;const m=e.data;const send=x=>f.contentWindow.postMessage({jsonrpc:"2.0",...x},"*");if(m.method==="ui/initialize"){init=m.params.protocolVersion==="2026-01-26";send({id:m.id,result:{protocolVersion:"2026-01-26",hostCapabilities:{},hostContext:{},hostInfo:{name:"test-host",version:"1"}}});}else if(m.method==="ui/notifications/initialized"){ready=true;send({method:"ui/notifications/tool-result",params:{structuredContent:{schema:"bridge-mcp-app-probe-v1",ready:true}}});send({method:"ping",id:44});}else if(m.method==="ui/notifications/size-changed"){sizes++;}else if(m.id===44&&m.result&&init&&ready){document.getElementById("summary").textContent="PASS_BROWSER_HANDSHAKE";}});f.srcdoc='+JSON.stringify(html).replace(/<\/script/gi,"<\\/script")+';document.body.append(f);</script></body></html>';
  const file=path.join(tmp,"host.html");await fs.writeFile(file,fixture);
  const r=spawnSync(edge,["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(tmp,"profile"),"--virtual-time-budget=5000","--dump-dom",pathToFileURL(file).href],{encoding:"utf8",timeout:25000,windowsHide:true,maxBuffer:1024*1024});
  assert.equal(r.status,0,String(r.error??r.stderr).slice(-1200));
  assert.match(r.stdout,/<p id="summary">PASS_BROWSER_HANDSHAKE<\/p>/);
  console.log("PASS: Edge headless sandboxed iframe handshake and ping");
 }finally{await fs.rm(tmp,{recursive:true,force:true,maxRetries:3,retryDelay:300}).catch(()=>{});}
}
