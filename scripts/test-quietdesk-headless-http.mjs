// Actual isolated MCP transport, real registered headless consumers.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {waitIsolatedHttpReady} from "./wait-isolated-http-ready.mjs";
const dist=path.resolve(process.argv[2]||"dist");
const output=path.resolve(process.argv[3]);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-qd-headless-http-"));
const report={schema:"bridge.quietdesk-headless-http.v1",cases:[],pass:false};
let child,id=0,stderr="";
try {
  const reserve=net.createServer();
  const port=await new Promise((res,rej)=>{reserve.once("error",rej);reserve.listen(0,"127.0.0.1",()=>res(reserve.address().port))});
  await new Promise(res=>reserve.close(res));
  const data=path.join(temp,"data"),logs=path.join(temp,"logs");
  await fs.mkdir(data);await fs.mkdir(logs);
  const env={...process.env,BRIDGE_MCP_HTTP_HOST:"127.0.0.1",BRIDGE_MCP_HTTP_PORT:String(port),BRIDGE_MCP_HTTP_PATH:"/mcp",
    BRIDGE_MCP_METRICS_DIR:data,BRIDGE_MCP_LOG_DIR:logs,BRIDGE_MCP_METRICS_SQLITE:path.join(data,"metrics.sqlite"),
    BRIDGE_MCP_MSSR_EVENTS_JSONL:path.join(logs,"events.jsonl"),BRIDGE_MCP_MSSR_INGEST_TOKEN_FILE:path.join(data,"ingest.token"),
    BRIDGE_MCP_SKILL_HEALTH_PATH:path.join(data,"skill-health.json"),BRIDGE_MCP_PROJECT_HEALTH_PATH:path.join(data,"project-health.json"),
    BRIDGE_MCP_PROJECT_HEALTH_ROOT:temp,BRIDGE_MCP_RUNTIME_HEALTH_PATH:path.join(data,"runtime-health.json"),
    BRIDGE_MCP_PROJECT_SITUATION_PATH:path.join(data,"project-situation.json"),BRIDGE_MCP_PROJECT_SITUATION_ROOT:temp,
    BRIDGE_MCP_MSSR_STATE:path.join(data,"mssr-state.json"),BRIDGE_MCP_NOTICE_STATE_PATH:path.join(data,"notices.json"),BRIDGE_MCP_NOTICE_PERSISTENCE_ENABLED:"0"};
  child=spawn(process.execPath,[path.join(dist,"http.js")],{cwd:temp,env,windowsHide:true,stdio:["ignore","ignore","pipe"]});
  child.stderr.on("data",c=>stderr=(stderr+c.toString()).slice(-3000));
  const base="http://127.0.0.1:"+port;
  await waitIsolatedHttpReady({child,baseUrl:base,label:"QuietDesk headless HTTP candidate",diagnostics:()=>stderr});
  async function rpc(method,params,modern,sessionId,notification=false){
    const headers={"Content-Type":"application/json",Accept:"application/json, text/event-stream"};
    if(modern){headers["Mcp-Protocol-Version"]="2026-07-28";headers["Mcp-Method"]=method;
      if(method==="tools/call")headers["Mcp-Name"]=params.name;
      params={...params,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{name:"qd-headless-http",version:"1"}}};
    }else if(sessionId){headers["Mcp-Session-Id"]=sessionId;headers["Mcp-Protocol-Version"]="2025-06-18";}
    const response=await fetch(base+"/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",...(notification?{}:{id:++id}),method,params}),signal:AbortSignal.timeout(60000)});
    const body=await response.text();
    if(notification){assert.ok(response.ok);return {};}
    let msg;try{msg=JSON.parse(body)}catch{const line=body.split(/\r?\n/).find(l=>l.startsWith("data: ")&&l.includes('"id"'));assert.ok(line);msg=JSON.parse(line.slice(6))}
    assert.equal(response.status,200);assert.ok(!msg.error,JSON.stringify(msg.error??null));
    return {result:msg.result,session:response.headers.get("mcp-session-id")};
  }
  async function check(modern,session){
    const protocol=modern?"2026-07-28":"2025-06-18";
    const {result:list}=await rpc("tools/list",{},modern,session);
    assert.equal(list.tools.length,232);
    const spec=list.tools.find(t=>t.name==="quietdesk_headless_qa");
    assert.ok(spec);assert.equal(spec.inputSchema.additionalProperties,false);
    const projectRoot="D:\\Dev\\QuietDesk";
    const intent={domains:["coding","filesystem"],actions:["test","verify"],artifacts:["repository","code"],needs:["integrity-verification","unit-tests"],signals:["reusable-pattern"],risk:"external-side-effect",ambiguity:"low"};
    const task="Verify registered QuietDesk headless fixture through isolated MCP";
    const workflowKey="qd-headless-isolated-"+(modern?"modern":"legacy");
    async function tool(name,args){
      const {result:r}=await rpc("tools/call",{name,arguments:args},modern,session);
      assert.ok(!r.isError);return JSON.parse(r.content.find(c=>c.type==="text").text);
    }
    const context=await tool("project_context_load",{projectRoot,task,intent,workflowKey,stage:"start"});
    assert.equal(context.projectRoot,projectRoot);
    const boot=await tool("skill_bootstrap",{projectRoot,task,intent,workflowKey,caller:"chatgpt-web",stage:"start",maxSkills:3});
    assert.ok(boot.traceId, "No active bootstrap trace");
    const route=await tool("skill_bootstrap",{projectRoot,task,intent,workflowKey,traceId:boot.traceId,caller:"chatgpt-web",stage:"verify",completedPhases:["discovery","safety"],maxSkills:3});
    assert.equal(route.traceId,boot.traceId);
    for(const delegated of [false,true]){
      const q=delegated?{consumer:"ContentNotes",fixture:"synthetic",resolution:"850x540",scenarios:["cooperative"]}:{consumer:"HorizonStudio",fixture:"fixture",resolution:"800x500",scenarios:["scroll"]};
      // Stateless modern clients have no guaranteed inherited workflow. Use the
      // exact authorized wrapper with an explicit trace for both modern calls.
      const viaWrapper=modern||delegated;
      const name=viaWrapper?"bridge_tool_action":"quietdesk_headless_qa";
      const args=viaWrapper?{toolName:"quietdesk_headless_qa",confirmToolName:"quietdesk_headless_qa",projectRoot,traceId:boot.traceId,arguments:q}:q;
      const {result:r}=await rpc("tools/call",{name,arguments:args},modern,session);
      assert.ok(!r.isError);assert.equal(r.content.filter(c=>c.type==="image").length,0);
      const outer=JSON.parse(r.content.find(c=>c.type==="text").text);
      if(viaWrapper)assert.equal(outer.delegatedTool,"quietdesk_headless_qa",JSON.stringify(outer).slice(0,400));
      const v=viaWrapper?outer.result:outer;
      assert.equal(v.ok,true,JSON.stringify(v).slice(0,240));assert.equal(v.temporaryArtifactsRemoved,true);
      assert.equal(v.consumer,q.consumer);assert.equal(v.runs[0].processStopped,true);
      const raw=await fs.readFile(path.join("D:\\Dev\\QuietDesk","docs","benchmarks","cooperative-consumers",v.reportName));
      assert.equal(createHash("sha256").update(raw).digest("hex"),v.reportSha256);
      report.cases.push({protocol,delegated:viaWrapper,consumer:q.consumer,scenario:q.scenarios[0],reportName:v.reportName,reportSha256:v.reportSha256,verifiedActions:v.runs[0].verifiedActions,pass:true});
    }
  }
  await check(true,null);
  const init=await rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"qd-headless-http",version:"1"}},false,null);
  assert.ok(init.session);await rpc("notifications/initialized",{},false,init.session,true);await check(false,init.session);
  report.pass=report.cases.length===4;
}catch(e){report.error=String(e).slice(0,600);process.exitCode=1;}
finally{
  if(child&&child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once("exit",r));child.kill();await Promise.race([done,new Promise(r=>setTimeout(r,5000))]);}
  report.isolatedProcessStopped=!child||child.exitCode!==null||child.signalCode!==null;
  await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  report.temporaryRootRemoved=!(await fs.stat(temp).then(()=>true,()=>false));
  report.pass=!!(report.pass&&report.isolatedProcessStopped&&report.temporaryRootRemoved);
  await fs.writeFile(output,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.log(JSON.stringify(report));if(!report.pass)process.exitCode=1;
}
