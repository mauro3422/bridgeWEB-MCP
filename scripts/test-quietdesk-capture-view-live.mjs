// Live MCP acceptance test. Only the explicitly named disposable QuietDesk
// AccessKit fixture is captured; no desktop screenshot, input injection, or
// persisted image. Call after coordinated Bridge activation.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import {spawn} from "node:child_process";

const quietRoot="D:\\Dev\\QuietDesk";
const root=process.cwd();
const output=path.join(root,".tmp","quietdesk-capture-view-release-20261205","live-capture-receipt-v2.json");
const captureRoot=path.join(os.tmpdir(),"QuietDesk","captures");
const base="http://127.0.0.1:3001";
const provider="http://127.0.0.1:17819";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const report={schema:"bridge.quietdesk-capture-live.v1",fixture:"QuietDesk AccessKit QA",cases:[],desktopCapture:false,osInput:false};
let child,ready,clean,sessionDir,id=0,ownedExited=false,stderr="";
function resultText(r){
  const blocks=r.content.filter(c=>c.type==="text");
  for(const b of blocks){try {const v=JSON.parse(b.text);if(v&&typeof v==="object")return v;}catch{}}
  throw Error("No JSON text result");
}
async function status(){const r=await fetch(base+"/status",{signal:AbortSignal.timeout(4000)});assert.ok(r.ok);return r.json();}
async function call(method,params){
  const headers={"Content-Type":"application/json",Accept:"application/json, text/event-stream",
    "Mcp-Protocol-Version":"2026-07-28","Mcp-Method":method};
  if(method==="tools/call")headers["Mcp-Name"]=params.name;
  params={...params,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{name:"quietdesk-live-capture-qa",version:"1"}}};
  const r=await fetch(base+"/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:++id,method,params}),signal:AbortSignal.timeout(15000)});
  const body=await r.text();let j;try{j=JSON.parse(body);}catch{const line=body.split(/\r?\n/).find(l=>l.startsWith("data: ")&&l.includes('"id"'));assert.ok(line,"No MCP message");j=JSON.parse(line.slice(6));}
  assert.equal(r.status,200);assert.ok(!j.error,JSON.stringify(j.error??null));assert.ok(j.result&&!j.result.isError);
  return j.result;
}
async function ensureProviderFree(){
  try{await fetch(provider+"/health",{signal:AbortSignal.timeout(700)});throw Error("Existing provider: refuse capture test");}
  catch(e){if(e.message==="Existing provider: refuse capture test"||e.cause?.code!=="ECONNREFUSED")throw e;}
}
async function waitReady(){
  const deadline=Date.now()+45000;
  while(Date.now()<deadline){
    if(ready)return ready;
    if(ownedExited)throw Error("Fixture wrapper exited before ready");
    await sleep(100);
  }
  throw Error("Fixture readiness timeout");
}
try{
  const before=await status();
  assert.ok(before.ready&&!before.closing);
  report.bootId=before.runtimeBootId;report.server=before.server;
  const listed=await call("tools/list",{});
  const spec=listed.tools.find(t=>t.name==="quietdesk_capture_view");
  assert.ok(spec,"Active tool absent; do not start fixture");
  assert.deepEqual(spec.inputSchema.required,["windowRef"]);
  assert.equal(spec.inputSchema.additionalProperties,false);
  report.liveToolCount=listed.tools.length;
  await ensureProviderFree();
  child=spawn("powershell.exe",["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",path.join(quietRoot,"scripts","qa-mcp-capture-release.ps1"),"-Seconds","70"],{
    cwd:quietRoot,windowsHide:true,stdio:["ignore","pipe","pipe"]
  });
  child.once("exit",()=>ownedExited=true);
  child.on("error",e=>{stderr=e.message;ownedExited=true;});
  child.stderr.on("data",c=>{stderr=(stderr+c.toString()).slice(-1000);});
  readline.createInterface({input:child.stdout}).on("line",l=>{
    try{const j=JSON.parse(l);if(j.ready)ready=j;if(Object.hasOwn(j,"cleanup"))clean=j;}catch{}
  });
  const f=await waitReady();
  assert.match(f.windowRef,/^win:[a-f0-9]+:\d+$/i);
  assert.equal(Number(f.windowRef.split(":").at(-1)),f.fixturePid);
  const dirs=(await fs.readdir(captureRoot,{withFileTypes:true})).filter(x=>x.isDirectory()&&x.name.startsWith("qd-session-"+f.daemonPid+"-"));
  assert.equal(dirs.length,1,"Expected one owned provider session");
  sessionDir=path.join(captureRoot,dirs[0].name);
  assert.equal(await fs.readFile(path.join(sessionDir,".quietdesk-capture-session-v2"),"utf8"),"quietdesk-temporary-captures-v2");
  assert.equal((await fs.readdir(sessionDir)).filter(x=>x.endsWith(".png")).length,0);
  // Direct MCP and existing exact-name fallback, each independently verified.
  for(const delegated of [false,true]){
    const args=delegated?{toolName:"quietdesk_capture_view",confirmToolName:"quietdesk_capture_view",arguments:{windowRef:f.windowRef}}:{windowRef:f.windowRef};
    const res=await call("tools/call",{name:delegated?"bridge_tool_action":"quietdesk_capture_view",arguments:args});
    const rawMetadata=resultText(res);
    if(delegated)assert.equal(rawMetadata.delegatedTool,"quietdesk_capture_view");
    const metadata=delegated?rawMetadata.result:rawMetadata;
    assert.ok(metadata&&typeof metadata==="object");
    const images=res.content.filter(c=>c.type==="image");
    assert.equal(images.length,1);assert.equal(images[0].mimeType,"image/png");
    const bytes=Buffer.from(images[0].data,"base64");
    assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
    const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20),hash=sha(bytes);
    assert.equal(metadata.windowRef,f.windowRef);assert.equal(metadata.released,true);
    assert.equal(metadata.contentSha256.toLowerCase(),hash);assert.equal(metadata.widthPx,width);assert.equal(metadata.heightPx,height);assert.equal(metadata.byteSize,bytes.length);
    assert.ok(width>0&&height>0&&bytes.length>64);
    assert.equal((await fs.readdir(sessionDir)).filter(x=>x.endsWith(".png")).length,0);
    report.cases.push({delegated,widthPx:width,heightPx:height,bytes:bytes.length,sha256:hash,released:true,independentPngCount:0,pass:true});
  }
  assert.equal((await status()).runtimeBootId,before.runtimeBootId);
  report.pass=report.cases.length===2;
}catch(e){report.pass=false;report.error=String(e).slice(0,450);process.exitCode=1;}
finally{
  if(ready&&child&&!ownedExited){
    // The wrapper owns these exact PIDs; request its normal cleanup, not a global kill.
    await fs.writeFile(ready.stopFile,"stop",{flag:"wx"}).catch(()=>{});
  }
  if(child){const deadline=Date.now()+85000;while(!ownedExited&&Date.now()<deadline)await sleep(150);}
  report.fixtureCleanup=!!(clean?.cleanup&&clean?.fixtureStopped&&clean?.providerStopped&&ownedExited);
  report.providerSessionPngCount=null;
  if(sessionDir){
    const names=await fs.readdir(sessionDir).catch(e=>e.code==="ENOENT"?[]:Promise.reject(e));
    report.providerSessionPngCount=names.filter(x=>x.endsWith(".png")).length;
    // Only remove our empty marker/lock directory after the wrapper proved the
    // exact owner stopped; never touch unrecognized files or any live session.
    if(report.fixtureCleanup&&names.length===2&&names.includes(".quietdesk-capture-session-v2")&&names.includes(".quietdesk-capture-owner.lock")){
      const marker=path.join(sessionDir,".quietdesk-capture-session-v2"),lock=path.join(sessionDir,".quietdesk-capture-owner.lock");
      if(await fs.readFile(marker,"utf8")==="quietdesk-temporary-captures-v2"&&(await fs.lstat(lock)).isFile()&&!(await fs.lstat(lock)).isSymbolicLink()){
        await fs.unlink(marker);await fs.unlink(lock);await fs.rmdir(sessionDir);
      }
    }
    report.ownedSessionRemoved=!(await fs.stat(sessionDir).then(()=>true,()=>false));
  }
  report.pass=!!(report.pass&&report.fixtureCleanup&&report.providerSessionPngCount===0&&report.ownedSessionRemoved);
  await fs.writeFile(output,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.log(JSON.stringify(report));
  if(!report.pass)process.exitCode=1;
}
