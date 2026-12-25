import { waitIsolatedHttpReady } from "./wait-isolated-http-ready.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const packageJson = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "bridge-http-verify-"));
const dataDir = path.join(temp, "data");
const logDir = path.join(temp, "logs");
const tokenPath = path.join(dataDir, "mssr-ingest.token");
let bridge = null;
let bridgeStderr = "";
let smokeOutput = "";
let phase = "setup";
let phaseStartedAt = performance.now();
function beginPhase(name) {
  console.error(`[bridge-http-isolated] ${phase} completed in ${Math.round(performance.now() - phaseStartedAt)}ms`);
  phase = name;
  phaseStartedAt = performance.now();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reserveLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

async function waitUntilReady(baseUrl) {
  return waitIsolatedHttpReady({child:bridge,baseUrl,label:"isolated HTTP",diagnostics:()=>bridgeStderr.slice(-4000)});
}

function runSmoke(baseUrl) {
  const scriptPath = path.join(root, "scripts", "test-bridge-http.ps1");
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", [
      "-NoProfile", "-File", scriptPath, "-BaseUrl", baseUrl,
      "-RuntimeDataRoot", temp, "-ExpectedServerVersion", packageJson.version,
    ], {
      cwd: temp,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => { smokeOutput += String(chunk); });
    child.stderr.on("data", (chunk) => { smokeOutput += String(chunk); });
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
}

try {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(logDir, { recursive: true });
  const port = await reserveLoopbackPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const metricsPath = path.join(dataDir, "metrics.sqlite");
  const eventsPath = path.join(logDir, "mssr-events.jsonl");
  const env = {
    ...process.env,
    BRIDGE_MCP_HTTP_HOST: "127.0.0.1",
    BRIDGE_MCP_HTTP_PORT: String(port),
    BRIDGE_MCP_HTTP_PATH: "/mcp",
    BRIDGE_MCP_METRICS_DIR: dataDir,
    BRIDGE_MCP_LOG_DIR: logDir,
    BRIDGE_MCP_METRICS_SQLITE: metricsPath,
    BRIDGE_MCP_MSSR_EVENTS_JSONL: eventsPath,
    BRIDGE_MCP_MSSR_INGEST_TOKEN_FILE: tokenPath,
    BRIDGE_MCP_SKILL_HEALTH_PATH: path.join(dataDir, "skill-health.json"),
    BRIDGE_MCP_PROJECT_HEALTH_PATH: path.join(dataDir, "project-health.json"),
    BRIDGE_MCP_PROJECT_HEALTH_ROOT: root,
    BRIDGE_MCP_RUNTIME_HEALTH_PATH: path.join(dataDir, "runtime-health.json"),
    BRIDGE_MCP_PROJECT_SITUATION_PATH: path.join(dataDir, "project-situation.json"),
    BRIDGE_MCP_PROJECT_SITUATION_ROOT: root,
  };

  const discovery=process.argv.includes("--discovery");
  const events=process.argv.includes("--events");
  env.BRIDGE_MCP_EVENTS_ENABLED=events?"1":"0";
  if(events){
    env.BRIDGE_MCP_EVENTS_KEY_FILE=path.join(temp,"events.key");
    await fs.writeFile(env.BRIDGE_MCP_EVENTS_KEY_FILE,(await import("node:crypto")).randomBytes(32));
    env.BRIDGE_MCP_EVENTS_ORIGINS="https://receiver.example.org";
  }
  if(discovery){
    delete env.BRIDGE_MCP_EVENTS_ENABLED;
    await fs.mkdir(path.join(temp,".runtime"));
    await fs.writeFile(path.join(temp,".runtime","events-discovery.enabled"),"");
  }
  env.TEST_CAPTURE=path.join(temp,"captured.jsonl");
  bridge = spawn(process.execPath, [...(events?["--import","./scripts/isolated-event-receiver.mjs"]:[]),path.join(root, "dist", "http.js")], {
    cwd: discovery?temp:root,
    env,
    stdio: ["ignore", "ignore", "pipe"],
    windowsHide: true,
  });
  bridge.stderr.on("data", (chunk) => { bridgeStderr += String(chunk); });

  beginPhase("transport readiness");
  await waitUntilReady(baseUrl);
  beginPhase("status");
  const statusResponse = await fetch(`${baseUrl}/status`, { signal: AbortSignal.timeout(2_000) });
  assert.equal(statusResponse.ok, true, "isolated candidate /status must respond");
  const status = await statusResponse.json();
  assert.equal(status.server?.version, packageJson.version, "isolated HTTP process must report this worktree's package version");
  let session;
  async function rpc(method,modern,params={}){
    const version="2026-07-28";
    const headers={"content-type":"application/json",accept:"application/json, text/event-stream"};
    if(modern){
      headers["mcp-method"]=method;
      headers["mcp-protocol-version"]=version;
      params._meta={"io.modelcontextprotocol/protocolVersion":version,"io.modelcontextprotocol/clientInfo":{name:"test",version:"1"},"io.modelcontextprotocol/clientCapabilities":{}};
    } else if(session) headers["mcp-session-id"]=session;
    const response=await fetch(baseUrl+"/mcp",{method:"POST",headers,signal:AbortSignal.timeout(8000),body:JSON.stringify({jsonrpc:"2.0",method,id:1,params})});
    if(!modern && method==="initialize") session=response.headers.get("mcp-session-id");
    const raw=await response.text();
    const line=raw.split(/\r?\n/).find(x=>x.startsWith("data: "));
    return JSON.parse(line?line.slice(6):raw);
  }
  for(const modern of [false,true]){
    const init=modern?await rpc("server/discover",true):await rpc("initialize",false,{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"test",version:"1"}});
    assert.ok(init.result?.capabilities?.tools,JSON.stringify(init.error));
    assert.equal(!!init.result.capabilities.events,events||discovery,"events capability modern="+modern);
    const list=await rpc("events/list",modern);
    if(events||discovery){
      assert.equal(list.result?.events[0]?.name,"bridge.job.completed",JSON.stringify(list.error));
      for(const method of ["events/subscribe","events/unsubscribe"]){
        const bad=await rpc(method,modern,{});
        assert.ok(bad.error && bad.error.code!==-32601,JSON.stringify(bad));
      }
    } else assert.ok(list.error);
    console.log("PASS discovery and event routing",{modern,events});
  }
  if(events){
    process.env.BRIDGE_MCP_METRICS_DIR=dataDir;
    const {processToolModule}=await import("../dist/tools/process-tools.js");
    const result=await processToolModule.handlers.work_begin({
      command:'node -e "setTimeout(()=>process.exit(7),1000)"',cwd:root,traceId:"http-event-test",watchCompletion:true,
    });
    const args={name:"bridge.job.completed",arguments:{job_id:result.id,follow_grant:result.completionWatch.followGrant},
      delivery:{mode:"webhook",url:"https://receiver.example.org/hook"}};
    const sub=await rpc("events/subscribe",true,{...args,delivery:{...args.delivery,secret:"whsec_"+Buffer.alloc(32,7).toString("base64")}});
    assert.ok(sub.result?.id,JSON.stringify(sub.error));
    for(let i=0;i<75;i++){
      if(await fs.stat(env.TEST_CAPTURE).catch(()=>null)) break;
      await sleep(200);
    }
    const event=JSON.parse(await fs.readFile(env.TEST_CAPTURE,"utf8"));
    assert.deepEqual(event.data,{job_id:result.id,exit_code:7});
    assert.equal(event.name,args.name);
    assert.ok((await rpc("events/unsubscribe",false,args)).result);
    console.log("PASS HTTP signed challenge, real job, background delivery and unsubscribe");
  }
  if(discovery){
    const info=(await (await fetch(baseUrl+"/status")).json()).limits.events;
    assert.equal(info.lists,2);
    assert.equal(info.attempts,2);
    assert.equal(info.enabled,false);
  }
  beginPhase("metrics initialization");
  const metricsStatusResponse = await fetch(`${baseUrl}/api/metrics/status`, { signal: AbortSignal.timeout(2_000) });
  assert.equal(metricsStatusResponse.ok, true, "isolated HTTP process must initialize its temporary metrics schema");

  beginPhase("host resources persisted projection");
  let runtimeReport;
  const resourceDeadline = Date.now() + 20_000;
  while (Date.now() < resourceDeadline) {
    const response = await fetch(`${baseUrl}/api/mssr/runtime-health`, { signal: AbortSignal.timeout(2000) });
    assert.equal(response.ok, true);
    runtimeReport = await response.json();
    if (runtimeReport.latest?.resources) break;
    await sleep(250);
  }
  const resources = runtimeReport?.latest?.resources;
  assert.equal(resources?.schemaVersion, 1, "runtime-health must include a resource observation");
  assert.equal(resources.advisoryOnly, true);
  assert.ok(resources.physicalTotalBytes > 0);
  assert.ok(resources.physicalFreeBytes >= 0 && resources.physicalFreeBytes <= resources.physicalTotalBytes);
  if (process.platform === "win32") {
    assert.equal(resources.status, "ready", "Windows resource collector must return observed groups: " + JSON.stringify({failureReason:resources.failureReason,collectionMs:resources.collectionMs}));
    assert.ok(resources.groups.some(group => group.group === "bridge"), "isolated server must measure its own process");
  }
  const savedRuntime = JSON.parse(await fs.readFile(env.BRIDGE_MCP_RUNTIME_HEALTH_PATH, "utf8"));
  assert.deepEqual(savedRuntime.snapshots.at(-1).resources, resources);
  console.log(JSON.stringify({resourceProjection:resources.status,groups:resources.groups.length,collectionMs:resources.collectionMs,resourceBytes:Buffer.byteLength(JSON.stringify(resources)),storeVerified:true}));
  beginPhase("PowerShell smoke");
  const result = await runSmoke(baseUrl);
  if (result.code !== 0) {
    throw new Error(`candidate HTTP smoke failed (exit=${result.code}, signal=${result.signal ?? "none"}):\n${smokeOutput.slice(-8_000)}\nBridge stderr:\n${bridgeStderr.slice(-4_000)}`);
  }
  beginPhase("completed");
  process.stdout.write(smokeOutput);
  console.log(`[bridge-http-isolated] PASS version=${status.server.version} boot=${status.runtimeBootId} data=temporary`);
} catch (error) {
  console.error(`[bridge-http-isolated] ${phase} failed after ${Math.round(performance.now() - phaseStartedAt)}ms: ${error instanceof Error ? error.message : String(error)}`);
  if (bridgeStderr) console.error(bridgeStderr.slice(-4000));
  process.exitCode = 1;
} finally {
  if (bridge && bridge.exitCode === null) {
    const exited = new Promise((resolve) => bridge.once("exit", resolve));
    bridge.kill("SIGTERM");
    await Promise.race([exited, sleep(5_000)]);
    if (bridge.exitCode === null) {
      bridge.kill("SIGKILL");
      await Promise.race([exited, sleep(2_000)]);
    }
  }

  const tempRoot = path.resolve(os.tmpdir());
  const resolvedTemp = path.resolve(temp);
  assert.ok(resolvedTemp.startsWith(`${tempRoot}${path.sep}`), "cleanup target must stay inside the OS temp directory");
  await fs.rm(resolvedTemp, { recursive: true, force: true });
}
