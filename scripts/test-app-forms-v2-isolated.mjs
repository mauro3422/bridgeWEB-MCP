import { waitIsolatedHttpReady } from "./wait-isolated-http-ready.mjs";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const dist = path.resolve(process.argv[2] || "dist");
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "bridge-mcp-apps-"));
const reserve = net.createServer();
await new Promise((resolve, reject) => { reserve.once("error", reject); reserve.listen(0, "127.0.0.1", resolve); });
const port = reserve.address().port;
await new Promise(resolve => reserve.close(resolve));
const data = path.join(temp, "data"), logs = path.join(temp, "logs");
await fs.mkdir(data); await fs.mkdir(logs);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP6sAAAAASUVORK5CYII=", "base64");
const fixturePath = path.join(temp, "media.png");
await fs.writeFile(fixturePath, png);
const env = {
  BRIDGE_MCP_ALLOWED_ROOTS: temp,
  ...process.env, BRIDGE_MCP_ALLOWED_ROOTS: temp, BRIDGE_MCP_HTTP_HOST: "127.0.0.1", BRIDGE_MCP_HTTP_PORT: String(port), BRIDGE_MCP_HTTP_PATH: "/mcp",
  BRIDGE_MEDIA_RECEIPT_DB: path.join(data,"media-receipts.sqlite"),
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
    body: JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : {id: ++id}), method, params }), signal: AbortSignal.timeout(12000) });
  const body = await response.text();
  return { status: response.status, session: response.headers.get("mcp-session-id"), message: notification && !body ? {} : decode(body) };
}
function result(r) {
  assert.equal(r.status, 200, JSON.stringify(r.message).slice(0, 500));
  assert.ok(!r.message.error, JSON.stringify(r.message.error));
  return r.message.result;
}

env.BRIDGE_FORM_REGISTRY_DB=path.join(data,"registry.sqlite");env.BRIDGE_FORM_RECEIPT_DB=path.join(data,"legacy-receipts.sqlite");
const {initializeRegistry,createRegistry}=await import("../integrations/app-runtime/d6/registry/registry.mjs");
const {parseCatalog,canonical}=await import("../integrations/app-runtime/d6/registry/catalog.mjs");
const bytes=await fs.readFile(path.join(root,"integrations/app-runtime/d6/registry/catalog.example.json"));
initializeRegistry(env.BRIDGE_FORM_REGISTRY_DB,bytes);const reg=createRegistry(env.BRIDGE_FORM_REGISTRY_DB),selection={appId:"auro3d-demo",formId:"print-quote"},other={appId:"blender-demo",formId:"bevel"};
const {FORM_V2_URI,FORM_V2_HTML}=await import(pathToFileURL(path.join(dist,"app-forms-v2.js")).href);
const original=reg.open(selection.appId,selection.formId).form,proposal={schema:"mauroprime-form-proposal-v1",proposalId:"12345678-1234-1234-1234-123456789abc",appId:original.appId,formId:original.formId,revision:original.revision,values:{product:"synthetic",mass:120,quantity:2,material:"pla",margin:30,preview:true},intent:"review-proposal",writes:false};
const decodeTool=r=>r.structuredContent??JSON.parse(r.content.find(x=>x.type==="text").text);
function plain(r){const {bridgeNotices,...x}=decodeTool(r);return x}
function denied(r){const response=r.message.result;let p;try{p=response?decodeTool(response):null}catch{}assert.ok(r.message.error||response?.isError||p?.error||p?.ok===false,JSON.stringify(response).slice(0,2000));assert.notEqual(p?.schema,"mauroprime-form-receipt-v2")}
async function check(modern,session){
 const tools=result(await request("tools/list",{},modern,session)).tools,resources=result(await request("resources/list",{},modern,session)).resources;
 const open=tools.find(t=>t.name==="app_forms_v2_open"),read=tools.find(t=>t.name==="app_forms_v2_read"),receive=tools.find(t=>t.name==="app_forms_v2_receive");
 assert.equal(open._meta.ui.resourceUri,FORM_V2_URI);assert.equal(read._meta.ui.visibility.includes("app"),true);assert.equal(receive.annotations.readOnlyHint,false);assert.ok(!receive._meta?.ui?.visibility?.includes("app"));
 assert.equal(resources.filter(r=>r.uri===FORM_V2_URI).length,1);assert.ok(resources.some(r=>r.uri==="ui://mauroprime/app-forms/v1.html"));
 const html=result(await request("resources/read",{uri:FORM_V2_URI},modern,session)).contents[0];assert.equal(html.text,FORM_V2_HTML);assert.deepEqual(html._meta.ui.csp.connectDomains,[]);
 const call=async(name,args={})=>result(await request("tools/call",{name,arguments:args},modern,session));
 assert.deepEqual(plain(await call("app_forms_v2_list")),reg.list());
 assert.deepEqual(plain(await call("app_forms_v2_open",selection)),reg.open(selection.appId,selection.formId));
 assert.deepEqual(plain(await call("app_forms_v2_read",other)),reg.open(other.appId,other.formId));
 denied(await request("tools/call",{name:"app_forms_v2_open",arguments:{...selection,path:"x"}},modern,session));
 denied(await request("tools/call",{name:"app_forms_v2_read",arguments:{appId:"missing",formId:"none"}},modern,session));
 if(modern){const blocked=decodeTool(await call("app_forms_v2_receive",proposal));assert.equal(blocked.executed,false);assert.equal(blocked.status,"mssr-lifecycle-preflight-required");assert.equal(blocked.effect,"persist")}
 const intent={domains:["coding","filesystem"],actions:["save","verify"],artifacts:["mcp"],needs:["integrity-verification"],signals:["nominal"],risk:"write",ambiguity:"low"},workflowKey=modern?"dynamic-forms-modern":"dynamic-forms-legacy";
 await call("project_context_load",{projectRoot:temp,workflowKey,task:"Isolated dynamic receipt validation",intent,includeGuides:false});
 const route=decodeTool(await call("skill_bootstrap",{projectRoot:temp,workflowKey,task:"Isolated dynamic receipt validation",caller:"chatgpt-web",stage:"start",intent,maxEnvelopeChars:30000}));assert.ok(route.traceId,JSON.stringify(route).slice(0,1000));
 const submitted={...proposal,traceId:route.traceId},first=plain(await call("app_forms_v2_receive",submitted));assert.equal(first.schema,"mauroprime-form-receipt-v2",JSON.stringify(first));assert.equal(first.duplicate,!modern);assert.equal(first.executed,false);assert.equal(first.executionAuthorized,false);
 const second=plain(await call("app_forms_v2_receive",submitted));assert.equal(second.duplicate,true);assert.equal(second.fingerprint,first.fingerprint);assert.equal(second.receivedAt,first.receivedAt);
 for(const bad of [{...submitted,revision:"0".repeat(64)},{...submitted,values:{...proposal.values,quantity:4}},{...submitted,values:{...proposal.values,unknown:true}},{...submitted,writes:true}])denied(await request("tools/call",{name:"app_forms_v2_receive",arguments:bad},modern,session));
 if(!modern){const oldOther=reg.open(other.appId,other.formId).form.revision,draft=parseCatalog(bytes);draft.forms.find(f=>f.appId===selection.appId).title="Updated synthetic quote";reg.publish(Buffer.from(canonical(draft)),reg.list().revision);
 const next=plain(await call("app_forms_v2_read",selection));assert.notEqual(next.form.revision,original.revision);assert.equal(next.form.title,"Updated synthetic quote");assert.equal(plain(await call("app_forms_v2_read",other)).form.revision,oldOther);
 denied(await request("tools/call",{name:"app_forms_v2_receive",arguments:submitted},modern,session));
 // A live missing DB must fail closed, never synthesize an accepted form.
 const held=env.BRIDGE_FORM_REGISTRY_DB+".held";await fs.rename(env.BRIDGE_FORM_REGISTRY_DB,held);try{denied(await request("tools/call",{name:"app_forms_v2_open",arguments:selection},modern,session));await assert.rejects(fs.stat(env.BRIDGE_FORM_REGISTRY_DB))}finally{await fs.rename(held,env.BRIDGE_FORM_REGISTRY_DB)}
 }
 assert.deepEqual(result(await request("tools/list",{},modern,session)).tools,tools);
 console.log(JSON.stringify({protocol:modern?"2026-07-28":"2025-06-18",resourceExact:true,registryParity:true,duplicate:true,staleRejected:true,conflictRejected:true,reloadWithoutRestart:!modern,missingFailsClosed:!modern,noExecution:true}));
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
  console.log("D6.5 dynamic forms isolated HTTP PASS");
} catch (e) {
  console.error(e);
  console.error(stderr.slice(-3000));
  process.exitCode=1;
} finally {
  if(child && child.exitCode===null){const done=new Promise(r=>child.once("exit",r));child.kill();await Promise.race([done,sleep(2000)]);}
  await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100}).catch(()=>{});
}
