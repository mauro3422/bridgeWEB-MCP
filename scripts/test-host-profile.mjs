import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:net";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {buildLaunchPlan} from "./start-portable.mjs";
import {waitIsolatedHttpReady} from "./wait-isolated-http-ready.mjs";

const repo=process.cwd();
const dist=path.resolve(process.env.BRIDGE_TEST_DIST||"dist");
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-host-profile-"));
const workspace=path.join(tmp,"workspace"),runtime=path.join(tmp,"runtime"),install=path.join(tmp,"install");
const profileFile=path.join(tmp,"profile.bridge-profile.json");
let client,child,checks=0;
const ok=label=>{checks++;console.log("PASS",label)};
try{
  for(const dir of [workspace,runtime,install])await fs.mkdir(dir);
  await fs.mkdir(path.join(install,"scripts"));
  await fs.cp(dist,path.join(install,"dist"),{recursive:true});
  // Use the installed dependency tree, not a second npm installation.
  await fs.symlink(path.join(repo,"node_modules"),path.join(install,"node_modules"),process.platform==="win32"?"junction":"dir");
  await fs.copyFile(path.join(repo,"package.json"),path.join(install,"package.json"));
  await fs.copyFile(path.join(repo,"scripts","start-portable.mjs"),path.join(install,"scripts","start-portable.mjs"));
  for(const rel of ["src/tools/shared/python_ast_helper.py","integrations/images/prepare_chat_preview.py","integrations/images/prepare_reference_pack.py","integrations/images/prepare_character_views.py"]){
    await fs.mkdir(path.dirname(path.join(install,rel)),{recursive:true});
    await fs.copyFile(path.join(repo,rel),path.join(install,rel));
  }
  const launcher=path.join(install,"scripts","start-portable.mjs");
  const sock=createServer();
  await new Promise((r,j)=>{sock.once("error",j);sock.listen(0,"127.0.0.1",r)});
  const port=sock.address().port;await new Promise(r=>sock.close(r));
  const profile={schemaVersion:1,workspaceRoot:workspace,runtimeRoot:runtime,httpPort:port,providers:[],providerSettings:{}};
  await fs.writeFile(profileFile,JSON.stringify(profile));
  const inherited={...process.env,BRIDGE_MCP_TOOL_PROFILE:"full",BRIDGE_MCP_PROVIDERS:"blender",BRIDGE_MCP_ALLOWED_ROOTS:repo,BRIDGE_MCP_PATH_POLICY_DISABLED:"1",BRIDGE_MCP_HTTP_ALLOW_REMOTE:"1",BRIDGE_MCP_METRICS_DIR:path.join(tmp,"wrong"),MSSR_WORKSPACE_ROOT:repo,CODEX_HOME:repo,MAURO_BLENDER_MCP_ROOT:repo,NODE_OPTIONS:"--invalid-inherited-option",ROBLOX_OPEN_CLOUD_API_KEY:"test-sentinel",SECRET_TEST:"test-sentinel"};
  const plan=buildLaunchPlan(profile,profileFile,"stdio",inherited,install);
  assert.equal(plan.cwd,runtime);
  assert.equal(plan.env.BRIDGE_MCP_ALLOWED_ROOTS,[workspace,runtime].join(path.delimiter));
  assert.equal(plan.env.BRIDGE_MCP_PATH_POLICY_DISABLED,"0");
  assert.equal(plan.env.BRIDGE_MCP_HTTP_ALLOW_REMOTE,"0");
  assert.equal(plan.env.BRIDGE_MCP_METRICS_DIR,path.join(runtime,"data"));
  assert.equal(plan.env.CODEX_HOME,path.join(runtime,"codex"));
  assert.equal(plan.env.MSSR_WORKSPACE_ROOT,workspace);
  assert.equal(plan.env.MSSR_STATE_ROOT,path.join(runtime,"data","mssr-state"));
  for(const k of ["NODE_OPTIONS","ROBLOX_OPEN_CLOUD_API_KEY","SECRET_TEST","MAURO_BLENDER_MCP_ROOT"])assert.equal(plan.env[k],undefined);
  ok("personal settings and credentials not inherited; scoped runtime and workspace");
  for(const patch of [{schemaVersion:2},{workspaceRoot:runtime},{workspaceRoot:path.parse(workspace).root},{runtimeRoot:install},{workspaceRoot:"relative"},{httpPort:1},{providers:["quietdesk"]},{providers:["blender"]},{providerSettings:{NODE_OPTIONS:"--inspect"}},{providers:["tablet-whiteboard"],providerSettings:{TABLET_WHITEBOARD_URL:"http://10.evil.com"}}]){
    assert.throws(()=>buildLaunchPlan({...profile,...patch},profileFile,"stdio",inherited,install));
  }
  const inside=path.join(workspace,"profile.json");await fs.writeFile(inside,"{}");
  assert.throws(()=>buildLaunchPlan(profile,inside,"stdio",inherited,install),/outside/);
  const opt=buildLaunchPlan({...profile,providers:["godot","bambu","godot"],providerSettings:{BRIDGE_BAMBU_MCP_SERVER_PATH:path.join(tmp,"server.py")}},profileFile,"stdio",inherited,install);
  assert.equal(opt.env.BRIDGE_MCP_PROVIDERS,"bambu,godot");
  ok("strict profile validation and explicit optional providers");
  const check=spawnSync(process.execPath,[launcher,profileFile,"http","--check"],{encoding:"utf8",env:{...inherited,NODE_OPTIONS:""},cwd:repo});
  assert.equal(check.status,0,check.stderr);
  assert.equal(JSON.parse(check.stdout).providerReadiness,"not-probed");
  assert.deepEqual(await fs.readdir(runtime),[]);
  ok("launcher check has no runtime writes");
  client=new Client({name:"host-profile-test",version:"1.0.0"},{capabilities:{}});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[launcher,profileFile,"stdio"],cwd:repo,env:{...inherited,NODE_OPTIONS:""},stderr:"pipe"}));
  assertPortableCatalog((await client.listTools()).tools);
  assert.match(client.getInstructions()||"",/portable profile/);
  const file=path.join(workspace,"hello.txt");
  await fs.writeFile(file,"neutral profile");
  const read=await client.callTool({name:"read_text_file",arguments:{path:file}});
  assert.notEqual(read.isError,true,JSON.stringify(read));
  assert.match(JSON.stringify(read),/neutral profile/);
  const write=await client.callTool({name:"write_text_file",arguments:{path:file,content:"without routing"}});
  assert.match(JSON.stringify(write),/mssr-lifecycle-preflight-required/);
  assert.equal(await fs.readFile(file,"utf8"),"neutral profile");
  const denied=await client.callTool({name:"read_text_file",arguments:{path:profileFile}});
  assert.match(JSON.stringify(denied),/Path is outside bridge-mcp allowed roots/);
  const store=path.join(runtime,"data","gcode-snapshots");await fs.mkdir(store,{recursive:true});
  const snapshot=JSON.stringify({schema:"gcode-workspace-v1",name:"fixture",sourceSha256:"a".repeat(64),plate:1,heights:[0.2],segments:[[0,0,1,1,0,0.1,null,"wall",null]],scope:{minZ:null,maxZ:null},semantics:"extrusion centerlines; parsed extrusion Z; no travel or line-index guarantee"});
  const id=crypto.createHash("sha256").update(snapshot).digest("hex");
  await fs.writeFile(path.join(store,id+".json"),snapshot);
  const view=await client.callTool({name:"gcode_workspace_open",arguments:{snapshotId:id}});
  assert.match(JSON.stringify(view),/fixture/);
  ok("real stdio launch: 163 tools, workspace read, unrouted write blocked, profile denied, local G-code snapshot");
  const project=path.join(workspace,"first-project");
  await fs.mkdir(project);
  const tool=async(name,args)=>{
    const r=await client.callTool({name,arguments:args});
    const t=r.content?.find(x=>x.type==="text");
    assert.ok(t,JSON.stringify(r).slice(0,1000));
    return JSON.parse(t.text);
  };
  const intent={domains:["coding","filesystem"],actions:["create","document"],artifacts:["project","document"],needs:["safe-editing"],signals:["nominal"],risk:"write",ambiguity:"low"};
  const task="Initialize the explicitly authorized empty fixture project and its instructions";
  const before=await tool("project_context_load",{projectRoot:project,task,intent,includeGuides:false});
  assert.equal(before.onboarding?.agentsStatus,"missing",JSON.stringify(before).slice(0,1200));
  assert.equal(before.onboarding?.manifestStatus,"missing");
  assert.deepEqual(await fs.readdir(project),[],"context load must not create files");
  const initArgs=before.onboarding.initialization.arguments;
  assert.deepEqual(initArgs,{root:project,scope:"project",initializeMissing:true,cleanupLegacyArtifacts:false});
  const boot=await tool("skill_bootstrap",{projectRoot:project,task,intent,caller:"chatgpt-web",stage:"start",maxEnvelopeChars:40000});
  assert.ok(boot.traceId,JSON.stringify(boot).slice(0,1200));
  assert.equal(boot.status,"complete",JSON.stringify({status:boot.status,nextAction:boot.nextAction,gate:boot.lifecycleGate}));
  const traceId=boot.traceId;
  const agents="# AGENTS.md\n\n## Purpose\n- Goal: portable onboarding fixture.\n\n## Verification\n- Read files and verify exact bytes.\n";
  const mutate=async(name,args)=>tool("bridge_tool_action",{toolName:name,confirmToolName:name,traceId,projectRoot:project,arguments:args});
  const written=await mutate("write_text_file",{path:path.join(project,"AGENTS.md"),content:agents});
  assert.equal(await fs.readFile(path.join(project,"AGENTS.md"),"utf8"),agents,JSON.stringify(written).slice(0,1200));
  const initialized=await mutate("project_context_initialize",initArgs);
  assert.equal(JSON.parse(await fs.readFile(path.join(project,".mssr","project-context.json"),"utf8")).schemaVersion,1,JSON.stringify(initialized).slice(0,1200));
  const loaded=await tool("project_context_load",{projectRoot:project,task,intent,includeGuides:false});
  assert.equal(loaded.onboarding.agentsStatus,"present");
  assert.equal(loaded.onboarding.manifestStatus,"valid");
  assert.equal(loaded.onboarding.requiresReview,false);
  assert.equal(loaded.onboarding.initialization,undefined);
  assert.equal(loaded.onboarding.agentsDraft,undefined);
  const again=await mutate("project_context_initialize",initArgs);
  assert.equal(again.result?.idempotent,true,JSON.stringify(again).slice(0,1600));
  assert.equal(await fs.readFile(path.join(project,"AGENTS.md"),"utf8"),agents);
  ok("new project: read-only discovery, actual MSSR bootstrap, authorized AGENTS write and canonical initialization, readback and idempotence");
  // The runtime directory is writable to the agent, but never the owner of
  // executable helpers shipped with the code installation.
  for(const rel of ["src/tools/shared/python_ast_helper.py","integrations/images/prepare_chat_preview.py"]){
    await fs.mkdir(path.dirname(path.join(runtime,rel)),{recursive:true});
    await fs.writeFile(path.join(runtime,rel),"raise RuntimeError('runtime shadow helper must not run')\n");
  }
  const py=path.join(project,"demo.py");
  await fs.writeFile(py,"def leaf():\n    return 42\n\ndef caller():\n    return leaf()\n");
  const graph=await tool("python_call_graph",{projectRoot:project});
  assert.equal(graph.nodeCount,2,JSON.stringify(graph).slice(0,1200));
  assert.ok(graph.internalEdgeCount>=1);
  const png=path.join(project,"fixture.png"),jpg=path.join(project,"preview.jpg");
  const make=spawnSync("python",["-c","from PIL import Image; import sys; Image.new('RGB',(320,320),(20,80,120)).save(sys.argv[1])",png],{encoding:"utf8",windowsHide:true});
  assert.equal(make.status,0,make.stderr);
  const preview=await client.callTool({name:"bridge_tool_action",arguments:{toolName:"image_chat_preview_prepare",confirmToolName:"image_chat_preview_prepare",traceId,projectRoot:project,arguments:{inputPath:png,outputPath:jpg,maxWidth:256,maxHeight:256,maxBytes:32768}}});
  assert.notEqual(preview.isError,true,JSON.stringify(preview).slice(0,1200));
  const jpeg=await fs.readFile(jpg);
  assert.equal(jpeg.subarray(0,2).toString("hex"),"ffd8");
  assert.ok(jpeg.length<=32768);
  const deniedCode=await client.callTool({name:"read_text_file",arguments:{path:path.join(install,"src/tools/shared/python_ast_helper.py")}});
  assert.match(JSON.stringify(deniedCode),/Path is outside bridge-mcp allowed roots/);
  ok("real Python AST and JPEG preview resolve trusted code helpers; writable runtime shadows ignored and code read denied");
  const existing=path.join(workspace,"existing-project");
  await fs.mkdir(path.join(existing,".mssr"),{recursive:true});
  await fs.writeFile(path.join(existing,"AGENTS.md"),"# Original instructions");
  await fs.writeFile(path.join(existing,"AGENTS.override.md"),"# Override instructions");
  const broken=path.join(existing,".mssr","project-context.json");
  await fs.writeFile(broken,"{invalid json");
  const review=await tool("project_context_load",{projectRoot:existing,task:"inspect existing project",includeGuides:false});
  assert.equal(review.onboarding.agentsStatus,"present");
  assert.equal(review.onboarding.manifestStatus,"invalid");
  assert.equal(review.onboarding.initialization,undefined);
  assert.equal(review.onboarding.agentsDraft,undefined);
  assert.match(review.onboarding.repairInstruction,/Preserve durable data/);
  assert.ok(review.documents.some(d=>d.kind==="agents"&&d.text.includes("Override instructions")));
  assert.equal(await fs.readFile(broken,"utf8"),"{invalid json");
  const omitted=await tool("project_context_load",{projectRoot:existing,includeAgents:false,includeProjectContext:false,includeGuides:false});
  assert.equal(omitted.onboarding.agentsStatus,"not-requested");
  assert.equal(omitted.onboarding.agentsDraft,undefined);
  ok("existing override and invalid manifest preserved; no onboarding write or implicit repair");
  await client.close();client=undefined;
  const base="http://127.0.0.1:"+port;
  let output="";
  child=spawn(process.execPath,[launcher,profileFile,"http"],{cwd:repo,env:{...inherited,NODE_OPTIONS:""},stdio:["ignore","pipe","pipe"],windowsHide:true});
  child.stdout.on("data",x=>{output=(output+x).slice(-5000)});
  child.stderr.on("data",x=>{output=(output+x).slice(-5000)});
  await waitIsolatedHttpReady({child,baseUrl:base,label:"host-profile",diagnostics:()=>output});
  const status=await (await fetch(base+"/status")).json();
  assert.equal(status.server.name,"bridge-mcp");
  const response=await fetch(base+"/mcp",{method:"POST",headers:{"content-type":"application/json","mcp-protocol-version":"2026-07-28","mcp-method":"tools/list"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{name:"host-profile-test",version:"1.0.0"},"io.modelcontextprotocol/clientCapabilities":{}}}})});
  assert.equal(response.status,200);
  const raw=await response.text(),line=raw.split(/\r?\n/).find(x=>x.startsWith("data: "));
  assertPortableCatalog(JSON.parse(line?line.slice(6):raw).result.tools);
  ok("real HTTP launch with separate code/runtime roots and 163 tools");
  console.log(JSON.stringify({checks,workspaceSeparated:true,portableTools:163}));
}finally{
  if(client)await client.close().catch(()=>{});
  if(child&&child.exitCode===null&&child.signalCode===null){
    if(process.platform==="win32")spawnSync("taskkill",["/PID",String(child.pid),"/T","/F"],{windowsHide:true,stdio:"ignore"});
    else child.kill("SIGTERM");
    await new Promise(r=>setTimeout(r,500));
  }
  await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:400});
}

function assertPortableCatalog(tools) {
  const names = new Set(tools.map(tool => tool.name));
  assert.equal(tools.length, 163);
  assert.equal(names.size, tools.length);
  assert.ok(names.has('git_regression_audit'));
  assert.ok(names.has('work_follow_revoke'));
  for (const name of ['sala_consultar', 'sala_registrar', 'mcp_local_consultar', 'mcp_local_gestionar']) {
    assert.ok(!names.has(name), name);
  }
}
