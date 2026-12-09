// Isolated MCP transport regression: actual Bridge HTTP + synthetic PNG provider.
// No desktop observation/input, no production restart, no raw image persisted.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { waitIsolatedHttpReady } from "./wait-isolated-http-ready.mjs";

const root=process.cwd();
const dist=path.resolve(process.argv[2]||"dist");
const output=process.argv[3] ? path.resolve(process.argv[3]) : undefined;
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-qd-capture-http-"));
const captureRoot=path.join(os.tmpdir(),"QuietDesk","captures");
const session=path.join(captureRoot,"qd-session-"+process.pid+"-"+Date.now());
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jNfkAAAAASUVORK5CYII=","base64");
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const digest=sha(png);
const pending=new Map();
let provider, child, stderr="", id=0, n=0, madeSession=false, providerBound=false, mode="ok";
const cases=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const exists=async p=>fs.stat(p).then(()=>true,()=>false);
const listen=(s,p)=>new Promise((res,rej)=>{s.once("error",rej);s.listen(p,"127.0.0.1",()=>{s.off("error",rej);res(s.address().port);});});
const close=s=>new Promise(res=>s.close(()=>res()));
async function readJson(req){const chunks=[];for await(const c of req)chunks.push(c);return JSON.parse(Buffer.concat(chunks).toString("utf8"));}
function send(res,status,obj){res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(obj));}
const report={schema:"bridge.quietdesk-capture-view-http.v1",provider:"synthetic-fixture-not-desktop",cases,fixtureSha256:digest};
try{
  await fs.mkdir(captureRoot,{recursive:true});
  await fs.mkdir(session);madeSession=true;
  provider=http.createServer(async(req,res)=>{
    try{
      if(req.url==="/health"){send(res,200,{service:"quietdesk-fixture"});return;}
      const args=await readJson(req);
      if(req.url==="/v1/desktop/capture"){
        assert.equal(args.windowRef,"win:qa");
        const capId="cap:qa:"+ ++n;
        const token="token:"+n;
        const file=path.join(session,"capture-"+(1000+n)+"-abcd.png");
        await fs.writeFile(file,png,{flag:"wx"});
        pending.set(capId,{file,token});
        send(res,200,{captureId:capId,freshnessToken:token,windowRef:args.windowRef,
          artifactRef:file,contentSha256:mode==="wrong-hash"?"0".repeat(64):digest,widthPx:1,heightPx:1,backend:"synthetic"});
      } else if(req.url==="/v1/desktop/capture/release"){
        const row=pending.get(args.captureId);
        assert.ok(row&&row.token===args.freshnessToken);
        if(mode==="release-fail"){send(res,200,{released:false});return;}
        await fs.unlink(row.file);pending.delete(args.captureId);send(res,200,{released:true});
      } else send(res,404,{error:"fixture-route"});
    }catch(e){send(res,500,{error:"fixture-contract"});}
  });
  // Bind fails closed if any actual QuietDesk provider is already listening.
  await listen(provider,17819);providerBound=true;
  const reserve=net.createServer();
  const port=await listen(reserve,0);await close(reserve);
  const data=path.join(temp,"data"),logs=path.join(temp,"logs");
  await fs.mkdir(data);await fs.mkdir(logs);
  const env={...process.env,BRIDGE_MCP_HTTP_HOST:"127.0.0.1",BRIDGE_MCP_HTTP_PORT:String(port),BRIDGE_MCP_HTTP_PATH:"/mcp",
    BRIDGE_MCP_METRICS_DIR:data,BRIDGE_MCP_LOG_DIR:logs,BRIDGE_MCP_METRICS_SQLITE:path.join(data,"metrics.sqlite"),
    BRIDGE_MCP_MSSR_EVENTS_JSONL:path.join(logs,"events.jsonl"),BRIDGE_MCP_MSSR_INGEST_TOKEN_FILE:path.join(data,"ingest.token"),
    BRIDGE_MCP_SKILL_HEALTH_PATH:path.join(data,"skill-health.json"),BRIDGE_MCP_PROJECT_HEALTH_PATH:path.join(data,"project-health.json"),
    BRIDGE_MCP_PROJECT_HEALTH_ROOT:temp,BRIDGE_MCP_RUNTIME_HEALTH_PATH:path.join(data,"runtime-health.json"),
    BRIDGE_MCP_PROJECT_SITUATION_PATH:path.join(data,"project-situation.json"),BRIDGE_MCP_PROJECT_SITUATION_ROOT:temp};
  child=spawn(process.execPath,[path.join(dist,"http.js")],{cwd:temp,env,windowsHide:true,stdio:["ignore","ignore","pipe"]});
  child.stderr.on("data",c=>{stderr=(stderr+c.toString()).slice(-4000);});
  const base="http://127.0.0.1:"+port;
  await waitIsolatedHttpReady({child,baseUrl:base,label:"QuietDesk scoped capture candidate",diagnostics:()=>stderr,budgetMs:90000});
  async function rpc(method,params,modern,sessionId,notification=false){
    const headers={"Content-Type":"application/json",Accept:"application/json, text/event-stream"};
    if(modern){headers["Mcp-Protocol-Version"]="2026-07-28";headers["Mcp-Method"]=method;
      if(method==="tools/call")headers["Mcp-Name"]=params.name;
      params={...params,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{name:"qd-capture-http",version:"1"}}};
    }else if(sessionId){headers["Mcp-Session-Id"]=sessionId;headers["Mcp-Protocol-Version"]="2025-06-18";}
    const response=await fetch(base+"/mcp",{method:"POST",headers,
      body:JSON.stringify({jsonrpc:"2.0",...(notification?{}:{id:++id}),method,params}),signal:AbortSignal.timeout(20000)});
    const body=await response.text();
    if(notification){assert.ok(response.ok);return {};}
    let msg;try{msg=JSON.parse(body);}catch{const line=body.split(/\r?\n/).find(l=>l.startsWith("data: ")&&l.includes('"id"'));assert.ok(line,"no JSON-RPC message");msg=JSON.parse(line.slice(6));}
    assert.equal(response.status,200);
    assert.ok(!msg.error,JSON.stringify(msg.error ?? null).slice(0,300));
    return {result:msg.result,session:response.headers.get("mcp-session-id")};
  }
  async function check(modern,sessionId){
    const protocol=modern?"2026-07-28":"2025-06-18";
    const {result:list}=await rpc("tools/list",{},modern,sessionId);
    const spec=list.tools.find(t=>t.name==="quietdesk_capture_view");
    assert.ok(spec);assert.deepEqual(spec.inputSchema.required,["windowRef"]);
    assert.equal(spec.inputSchema.additionalProperties,false);
    for(const delegated of [false,true]){
      mode="ok";
      const name=delegated?"bridge_tool_action":"quietdesk_capture_view";
      const args=delegated?{toolName:"quietdesk_capture_view",confirmToolName:"quietdesk_capture_view",arguments:{windowRef:"win:qa"}}:{windowRef:"win:qa"};
      const {result:r}=await rpc("tools/call",{name,arguments:args},modern,sessionId);
      assert.ok(!r.isError,JSON.stringify(r.content.filter(c=>c.type==="text")).slice(0,500));
      const imgs=r.content.filter(c=>c.type==="image");
      assert.equal(imgs.length,1);assert.equal(imgs[0].mimeType,"image/png");assert.equal(sha(Buffer.from(imgs[0].data,"base64")),digest);
      assert.equal(pending.size,0);assert.equal((await fs.readdir(session)).length,0);
      cases.push({protocol,delegated,originalImageBytes:true,deletedBeforeResponse:true,pass:true});
    }
  }
  await check(true,null);
  const init=await rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"qd-capture-http",version:"1"}},false,null);
  assert.ok(init.session);
  await rpc("notifications/initialized",{},false,init.session,true);
  await check(false,init.session);
  for(const negative of ["wrong-hash","release-fail"]){
    mode=negative;
    const {result:r}=await rpc("tools/call",{name:"quietdesk_capture_view",arguments:{windowRef:"win:qa"}},true,null);
    const textBlocks=r.content.filter(c=>c.type==="text");
    let errorPayload;try{errorPayload=JSON.parse(textBlocks[0]?.text??"");}catch{}
    const errorText=String(errorPayload?.error??errorPayload?.message??textBlocks[0]?.text??"");
    const rejected=r.isError===true||typeof errorPayload?.error==="string"||errorPayload?.ok===false;
    assert.ok(rejected,JSON.stringify({isError:r.isError,keys:Object.keys(errorPayload??{}),errorText:errorText.slice(0,220)}));
    assert.equal(r.content.filter(c=>c.type==="image").length,0);
    if(negative==="wrong-hash")assert.equal(pending.size,0);
    else {assert.equal(pending.size,1);for(const row of pending.values())await fs.unlink(row.file);pending.clear();}
    cases.push({negative,successRejected:true,pass:true});
  }
  report.pass=cases.length===6;
}catch(e){report.pass=false;report.error=String(e).slice(0,600);process.exitCode=1;}
finally{
  if(child&&child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once("exit",r));child.kill();await Promise.race([done,sleep(5000)]);}
  report.isolatedProcessStopped=!child||child.exitCode!==null||child.signalCode!==null;
  if(providerBound)await close(provider);
  for(const row of pending.values())await fs.unlink(row.file).catch(()=>{});
  if(madeSession)await fs.rm(session,{recursive:true,force:true});
  await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  report.temporarySessionRemoved=!await exists(session);
  report.isolatedRootRemoved=!await exists(temp);
  report.pass=!!(report.pass&&report.isolatedProcessStopped&&report.temporarySessionRemoved&&report.isolatedRootRemoved);
  if(output)await fs.writeFile(output,JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify(report));
  if(!report.pass)process.exitCode=1;
}
