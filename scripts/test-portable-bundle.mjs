import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {createServer} from "node:net";
import {spawn,spawnSync} from "node:child_process";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
const archive=path.resolve(process.argv[2]??"");
assert.ok(process.argv[2],"Usage: node scripts/test-portable-bundle.mjs <bundle.tgz>");
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-clean-install-"));
const code=path.join(tmp,"code"),home=path.join(tmp,"home");
let child,client;const checks=[];const ok=s=>{checks.push(s);console.log("PASS "+s)};
const command=(exe,args,opts={})=>spawnSync(exe,args,{encoding:"utf8",windowsHide:true,timeout:180000,...opts});
const run=(exe,args,opts={})=>{const r=command(exe,args,opts);assert.equal(r.status,0,r.error?.message??r.stderr+"\n"+r.stdout);return r.stdout;};
const env={...process.env,BRIDGE_MCP_TOOL_PROFILE:"full",BRIDGE_MCP_HTTP_ALLOW_REMOTE:"1",BRIDGE_MCP_PATH_POLICY_DISABLED:"1",CODEX_HOME:path.join(tmp,"wrong-codex"),MSSR_STATE_ROOT:path.join(tmp,"wrong-state"),BRIDGE_MCP_PROVIDERS:"blender"};
delete env.NODE_OPTIONS;
try{
 await fs.mkdir(code);
 const names=run("tar",["-tf",archive]).split(/\r?\n/).filter(Boolean);
 assert.ok(names.every(n=>!path.isAbsolute(n)&&!n.split("/").includes("..")));
 run("tar",["-xf",archive,"-C",code]);
 const manifest=JSON.parse(await fs.readFile(path.join(code,"bundle-manifest.json"),"utf8"));
 assert.equal(manifest.private,true);assert.equal(manifest.defaultTools,161);
 const pkg=JSON.parse(await fs.readFile(path.join(code,"package.json"),"utf8"));
 assert.equal(pkg.private,true);assert.equal(pkg.license,"UNLICENSED");assert.deepEqual(Object.keys(pkg.scripts).sort(),["setup:portable","start:portable"]);
 for(const forbidden of [".git",".mssr","data","logs","node_modules","AGENTS.md"]){await assert.rejects(fs.access(path.join(code,forbidden)));}
 ok("actual archive extracted; no personal runtime/history or installed dependencies");
 const server=createServer();await new Promise((r,j)=>{server.once("error",j);server.listen(0,"127.0.0.1",r)});const port=server.address().port;await new Promise(r=>server.close(r));
 const setup=path.join(code,"scripts","setup-portable.mjs"),launcher=path.join(code,"scripts","start-portable.mjs");
 const args=[setup,home,"--offline","--port="+port];
 const readme=path.join(code,"README.md"),original=await fs.readFile(readme);
 await fs.appendFile(readme,"tamper");
 const bad=command(process.execPath,[...args,"--check"],{cwd:code,env});
 assert.notEqual(bad.status,0);assert.match(bad.stderr,/Bundle integrity mismatch/);
 await fs.writeFile(readme,original);
 const plan=JSON.parse(run(process.execPath,[...args,"--check"],{cwd:code,env}));
 assert.equal(plan.checkOnly,true);await assert.rejects(fs.access(home));await assert.rejects(fs.access(path.join(code,"node_modules")));
 ok("manifest tamper refused; dry-run creates nothing");
 const installed=run(process.execPath,args,{cwd:code,env});console.log(installed.trim().split(/\r?\n/).slice(-2).join("\n"));
 const profile=path.join(home,"bridge.bridge-profile.json"),workspace=path.join(home,"workspace"),runtime=path.join(home,"runtime");
 const profileData=JSON.parse(await fs.readFile(profile,"utf8"));assert.deepEqual(profileData.providers,[]);
 assert.equal(profileData.workspaceRoot,workspace);assert.equal(profileData.runtimeRoot,runtime);
 assert.notEqual(command(process.execPath,args,{cwd:code,env}).status,0);
 for(const entry of ["index.js","http.js"]){
   const r=command(process.execPath,[path.join(code,"dist",entry)],{cwd:runtime,env:{...env,BRIDGE_MCP_HTTP_PORT:String(port)},timeout:10000});
   assert.notEqual(r.status,0);assert.match(r.stderr,/Portable distribution requires/);
 }
 ok("fresh locked offline install; safe generated profile; rerun and direct entrypoints refused");
 client=new Client({name:"clean-bundle-test",version:"1"},{capabilities:{}});
 await client.connect(new StdioClientTransport({command:process.execPath,args:[launcher,profile,"stdio"],cwd:code,env,stderr:"pipe"}));
 assert.equal((await client.listTools()).tools.length,161);
 const ts=path.join(workspace,"fixture.ts"),py=path.join(workspace,"fixture.py");
 await fs.writeFile(ts,"export function answer(): number { return 42; }\n");
 await fs.writeFile(py,"def a():\n    return 1\n\ndef b():\n    return a()\n");
 const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert.notEqual(r.isError,true,JSON.stringify(r).slice(0,1500));return JSON.parse(r.content.find(x=>x.type==="text").text);};
 const intent={domains:["coding"],actions:["analyze","review"],artifacts:["code","project"],needs:["integrity-verification"],signals:["nominal"],risk:"read-only",ambiguity:"low"};
 const task="Analyze the isolated TypeScript and Python fixtures";
 const context=await call("project_context_load",{projectRoot:workspace,task,intent,includeGuides:false});assert.equal(context.onboarding.manifestStatus,"missing");
 const blocked=await call("analyze_code",{path:ts,engine:"typescript",symbol:"answer"});
 assert.equal(blocked.status,"mssr-lifecycle-preflight-required");
 let boot=await call("skill_bootstrap",{projectRoot:workspace,task,intent,caller:"chatgpt-web",stage:"start",maxEnvelopeChars:40000});
 assert.ok(boot.traceId);
 while(boot.mustContinue)boot=await call("skill_context_next",boot.nextAction.arguments);
 assert.equal(boot.status,"complete");
 const ast=(await call("bridge_tool_query",{toolName:"analyze_code",traceId:boot.traceId,arguments:{path:ts,engine:"typescript",symbol:"answer"}})).result;
 assert.equal(ast.engineUsed,"typescript",JSON.stringify(ast).slice(0,3000));assert.ok(ast.symbolQuery?.count>=1);
 const python=(await call("bridge_tool_query",{toolName:"python_call_graph",traceId:boot.traceId,arguments:{projectRoot:workspace}})).result;assert.equal(python.nodeCount,2);assert.ok(python.internalEdgeCount>=1);
 const skills=await call("skill_catalog",{sources:["mssr-first-party"],maxResults:10});
 assert.match(JSON.stringify(skills),/mssr-agent-routing/);
 ok("installed stdio: 161 tools, TypeScript semantic parser, Python AST, MSSR and onboarding");
 await client.close();client=undefined;
 let output="";
 child=spawn(process.execPath,[launcher,profile,"http"],{cwd:code,env,stdio:["ignore","pipe","pipe"],windowsHide:true});
 for(const stream of [child.stdout,child.stderr])stream.on("data",v=>{output=(output+v).slice(-5000)});
 const base="http://127.0.0.1:"+port,deadline=Date.now()+60000;
 while(true){if(child.exitCode!==null)throw Error("HTTP exited: "+output);try{const r=await fetch(base+"/readyz",{signal:AbortSignal.timeout(1000)});if(r.ok)break;}catch{}if(Date.now()>deadline)throw Error("HTTP not ready: "+output);await new Promise(r=>setTimeout(r,200));}
 const status=await (await fetch(base+"/status")).json();assert.equal(status.server.version,manifest.version);
 const response=await fetch(base+"/mcp",{method:"POST",headers:{"content-type":"application/json","mcp-protocol-version":"2026-07-28","mcp-method":"tools/list"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{name:"bundle-test",version:"1"},"io.modelcontextprotocol/clientCapabilities":{}}}})});
 assert.equal(response.status,200);const raw=await response.text(),line=raw.split(/\r?\n/).find(x=>x.startsWith("data: "));assert.equal(JSON.parse(line?line.slice(6):raw).result.tools.length,161);
 ok("installed HTTP modern handshake and exact candidate version");
 console.log(JSON.stringify({ok:true,checks:checks.length,version:manifest.version,tools:161,files:manifest.files.length+1,independentInstall:true,physicalHost:"same Windows host"}));
}finally{
 if(client)await client.close().catch(()=>{});
 if(child&&child.exitCode===null&&child.signalCode===null){
  if(process.platform==="win32")spawnSync("taskkill",["/PID",String(child.pid),"/T","/F"],{windowsHide:true,stdio:"ignore"});
  else child.kill("SIGTERM");
  await new Promise(r=>setTimeout(r,500));
 }
 await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:400});
}
