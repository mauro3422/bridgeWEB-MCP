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
  const mediaUri = "ui://mauroprime/media-viewer/v14.html";
  const mediaSpec = list.tools.find(t => t.name === "media_present");
  assert.equal(mediaSpec?._meta?.ui?.resourceUri, mediaUri);
  assert.equal(mediaSpec.annotations.readOnlyHint, true);
  const viewer = result(await request("resources/read", {uri: mediaUri}, modern, session)).contents[0];
  assert.deepEqual(viewer._meta?.["openai/ui"]?.availableDisplayModes, ["inline","fullscreen"]);
  assert.deepEqual(resources.resources.filter(r=>r.uri.startsWith("ui://mauroprime/media-viewer/")).map(r=>r.uri), [mediaUri]);
  for(let i=1;i<=13;i++){
    const retired=await request("resources/read",{uri:"ui://mauroprime/media-viewer/v"+i+".html"},modern,session);
    assert.ok(retired.message.error,"Retired URI must not resolve: v"+i);
  }
  assert.equal(viewer.text, await fs.readFile(path.join(root,"integrations/media-viewer/viewer.html"),"utf8"));
  const media = result(await request("tools/call", {name:"media_present",arguments:{items:[{path:fixturePath,label:"Fixture"}]}}, modern, session));
  assert.equal(media.isError, undefined);
  const metadata = JSON.parse(media.content.find(c=>c.type==="text").text);
  assert.equal(metadata.schema,"mauroprime-media-viewer-v1");
  assert.equal(metadata.items[0].label,"Fixture");
  const image = media.content.find(c=>c.type==="image");
  assert.equal(image.mimeType,"image/png");
  assert.deepEqual(Buffer.from(image.data,"base64"),png);
  const denied = await request("tools/call",{name:"media_present",arguments:{items:[{path:fixturePath,expectedSha256:"0".repeat(64)}]}},modern,session);
  assert.ok(denied.message.error || denied.message.result?.isError || !denied.message.result?.content?.some(c=>c.type==="image"));
  console.log("MEDIA VIEWER PASS: exact HTML, original image bytes, labels, hash rejection");
  const evidenceFixture = path.join(temp,"evidence-"+(modern?"modern":"legacy")+".png");
  const python=process.env.BRIDGE_PYTHON_EXE||"python";
  const generated=spawnSync(python,["-c","from PIL import Image; import sys; Image.new('RGBA',(64,48),(30,80,120,255)).save(sys.argv[1])",evidenceFixture],{encoding:"utf8"});
  assert.equal(generated.status,0,generated.stderr);
  const presented=result(await request("tools/call",{name:"media_present",arguments:{items:[{path:evidenceFixture,label:"Evidence fixture"}]}},modern,session));
  const gallery=result(await request("tools/call",{name:"media_present",arguments:{items:[{path:fixturePath,label:"First"},{path:evidenceFixture,label:"Second"}]}},modern,session));
  const galleryItems=JSON.parse(gallery.content.find(c=>c.type==="text").text).items;
  assert.deepEqual(galleryItems.map(x=>x.label),["First","Second"]);assert.notEqual(galleryItems[0].receipt,galleryItems[1].receipt);
  assert.deepEqual(gallery.content.filter(c=>c.type==="image").map(c=>Buffer.from(c.data,"base64")),[png,await fs.readFile(evidenceFixture)]);
  console.log("MEDIA GALLERY PASS: ordered multi-item bytes and independent receipts");
  const receipt=JSON.parse(presented.content.find(c=>c.type==="text").text).items[0];
  assert.match(receipt.receipt,/^[a-f0-9]{32}$/);
  const evidenceArgs={receipt:receipt.receipt,sha256:receipt.sha256,width:64,height:48,marks:[{id:1,kind:"rect",points:[[.25,.25],[.75,.75]]},{id:2,kind:"point",points:[[.5,.5]]}]};
  const evidence=result(await request("tools/call",{name:"media_annotation_evidence",arguments:evidenceArgs},modern,session));
  const evidenceMeta=JSON.parse(evidence.content.find(c=>c.type==="text").text);
  assert.equal(evidenceMeta.schema,"mauroprime-media-evidence-v1",JSON.stringify(evidence).slice(0,1600));
  assert.deepEqual(evidenceMeta.crops[0].pixelBounds,{x:16,y:12,width:32,height:24});
  assert.equal(evidence.content.filter(c=>c.type==="image").length,2);
  const badReceipt=await request("tools/call",{name:"media_annotation_evidence",arguments:{...evidenceArgs,receipt:"0".repeat(32)}},modern,session);
  assert.ok(badReceipt.message.error||badReceipt.message.result?.isError||!badReceipt.message.result?.content?.some(c=>c.type==="image"));
  console.log("MEDIA EVIDENCE PASS: receipt, native crop blocks, exact bounds, unknown receipt rejected");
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
