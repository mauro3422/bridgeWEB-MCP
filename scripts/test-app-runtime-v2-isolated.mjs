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
  // The isolated runtime must compare its own code version, not the inherited live Bridge root.
  BRIDGE_MCP_CODE_ROOT: root, BRIDGE_MCP_PROJECT_ROOT: temp,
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

const manifestPath=path.join(data,"apps.json");env.BRIDGE_APP_RUNTIME_MANIFEST=manifestPath;
const uri="ui://mauroprime/app-runtime/v1.html";
const make=(value)=>({schema:"mauroprime-app-manifest-v1",apps:[{id:"runtime-demo",title:"Runtime Demo",description:"Synthetic fixture",components:[{kind:"metric",title:"Revision",value},{kind:"progress",title:"Progress",value:33}]},{id:"second",title:"Second",description:"Synthetic fixture",components:[{kind:"text",title:"Text",text:"<img src=x onerror=alert(1)>"}]}]});
async function replaceManifest(value){const p=manifestPath+".tmp";await fs.writeFile(p,typeof value==="string"?value:JSON.stringify(value));await fs.rename(p,manifestPath)}
const v2Path=path.join(data,"v2.json");env.BRIDGE_APP_RUNTIME_V2_MANIFEST=v2Path;
const v2Uri="ui://mauroprime/app-runtime/v2.html";
const sample=JSON.parse(await fs.readFile(path.join(root,"integrations/app-runtime/d4/manifest.example.json"),"utf8"));
const {parseAppManifest}=await import(pathToFileURL(path.join(dist,"app-runtime-v2.js")).href);
async function writeV2(value){const p=v2Path+".tmp";await fs.writeFile(p,typeof value==="string"?value:JSON.stringify(value));await fs.rename(p,v2Path)}
async function check(modern,session){
 const specs=result(await request("tools/list",{},modern,session)).tools;
 assert.equal(specs.find(t=>t.name==="app_runtime_open")._meta.ui.resourceUri,uri);
 assert.equal(specs.find(t=>t.name==="app_runtime_v2_open")._meta.ui.resourceUri,v2Uri);
 assert.ok(specs.find(t=>t.name==="app_runtime_v2_read")._meta.ui.visibility.includes("app"));
 const v1Shell=result(await request("resources/read",{uri},modern,session)).contents[0];
 const v2Shell=result(await request("resources/read",{uri:v2Uri},modern,session)).contents[0];
 assert.equal(v1Shell.text,await fs.readFile(path.join(root,"integrations/app-runtime/shell.html"),"utf8"));
 assert.equal(v2Shell.text,await fs.readFile(path.join(root,"integrations/app-runtime/d4/shell-v2.html"),"utf8"));
 const boot=await(await fetch(base+"/status")).json();
 const call=async(name,args={})=>result(await request("tools/call",{name,arguments:args},modern,session));
 await replaceManifest(make("legacy"));const old=(await call("app_runtime_open",{appId:"runtime-demo"})).structuredContent;
 assert.equal(old.schema,"mauroprime-app-runtime-v1");
 await writeV2(sample);const a=(await call("app_runtime_v2_open",{appId:"component-lab"})).structuredContent;
 assert.equal(a.schema,"mauroprime-app-runtime-v2");assert.equal(a.revision,parseAppManifest(Buffer.from(JSON.stringify(sample))).revision);
 const update=structuredClone(sample);update.apps[0].components[0].value="256";await writeV2(update);
 const b=(await call("app_runtime_v2_read",{appId:"component-lab"})).structuredContent;
 assert.equal(b.app.components[0].value,"256");assert.notEqual(a.revision,b.revision);
 await writeV2(make("wrong version"));const invalid=(await call("app_runtime_v2_read")).structuredContent;
 assert.equal(invalid.status,"invalid");assert.equal(invalid.revision,b.revision);
 await writeV2(update);await fs.rm(v2Path);
 const missing=(await call("app_runtime_v2_read")).structuredContent;assert.equal(missing.status,"missing");assert.equal(missing.revision,b.revision);
 const denied=await request("tools/call",{name:"app_runtime_v2_read",arguments:{appId:"unknown"}},modern,session);assert.ok(denied.message.error||denied.message.result?.isError||!denied.message.result?.structuredContent);
 assert.deepEqual((await call("app_runtime_read",{appId:"runtime-demo"})).structuredContent,old);
 const after=await(await fetch(base+"/status")).json();assert.equal(after.runtimeBootId,boot.runtimeBootId);assert.equal(after.pid,boot.pid);
 assert.deepEqual(result(await request("tools/list",{},modern,session)).tools,specs);
 assert.deepEqual(result(await request("resources/read",{uri:v2Uri},modern,session)).contents[0],v2Shell);
 console.log(JSON.stringify({protocol:modern?"2026-07-28":"2025-06-18",sameBoot:boot.runtimeBootId,legacyUnchanged:true,v2Reload:true,invalidRetention:true,stableShell:true,stableCatalog:true}));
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
  console.log("App Runtime v2 isolated HTTP PASS");
} catch (e) {
  console.error(e);
  console.error(stderr.slice(-3000));
  process.exitCode=1;
} finally {
  if(child && child.exitCode===null){const done=new Promise(r=>child.once("exit",r));child.kill();await Promise.race([done,sleep(2000)]);}
  await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100}).catch(()=>{});
}
