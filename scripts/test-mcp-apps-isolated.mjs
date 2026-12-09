import { waitIsolatedHttpReady } from "./wait-isolated-http-ready.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const dist = path.resolve(process.argv[2] || "dist");
const { createMcpAppResourceRegistry, MCP_APP_PROBE_URI: uri, MCP_APP_PROBE_TOOL: tool, MCP_APP_MIME_TYPE: mime, mcpAppStructuredContent } =
  await import(pathToFileURL(path.join(dist, "mcp-app-resources.js")).href);
const fixture = { uri, name: "test", description: "test", html: "<!doctype html><p>test</p>" };
const registry = createMcpAppResourceRegistry([fixture]);
assert.equal(registry.read(uri).text, fixture.html);
assert.equal(registry.read("ui://mauroprime/../secret"), undefined);
assert.throws(() => createMcpAppResourceRegistry([fixture, fixture]), /Duplicate/);
assert.throws(() => createMcpAppResourceRegistry([{ ...fixture, uri: "file:///secret" }]), /Invalid/);
assert.throws(() => createMcpAppResourceRegistry([{ ...fixture, html: "x".repeat(524289) }]), /limit/);
assert.equal(mcpAppStructuredContent("system_info", { ready: true }), undefined);
assert.equal(mcpAppStructuredContent(tool, { error: "test" }), undefined);

const temp = await fs.mkdtemp(path.join(os.tmpdir(), "bridge-mcp-apps-"));
const reserve = net.createServer();
await new Promise((resolve, reject) => { reserve.once("error", reject); reserve.listen(0, "127.0.0.1", resolve); });
const port = reserve.address().port;
await new Promise(resolve => reserve.close(resolve));
const data = path.join(temp, "data"), logs = path.join(temp, "logs");
await fs.mkdir(data); await fs.mkdir(logs);
const env = {
  ...process.env, BRIDGE_MCP_HTTP_HOST: "127.0.0.1", BRIDGE_MCP_HTTP_PORT: String(port), BRIDGE_MCP_HTTP_PATH: "/mcp",
  BRIDGE_MCP_METRICS_DIR: data, BRIDGE_MCP_LOG_DIR: logs,
  BRIDGE_MCP_METRICS_SQLITE: path.join(data, "metrics.sqlite"),
  BRIDGE_MCP_MSSR_EVENTS_JSONL: path.join(logs, "events.jsonl"),
  BRIDGE_MCP_MSSR_INGEST_TOKEN_FILE: path.join(data, "ingest.token"),
  BRIDGE_MCP_SKILL_HEALTH_PATH: path.join(data, "skill-health.json"),
  BRIDGE_MCP_PROJECT_HEALTH_PATH: path.join(data, "project-health.json"),
  BRIDGE_MCP_PROJECT_HEALTH_ROOT: temp,
  BRIDGE_MCP_RUNTIME_HEALTH_PATH: path.join(data, "runtime-health.json"),
  BRIDGE_MCP_PROJECT_SITUATION_PATH: path.join(data, "project-situation.json"),
  BRIDGE_MCP_PROJECT_SITUATION_ROOT: temp,
};
let child, stderr = "", id = 0;
const base = "http://127.0.0.1:" + port;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function decode(body) {
  try { return JSON.parse(body); } catch {
    const row = body.split(/\r?\n/).find(l => l.startsWith("data: ") && l.includes('"id"'));
    if (row) return JSON.parse(row.slice(6));
    throw new Error("Unparseable RPC response: " + body.slice(0, 500));
  }
}
async function request(method, params, modern, session, notification = false) {
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (modern) {
    headers["Mcp-Protocol-Version"] = "2026-07-28";
    headers["Mcp-Method"] = method;
    if (method === "tools/call") headers["Mcp-Name"] = params.name;
    if (method === "resources/read") headers["Mcp-Name"] = params.uri;
    params = { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": { name: "mcp-apps-isolated-test", version: "1.0.0" } } };
  } else if (session) {
    headers["Mcp-Session-Id"] = session;
    headers["Mcp-Protocol-Version"] = "2025-06-18";
  }
  const response = await fetch(base + "/mcp", { method: "POST", headers,
    body: JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : {id: ++id}), method, params }), signal: AbortSignal.timeout(method==="tools/call"&&["geometry_topology_prepare","geometry_assembly_prepare"].includes(params.name)?360000:12000) });
  const body = await response.text();
  return { status: response.status, session: response.headers.get("mcp-session-id"), message: notification && !body ? {} : decode(body) };
}
function result(r) {
  assert.equal(r.status, 200, JSON.stringify(r.message).slice(0, 500));
  assert.ok(!r.message.error, JSON.stringify(r.message.error));
  return r.message.result;
}
async function check(modern, session) {
  const list = result(await request("tools/list", {}, modern, session));
  const spec = list.tools.find(t => t.name === tool);
  assert.equal(spec?._meta?.ui?.resourceUri, uri);
  assert.equal(spec.annotations.readOnlyHint, true);
  const resources = result(await request("resources/list", {}, modern, session));
  assert.equal(resources.resources.find(r => r.uri === uri)?.mimeType, mime);
  const read = result(await request("resources/read", {uri}, modern, session));
  const app = read.contents[0];
  assert.equal(app.mimeType, mime);
  assert.equal(app.uri, uri);
  assert.match(app.text, /MauroPrime Bridge/);
  assert.deepEqual(app._meta?.ui?.csp?.connectDomains, []);
  const called = result(await request("tools/call", {name: tool, arguments: {}}, modern, session));
  assert.deepEqual(called.structuredContent, {schema:"bridge-mcp-app-probe-v1",ready:true,resourceUri:uri,writes:false});
  assert.ok(called.content.some(c => c.type === "text"));
  for (const unknown of ["ui://mauroprime/unknown/v1.html", "mauroprime://local-file/not-a-session-token", "file:///C:/Windows/win.ini"]) {
    const failure = await request("resources/read", {uri: unknown}, modern, session);
    assert.ok(failure.message.error, "Unknown or private URI must fail: " + unknown);
  }
  if (process.env.BRIDGE_TEST_GCODE_SNAPSHOT) {
    const snapshotId=process.env.BRIDGE_TEST_GCODE_SNAPSHOT;
    const gcodeUri=list.tools.find(t=>t.name==="gcode_workspace_open")?._meta?.ui?.resourceUri;
    assert.equal(gcodeUri,"ui://mauroprime/gcode-workspace/v3.html");
    assert.equal(list.tools.find(t=>t.name==="gcode_workspace_open").annotations.readOnlyHint,true);
    assert.ok(resources.resources.some(r=>r.uri===gcodeUri&&r.mimeType===mime));
    const page=result(await request("resources/read",{uri:gcodeUri},modern,session)).contents[0];
    assert.match(page.text,/G-Code Workspace/);assert.match(page.text,/pointerdown/);
    assert.deepEqual(page._meta.ui.csp.connectDomains,[]);
    assert.deepEqual(page._meta["openai/ui"].availableDisplayModes,["inline","fullscreen"]);
    const opened=result(await request("tools/call",{name:"gcode_workspace_open",arguments:{snapshotId}},modern,session)).structuredContent;
    assert.equal(opened.schema,"gcode-workspace-v1");assert.equal(opened.snapshotId,snapshotId);assert.equal(opened.writes,false);
    assert.equal(opened.semantics,"extrusion centerlines; parsed extrusion Z; no travel or line-index guarantee");
    assert.ok(opened.segments.length>0&&opened.heights.length>0);
    if(process.env.BRIDGE_TEST_GCODE_VISUAL==="1"){assert.deepEqual(opened.visual.filamentColors,["#000000","#64A83E"]);assert.equal(opened.visual.sourceLines.length,opened.segments.length);assert.equal(opened.visual.roles.filter(r=>r==="tower").length,692);assert.equal(opened.visual.wholeFilePurge.changePurgeFilamentMm,195.802);}
    if(process.env.BRIDGE_TEST_GCODE_BASELINE){
      const baseline=JSON.parse(await fs.readFile(process.env.BRIDGE_TEST_GCODE_BASELINE,"utf8"));
      if(process.env.BRIDGE_TEST_GCODE_VERSION){
        const verify=baseline.tools.find(t=>t.name==="bridge_verify_all");
        assert.ok(["0.6.206","0.6.207","0.6.208"].includes(verify.inputSchema.properties.expectedServerVersion.default));
        verify.inputSchema.properties.expectedServerVersion.default=process.env.BRIDGE_TEST_GCODE_VERSION;
      }
      const sortBy=(a,k)=>[...a].sort((x,y)=>x[k].localeCompare(y[k]));
      assert.deepEqual(sortBy(list.tools.filter(t=>t.name!=="gcode_workspace_open"),"name"),sortBy(baseline.tools.filter(t=>t.name!=="gcode_workspace_open"),"name"));
      assert.deepEqual(sortBy(resources.resources.filter(r=>r.uri!==gcodeUri),"uri"),sortBy(baseline.resources,"uri"));
      const {createHash}=await import("node:crypto");
      for(const r of baseline.resources){const old=result(await request("resources/read",{uri:r.uri},modern,session)).contents[0];assert.equal(createHash("sha256").update(old.text).digest("hex"),baseline.hashes[r.uri]);}
      console.log(JSON.stringify({baselineParity:true,protocol:modern?"2026-07-28":"2025-06-18",oldTools:baseline.tools.length,oldResources:baseline.resources.length}));
    }
    for(const args of [{snapshotId:"../outside"},{snapshotId:"0".repeat(64)},{snapshotId,path:"C:/Windows/win.ini"}]){
      const failure=await request("tools/call",{name:"gcode_workspace_open",arguments:args},modern,session);
      assert.ok(!failure.message.result?.structuredContent,"Invalid snapshot request returned data");
      assert.ok(failure.message.error||failure.message.result?.isError||failure.message.result?.content?.some(c=>c.type==="text"&&c.text.includes("error")),"Invalid snapshot request was not rejected");
    }
    console.log(JSON.stringify({gcodeWorkspace:true,protocol:modern?"2026-07-28":"2025-06-18",snapshotId,segments:opened.segments.length,heights:opened.heights.length,negativeCases:3}));
  }
  if (process.env.BRIDGE_TEST_GEOMETRY_PATCH === "1") {
    const geometryUri="ui://mauroprime/geometry-patch/v1.html";
    const open=list.tools.find(t=>t.name==="geometry_patch_open");
    const validate=list.tools.find(t=>t.name==="geometry_patch_validate");
    assert.equal(open?._meta?.ui?.resourceUri,geometryUri);
    assert.ok(validate?._meta?.ui?.visibility?.includes("app"));
    assert.equal(validate.annotations.readOnlyHint,true);
    assert.ok(resources.resources.some(r=>r.uri===geometryUri&&r.mimeType===mime));
    const page=result(await request("resources/read",{uri:geometryUri},modern,session)).contents[0];
    assert.match(page.text,/pointerdown/);
    assert.deepEqual(page._meta.ui.csp.connectDomains,[]);
    const geometry=result(await request("tools/call",{name:"geometry_patch_open",arguments:{}},modern,session)).structuredContent;
    assert.equal(geometry.schema,"geometry-patch-open-v1");
    const proposal={revision:geometry.revision,vertices:geometry.vertices.map((v,i)=>i===0?{...v,x:141,z:120.3}:v),recessDepthMm:5};
    const audit=result(await request("tools/call",{name:"geometry_patch_validate",arguments:proposal},modern,session)).structuredContent;
    assert.equal(audit.valid,true);
    assert.equal(audit.movedVertices,1);
    assert.equal(audit.writes,false);
    const malformed=await request("tools/call",{name:"geometry_patch_validate",arguments:{...proposal,revision:"stale"}},modern,session);
    const errorText=malformed.message.result?.content?.find(c=>c.type==="text")?.text;
    const errorPayload=errorText?JSON.parse(errorText):null;
    assert.ok(malformed.message.error||malformed.message.result?.isError||(typeof errorPayload?.error==="string"&&!malformed.message.result?.structuredContent),"Stale revision must be rejected");
    assert.notEqual(malformed.message.result?.structuredContent?.valid,true);
    console.log(JSON.stringify({geometryPatch:true,protocol:modern?"2026-07-28":"2025-06-18",schema:true,resource:true,validation:true,staleRejected:true}));
  }
  if(process.env.BRIDGE_TEST_GEOMETRY_VIEWPORT==="1"){
    const viewportUri="ui://mauroprime/geometry-viewport/v1.html";
    assert.equal(list.tools.find(t=>t.name==="geometry_viewport_open")?._meta?.ui?.resourceUri,viewportUri);
    assert.ok(resources.resources.some(r=>r.uri===viewportUri&&r.mimeType===mime));
    const page=result(await request("resources/read",{uri:viewportUri},modern,session)).contents[0];
    assert.match(page.text,/id="view3"/);assert.match(page.text,/toDataURL/);
    assert.deepEqual(page._meta.ui.csp.connectDomains,[]);
    const opened=result(await request("tools/call",{name:"geometry_viewport_open",arguments:{}},modern,session)).structuredContent;
    assert.equal(opened.schema,"geometry-patch-open-v1");assert.equal(opened.writes,false);
    assert.equal(opened.vertices.length,8);
    console.log(JSON.stringify({viewport:true,protocol:modern?"2026-07-28":"2025-06-18",canvasResource:true,structuredContent:true}));
  }
  if(process.env.BRIDGE_TEST_WORKSPACE_FIXTURE){
    const snapshotPath=path.join(temp,"geometry-workspace-region.json");
    await fs.copyFile(path.join(process.env.BRIDGE_TEST_WORKSPACE_FIXTURE,"region.json"),snapshotPath);
    const expectedSha256=(await import("node:crypto")).createHash("sha256").update(await fs.readFile(snapshotPath)).digest("hex");
    const route=result(await request("tools/call",{name:"skill_bootstrap",arguments:{task:"Persist isolated geometry workspace fixture only",intent:{domains:["coding","blender"],actions:["save","test"],artifacts:["model-3d"],needs:["integrity-verification"],signals:["nominal"],risk:"write",ambiguity:"low"},caller:"other",stage:"persist",completedPhases:["discovery","safety","implementation","verification"],maxContextChars:12000}},modern,session));
    const routing=JSON.parse(route.content.find(c=>c.type==="text").text);
    assert.ok(routing.traceId,JSON.stringify(routing).slice(0,500));
    assert.notEqual(routing.mustContinue,true);
    const traceId=routing.traceId;
    const imported=result(await request("tools/call",{name:"geometry_workspace_import",arguments:{snapshotPath,expectedSha256,traceId}},modern,session));
    const info=JSON.parse(imported.content.find(c=>c.type==="text").text);
    assert.equal(info.snapshotId,expectedSha256,JSON.stringify(info).slice(0,1000));
    const spec=list.tools.find(t=>t.name==="geometry_workspace_open");
    const workspaceUri="ui://mauroprime/geometry-workspace/v2.html";
    assert.equal(spec._meta.ui.resourceUri,workspaceUri);
    assert.ok(resources.resources.some(r=>r.uri===workspaceUri&&r.mimeType===mime));
    const page=result(await request("resources/read",{uri:workspaceUri},modern,session)).contents[0];
    assert.match(page.text,/geometry_workspace_draft/);
    const legacyWorkspaceUri="ui://mauroprime/geometry-workspace/v1.html";
    assert.ok(resources.resources.some(r=>r.uri===legacyWorkspaceUri&&r.mimeType===mime));
    const legacyPage=result(await request("resources/read",{uri:legacyWorkspaceUri},modern,session)).contents[0];
    assert.equal(legacyPage.text,page.text);
    assert.match(page.text,process.env.BRIDGE_TEST_WORKSPACE_PERSPECTIVE==="1"?/version:"1\.8\.3"/:process.env.BRIDGE_TEST_WORKSPACE_OCCLUSION==="1"?/version:"1\.8\.2"/:process.env.BRIDGE_TEST_WORKSPACE_ORBIT==="1"?/version:"1\.8\.1"/:process.env.BRIDGE_TEST_WORKSPACE_DEPTH==="1"?/version:"1\.8\.0"/:/version:"1\.7\.0"/);
    if(process.env.BRIDGE_TEST_WORKSPACE_OCCLUSION==="1"){assert.match(page.text,/function exactFront\(/);assert.match(page.text,/function clipDepthMarker\(/);}
    if(process.env.BRIDGE_TEST_WORKSPACE_DEPTH==="1"){assert.match(page.text,/function rasterSolid\(/);assert.match(page.text,/id="xray"/);}
    assert.match(page.text,/id="selectionTools"/);
    assert.match(page.text,/function transformedPoint\(/);
    assert.match(page.text,/TOPOLOGY_REQUEST_ONLY/);
    assert.match(page.text,/id="modeLabel"/);
    assert.match(page.text,/function axisGuide\(/);
    assert.match(page.text,/transformHud/);
    assert.doesNotMatch(page.text,/id="xyz"/);
    assert.match(page.text,/SELECTION_ONLY/);
    assert.doesNotMatch(page.text,/id="(?:viewbar|wire|front|top|iso)"/);
    assert.deepEqual(page._meta.ui.csp.connectDomains,[]);
    const m=result(await request("tools/call",{name:"geometry_workspace_open",arguments:{snapshotId:info.snapshotId}},modern,session)).structuredContent;
    assert.equal(m.schema,"geometry-workspace-open-v1");
    assert.equal(m.vertices.length,9);
    const v=m.vertices.find(v=>!v.locked);
    const args={snapshotId:m.snapshotId,revision:m.revision,traceId,moves:[{id:v.id,xyz:[v.xyz[0],v.xyz[1],.35]}]};
    const draft=result(await request("tools/call",{name:"geometry_workspace_draft",arguments:args},modern,session)).structuredContent;
    assert.equal(draft.state,"DRAFT");assert.equal(draft.originalSceneModified,false);
    const refused=result(await request("tools/call",{name:"geometry_workspace_draft",arguments:{...args,moves:[{id:m.vertices.find(v=>v.locked).id,xyz:[0,0,0]}]}},modern,session));
    assert.ok(refused.isError||typeof JSON.parse(refused.content.find(c=>c.type==="text").text).error==="string");
    console.log(JSON.stringify({workspace:true,protocol:modern?"2026-07-28":"2025-06-18",snapshot:m.snapshotId,draft:draft.draftId,lockedRejected:true}));
  }
  if(process.env.BRIDGE_TEST_GEOMETRY_CANDIDATES==="1"){
    const {createHash}=await import("node:crypto"),hash=b=>createHash("sha256").update(b).digest("hex");
    const views=[["geometry_topology_open","ui://mauroprime/geometry-topology/v1.html","c740a4a6a47d8748cb371dd5006077aef764a43b9a41c23ebe305a50b42367a0"],["geometry_topology_review","ui://mauroprime/geometry-review/v1.html","7c813b1a7bf477c6e3faf2ec0fa8f5895f48d7ccca2c6b12dde73f12d97954d1"],["geometry_assembly_open","ui://mauroprime/geometry-assembly/v1.html","60d5d0475112039bc1f03b8853fa3cfda33469d57cdbdd23b23272695feb4582"]];
    for(const [name,uri,sha] of views){const t=list.tools.find(t=>t.name===name);assert.equal(t?._meta?.ui?.resourceUri,uri);assert.deepEqual(t._meta.ui.visibility,["model"]);assert.equal(t.annotations.readOnlyHint,true);assert.ok(resources.resources.some(r=>r.uri===uri&&r.mimeType===mime));const p=result(await request("resources/read",{uri},modern,session)).contents[0];assert.equal(hash(p.text),sha);assert.deepEqual(p._meta.ui.csp.connectDomains,[]);}
    for(const name of ["geometry_topology_propose","geometry_topology_prepare","geometry_topology_approve","geometry_assembly_draft","geometry_assembly_revise","geometry_assembly_prepare"]){const t=list.tools.find(t=>t.name===name);assert.ok(t);assert.equal(t.annotations.readOnlyHint,false);assert.equal(t.inputSchema.additionalProperties,false);assert.ok(t.inputSchema.properties.traceId);assert.ok(!t._meta?.ui?.visibility?.includes("app"));}
    assert.ok(list.tools.some(t=>t.name==="geometry_topology_status"));
    const fixture="D:/Dev/blender-mcp/.mssr/runtime/geometry-lab-b9-FieyjQ",cubePath=path.join(fixture,"CubeGrid.json"),cubeBytes=await fs.readFile(cubePath),snapshotId=hash(cubeBytes),cube=JSON.parse(cubeBytes);
    const sd=path.join(data,"geometry-lab","snapshots");await fs.mkdir(sd,{recursive:true});await fs.writeFile(path.join(sd,snapshotId+".json"),cubeBytes);
    const open=result(await request("tools/call",{name:"geometry_topology_open",arguments:{snapshotId}},modern,session)).structuredContent;assert.equal(open.schema,"geometry-workspace-open-v1");assert.equal(open.vertices.length,56);
    const route=result(await request("tools/call",{name:"skill_bootstrap",arguments:{task:"Persist isolated geometry candidate fixture",intent:{domains:["coding"],actions:["save","test"],artifacts:["code","mcp"],needs:["integrity-verification"],signals:["nominal"],risk:"write",ambiguity:"low"},caller:"other",stage:"persist",completedPhases:["discovery","safety","implementation","verification"],maxContextChars:12000}},modern,session));
    const traceId=JSON.parse(route.content.find(c=>c.type==="text").text).traceId;assert.ok(traceId);
    const textPayload=r=>JSON.parse(r.content.find(c=>c.type==="text").text);
    const saveTool=list.tools.find(t=>t.name==="geometry_topology_local_save");assert.ok(saveTool);assert.equal(saveTool.annotations.readOnlyHint,false);assert.deepEqual(saveTool._meta.ui.visibility,["model","app"]);assert.equal(saveTool._meta["openai/widgetAccessible"],true);
    const journal=[{operation:"delete-face",elementIds:["f:0"]},{operation:"extrude-face",elementIds:["f:1"],distance:.12}];
    const draftArgs={snapshotId,revision:cube.revision,operations:journal,traceId};
    const local=textPayload(result(await request("tools/call",{name:"geometry_topology_local_save",arguments:draftArgs},modern,session)));assert.equal(local.schema,"geometry-local-draft-v1",JSON.stringify(local).slice(0,1200));assert.equal(local.certified,false);assert.equal(local.originalSceneModified,false);assert.deepEqual(local.counts,{vertices:60,edges:116,faces:57});
    const reopened=result(await request("tools/call",{name:"geometry_topology_open",arguments:{snapshotId,draftId:local.draftId}},modern,session)).structuredContent;assert.equal(reopened.localDraft.draftId,local.draftId);assert.equal(hash(JSON.stringify(reopened.localDraft.mesh)),local.meshSha256);assert.deepEqual(reopened.localDraft.operations,journal);assert.equal(reopened.vertices.length,56);
    assert.equal(hash(await fs.readFile(path.join(data,"geometry-lab","local-drafts",local.draftId+".json"))),local.draftId);
    const replayed=textPayload(result(await request("tools/call",{name:"geometry_topology_local_save",arguments:draftArgs},modern,session)));assert.equal(replayed.draftId,local.draftId);
    const denied=textPayload(result(await request("tools/call",{name:"geometry_topology_local_save",arguments:{...draftArgs,traceId:"missing-trace-for-local-draft"}},modern,session)));assert.equal(denied.status,"geometry-draft-trace-required");assert.equal(denied.executed,false);
    const {traceId:_,...unpinned}=draftArgs;const noPin=textPayload(result(await request("tools/call",{name:"geometry_topology_local_save",arguments:unpinned},modern,session)));assert.equal(noPin.status,"geometry-draft-trace-required");assert.equal(noPin.executed,false);
    const pinned=result(await request("tools/call",{name:"geometry_topology_open",arguments:{snapshotId,draftId:local.draftId,saveTraceId:traceId}},modern,session)).structuredContent;assert.equal(pinned.saveTraceId,traceId);assert.equal(pinned.localDraft.draftId,local.draftId);
    console.log(JSON.stringify({localDraft:true,protocol:modern?"2026-07-28":"2025-06-18",persisted:true,reopened:true,replay:true,invalidTraceRejected:true,certified:false}));
    const proposal=textPayload(result(await request("tools/call",{name:"geometry_topology_propose",arguments:{snapshotId,revision:cube.revision,elementIds:[process.env.BRIDGE_TEST_GEOMETRY_REAL_OWNER==="1"&&!modern?"f:1":"f:0"],operation:"delete-face",traceId}},modern,session)));assert.equal(proposal.state,"PROPOSED",JSON.stringify(proposal).slice(0,500));assert.equal(proposal.promoted,false);
    const state=textPayload(result(await request("tools/call",{name:"geometry_topology_status",arguments:{proposalId:proposal.proposalId}},modern,session)));assert.equal(state.state,"PROPOSED");
    const transform=[[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]],components=[{componentId:"cube",snapshotId,revision:cube.revision,transform}];
    const assembly=textPayload(result(await request("tools/call",{name:"geometry_assembly_draft",arguments:{name:"MCP candidate fixture",components,traceId}},modern,session)));assert.ok(assembly.assemblyId,JSON.stringify(assembly).slice(0,500));
    const view=result(await request("tools/call",{name:"geometry_assembly_open",arguments:{assemblyId:assembly.assemblyId}},modern,session)).structuredContent;assert.equal(view.schema,"geometry-review-v1");assert.equal(view.kind,"assembly");assert.equal(view.vertices.length,56);assert.equal(view.promoted,false);
    const child=textPayload(result(await request("tools/call",{name:"geometry_assembly_revise",arguments:{assemblyId:assembly.assemblyId,componentId:"cube",expectedSnapshotId:snapshotId,expectedRevision:cube.revision,transform:[[1,0,0,1],...transform.slice(1)],traceId}},modern,session)));assert.equal(child.parentAssemblyId,assembly.assemblyId);
    const next=result(await request("tools/call",{name:"geometry_assembly_open",arguments:{assemblyId:child.assemblyId}},modern,session)).structuredContent;assert.equal(next.vertices[0].xyz[0],view.vertices[0].xyz[0]+1);
    const unknown=result(await request("tools/call",{name:"geometry_topology_review",arguments:{proposalId:proposal.proposalId}},modern,session));assert.ok(unknown.isError||typeof textPayload(unknown).error==="string");
    if(process.env.BRIDGE_TEST_GEOMETRY_REAL_OWNER==="1"){
      const route2=result(await request("tools/call",{name:"skill_bootstrap",arguments:{task:"Prepare isolated offline Blender topology candidate and inspect it",intent:{domains:["coding","blender"],actions:["execute","test"],artifacts:["model-3d","mcp"],needs:["integrity-verification"],signals:["nominal"],risk:"write",ambiguity:"low"},caller:"other",stage:"implement",completedPhases:["discovery","safety"],maxContextChars:12000}},modern,session));
      const ownerTrace=textPayload(route2).traceId;assert.ok(ownerTrace);
      const prepared=textPayload(result(await request("tools/call",{name:"geometry_topology_prepare",arguments:{proposalId:proposal.proposalId,traceId:ownerTrace}},modern,session)));assert.equal(prepared.state,"PREVIEW_READY",JSON.stringify(prepared).slice(0,1200));assert.equal(prepared.promoted,false);assert.equal(prepared.ownerReceipt.faces,53);assert.equal(prepared.ownerReceipt.coldReopenVerified,true);
      const reviewed=result(await request("tools/call",{name:"geometry_topology_review",arguments:{proposalId:proposal.proposalId}},modern,session)).structuredContent;assert.equal(reviewed.kind,"topology");assert.equal(reviewed.faces.length,53);assert.equal(reviewed.candidateSha256,prepared.candidateSha256);assert.ok(reviewed.vertices.every(v=>v.locked));
      const assembled=textPayload(result(await request("tools/call",{name:"geometry_assembly_prepare",arguments:{assemblyId:child.assemblyId,traceId:ownerTrace}},modern,session)));assert.equal(assembled.schema,"blender-mesh-assembly-candidate-v1",JSON.stringify(assembled).slice(0,1200));assert.equal(assembled.assemblyId,child.assemblyId);assert.equal(assembled.coldReopenVerified,true);assert.equal(assembled.promoted,false);assert.equal(assembled.workingSceneCertified,false);assert.equal(assembled.components[0].transform[0][3],1);
      const again=textPayload(result(await request("tools/call",{name:"geometry_assembly_prepare",arguments:{assemblyId:child.assemblyId,traceId:ownerTrace}},modern,session)));assert.equal(again.replayed,true);assert.equal(again.candidateSha256,assembled.candidateSha256);
      console.log(JSON.stringify({realAssembly:true,protocol:modern?"2026-07-28":"2025-06-18",candidate:assembled.candidateSha256,replayed:again.replayed,promoted:false}));
      console.log(JSON.stringify({realOwner:true,protocol:modern?"2026-07-28":"2025-06-18",candidate:prepared.candidateSha256,replayed:prepared.replayed,sourceUnchanged:prepared.originalSceneModified===false}));
    }
    console.log(JSON.stringify({geometryCandidates:true,protocol:modern?"2026-07-28":"2025-06-18",resources:3,tools:11,proposal:true,status:true,assemblyChild:true,unpreparedReviewRejected:true}));
  }
  const ordinary = result(await request("tools/call", {name:"system_info",arguments:{}}, modern, session));
  assert.equal(ordinary.structuredContent, undefined);
  console.log(JSON.stringify({protocol: modern?"2026-07-28":"2025-06-18", toolRegistered:true, resourceRead:true, structuredContent:true, unknownUrisRejected:3, ordinaryOutputUnchanged:true}));
}
try {
  child = spawn(process.execPath, [path.join(dist,"http.js")], { cwd: temp, env, stdio: ["ignore","ignore","pipe"], windowsHide:true });
  child.stderr.on("data", c => stderr += c.toString());
  await waitIsolatedHttpReady({child,baseUrl:base,label:"MCP Apps",diagnostics:()=>stderr.slice(-3000)});
  await check(true, null);
  const init = await request("initialize", {protocolVersion:"2025-06-18", capabilities:{}, clientInfo:{name:"mcp-apps-isolated-test",version:"1.0.0"}},false,null);
  result(init);
  assert.ok(init.session);
  await request("notifications/initialized",{},false,init.session,true);
  await check(false,init.session);
  console.log("MCP Apps isolated HTTP PASS");
} catch (e) {
  console.error(e);
  console.error(stderr.slice(-3000));
  process.exitCode=1;
} finally {
  if(child && child.exitCode===null){const done=new Promise(r=>child.once("exit",r));child.kill();await Promise.race([done,sleep(2000)]);}
  await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100}).catch(()=>{});
}
