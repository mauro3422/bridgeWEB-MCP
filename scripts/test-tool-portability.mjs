import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { waitIsolatedHttpReady } from "./wait-isolated-http-ready.mjs";

const repo = process.cwd();
const dist = path.resolve(process.env.BRIDGE_TEST_DIST || "dist");
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "bridge-portability-"));
const workspace = path.join(temp, "workspace");
const codeHome = path.join(temp, "codex");
const saved = { ...process.env };
const env = {
  BRIDGE_MCP_TOOL_PROFILE: "portable",
  BRIDGE_MCP_PROVIDERS: "",
  BRIDGE_MCP_ALLOWED_ROOTS: [workspace, temp, repo].join(path.delimiter),
  BRIDGE_MCP_PATH_POLICY_DISABLED: "0",
  CODEX_HOME: codeHome,
  ROBLOX_STUDIO_MCP_EXE: path.join(temp, "absent-roblox-mcp.exe"),
  BRIDGE_BLENDER_EXE: path.join(temp, "absent-blender.exe"),
  BRIDGE_REMOTE_NODES_FILE: path.join(temp, "absent-remote-nodes.json"),
  BRIDGE_MCP_METRICS_DIR: path.join(temp, "data"),
  BRIDGE_MCP_LOG_DIR: path.join(temp, "logs"),
  BRIDGE_MCP_METRICS_SQLITE: path.join(temp, "data", "metrics.sqlite"),
  BRIDGE_MCP_MSSR_EVENTS_JSONL: path.join(temp, "logs", "mssr-events.jsonl"),
  BRIDGE_MCP_MSSR_STATE: path.join(temp, "data", "mssr-state.json"),
  BRIDGE_MCP_SKILL_HEALTH_PATH: path.join(temp, "skill-health.json"),
  BRIDGE_MCP_PROJECT_HEALTH_PATH: path.join(temp, "project-health.json"),
  BRIDGE_MCP_PROJECT_HEALTH_ROOT: workspace,
  BRIDGE_MCP_RUNTIME_HEALTH_PATH: path.join(temp, "runtime-health.json"),
  BRIDGE_MCP_PROJECT_SITUATION_PATH: path.join(temp, "project-situation.json"),
  BRIDGE_MCP_PROJECT_SITUATION_ROOT: workspace,
  BRIDGE_MCP_NOTICE_PERSISTENCE_ENABLED: "0",
};
Object.assign(process.env, env);
const moduleAt = name => import(pathToFileURL(path.join(dist, name)).href);
let client, child;
let checks = 0;
const ok = msg => { checks++; console.log("PASS", msg); };
const names = catalog => catalog.map(t => t.name).sort();
const response = async r => {
  const raw = await r.text();
  assert.equal(r.status, 200, raw.slice(0, 400));
  const line = raw.split(/\r?\n/).find(x => x.startsWith("data: "));
  const result = JSON.parse(line ? line.slice(6) : raw);
  assert.ok(!result.error, JSON.stringify(result.error));
  return result.result;
};

try {
  await fs.mkdir(workspace, { recursive: true });
  await fs.mkdir(codeHome, { recursive: true });
  execFileSync("git", ["init", "-q", workspace], { stdio: "ignore" });
  const { createDefaultToolRegistry, getDefaultToolCatalog } = await moduleAt("tool-registry.js");
  const { toolPortabilityInventory, toolPortability, getBridgeToolProfile, isToolEnabled, enabledProviderGroups, providerRequirements, configuredProviderPath } = await moduleAt("tool-portability.js");
  const { getPathPolicy } = await moduleAt("tools/shared/path.js");
  const inventory = toolPortabilityInventory();
  process.env.BRIDGE_MCP_TOOL_PROFILE = "full";
  const full = createDefaultToolRegistry({ localResources: null });
  assert.deepEqual(names(full.tools), [...inventory.keys()].sort());
  assert.deepEqual(names(getDefaultToolCatalog()), names(full.tools));
  assert.ok(full.has("bambu_mcp_status") && full.has("geometry_topology_prepare"));
  ok("all full-catalog tools classified exactly once");
  process.env.BRIDGE_MCP_TOOL_PROFILE = "portable";
  const portable = createDefaultToolRegistry({ localResources: null });
  const expected = [...inventory].filter(([, v]) => v.portable).map(([n]) => n).sort();
  const excluded = [...inventory].filter(([, v]) => !v.portable).map(([n]) => n);
  assert.deepEqual(names(portable.tools), expected);
  assert.deepEqual(names(getDefaultToolCatalog()), expected);
  assert.ok(excluded.every(n => !portable.has(n)));
  assert.equal(isToolEnabled("future_unreviewed_tool"), false);
  assert.throws(() => getBridgeToolProfile({ BRIDGE_MCP_TOOL_PROFILE: "typo" }), /must be full or portable/);
  for (const t of portable.tools) {
    const fullTool = full.tools.find(x => x.name === t.name);
    assert.deepEqual(t.inputSchema, fullTool.inputSchema);
    assert.deepEqual(t.annotations, fullTool.annotations);
    assert.deepEqual(t.metadata.portability, toolPortability(t.name));
  }
  ok("portable profile matches explicit allowlist; contracts preserved; unknown tools fail closed");
  const optInKeys = { BRIDGE_BLENDER_MCP_ROOT: path.join(temp,"blender-owner"), BRIDGE_BAMBU_MCP_SERVER_PATH: path.join(temp,"bambu","server.py"), BRIDGE_CONTENTNOTES_EXE: path.join(temp,"notes.exe"), BRIDGE_CONTENTNOTES_WORKSPACE: path.join(temp,"notes.json"), TABLET_WHITEBOARD_URL: "http://127.0.0.1:8787" };
  Object.assign(process.env,optInKeys);
  for(const group of Object.keys(providerRequirements)){
    process.env.BRIDGE_MCP_PROVIDERS=group;
    const wanted=[...inventory].filter(([,v])=>v.portable||v.group===group).map(([n])=>n).sort();
    assert.deepEqual(names(createDefaultToolRegistry({localResources:null}).tools),wanted);
    assert.deepEqual(names(getDefaultToolCatalog()),wanted);
    assert.deepEqual(enabledProviderGroups(),[group]);
  }
  process.env.BRIDGE_MCP_PROVIDERS="godot,blender,blender";
  assert.deepEqual(enabledProviderGroups(),["blender","godot"]);
  assert.deepEqual(names(getDefaultToolCatalog()),[...inventory].filter(([,v])=>v.portable||["blender","godot"].includes(v.group)).map(([n])=>n).sort());
  assert.equal(configuredProviderPath("BRIDGE_BLENDER_MCP_ROOT","D:/Dev/blender-mcp"),optInKeys.BRIDGE_BLENDER_MCP_ROOT);
  for(const name of ["quietdesk","jev","media-service","bridge-release","typo"]){
    process.env.BRIDGE_MCP_PROVIDERS=name;
    assert.throws(()=>createDefaultToolRegistry({localResources:null}),/Unknown or not yet portable/);
  }
  assert.throws(()=>enabledProviderGroups({BRIDGE_MCP_TOOL_PROFILE:"portable",BRIDGE_MCP_PROVIDERS:"bambu"}),/requires BRIDGE_BAMBU/);
  assert.throws(()=>enabledProviderGroups({BRIDGE_MCP_TOOL_PROFILE:"portable",BRIDGE_MCP_PROVIDERS:"bambu",BRIDGE_BAMBU_MCP_SERVER_PATH:"relative.py"}),/absolute path/);
  for(const url of ["https://127.0.0.1","http://10.evil.com","http://example.com","http://user:pass@127.0.0.1","http://127.0.0.1/api"]){
    assert.throws(()=>enabledProviderGroups({BRIDGE_MCP_TOOL_PROFILE:"portable",BRIDGE_MCP_PROVIDERS:"tablet-whiteboard",TABLET_WHITEBOARD_URL:url}),/private HTTP origin/);
  }
  process.env.BRIDGE_MCP_PROVIDERS="";
  assert.deepEqual(names(getDefaultToolCatalog()),expected);
  ok("seven opt-in provider groups, combined selections, cache isolation, and invalid configuration rejection");
  for (const target of excluded) {
    await assert.rejects(portable.call(target, {}), /Unknown modular tool/);
    await assert.rejects(portable.call("bridge_tool_query", { toolName: target, arguments: {} }), /Unknown modular tool/);
    await assert.rejects(portable.call("bridge_tool_action", { toolName: target, confirmToolName: target, arguments: {} }), /Unknown modular tool/);
  }
  ok("all excluded tools blocked directly and through both generic dispatch wrappers");
  const gitRemote = portable.tools.find(t => t.name === "git_set_remote");
  assert.ok(gitRemote.inputSchema.required.includes("repoUrl"));
  assert.ok(!("default" in gitRemote.inputSchema.properties.repoUrl));
  await assert.rejects(portable.call("git_set_remote", { cwd: workspace }));
  assert.equal(execFileSync("git", ["-C", workspace, "remote"], { encoding: "utf8" }).trim(), "");
  ok("missing Git remote URL cannot select a personal destination");
  const defaults = getPathPolicy({ BRIDGE_MCP_TOOL_PROFILE: "portable" });
  assert.deepEqual(defaults.allowedRoots, [repo]);
  assert.deepEqual(defaults.readOnlyRoots, []);
  assert.ok(defaults.enabled);
  ok("portable path defaults scoped to cwd, no personal drive or capture directories");
  const file = path.join(workspace, "hello.txt");
  await portable.call("write_text_file", { path: file, content: "portable bridge\n" });
  assert.equal((await portable.call("read_text_file", { path: file })).text, "portable bridge\n");
  assert.ok((await portable.call("list_dir", { path: workspace })).entries.some(x => x.path === "hello.txt"));
  await portable.call("git_status", { cwd: workspace });
  ok("local file write/read/list and Git status work on isolated project");
  const skills = await portable.call("skill_catalog", { maxResults: 600 });
  assert.equal(skills.sourceHealth.roblox, undefined);
  assert.ok(skills.skills.some(x => x.source === "mssr-first-party"));
  await assert.rejects(portable.call("skill_load", { name: "unavailable-provider-skill", source: "roblox" }), /provider-disabled/);
  await assert.rejects(portable.call("skill_load", { name: "unavailable-provider-skill", source: "auto" }), /provider-disabled/);
  const { buildMssrSystemAwareness } = await moduleAt("mssr-system-awareness.js");
  assert.deepEqual(await buildMssrSystemAwareness({ intent: { domains: ["roblox"] }, workflows: ["roblox-test"], robloxHealth: { status: "healthy", liveToolCount: 1, effectiveToolCount: 1, skillCount: 1, usingCachedTools: false } }), { notices: [] });
  ok("bundled MSSR works without external Roblox discovery, loading or awareness probes");
  const ctx = await portable.call("project_context_load", { projectRoot: workspace, task: "inspect new project", includeGuides: true });
  assert.deepEqual(ctx.workflowGuides ?? ctx.guides ?? [], []);
  ok("project context does not load installation-specific global guides");

  const childEnv = Object.fromEntries(Object.entries({ ...process.env, ...env }).filter(([,v]) => typeof v === "string"));
  client = new Client({ name: "portable-profile-test", version: "1.0.0" }, { capabilities: {} });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(dist, "index.js")], cwd: repo, env: childEnv, stderr: "pipe" }));
  assert.deepEqual(names((await client.listTools()).tools), expected);
  assert.match(client.getInstructions() || "", /portable profile/);
  assert.doesNotMatch(client.getInstructions() || "", /MauroPrime/i);
  const sys = await client.callTool({ name: "system_info", arguments: {} });
  assert.notEqual(sys.isError, true);
  await client.close(); client = undefined;
  ok("real stdio handshake, neutral instructions, filtered catalog and core call");

  const sock = createServer();
  await new Promise((resolve,reject) => { sock.once("error", reject); sock.listen(0,"127.0.0.1",resolve); });
  const port = sock.address().port;
  await new Promise(resolve => sock.close(resolve));
  const base = "http://127.0.0.1:" + port;
  let output = "";
  child = spawn(process.execPath, [path.join(dist,"http.js")], { cwd: repo, env: { ...childEnv, BRIDGE_MCP_HTTP_PORT: String(port), BRIDGE_MCP_HTTP_HOST: "127.0.0.1", BRIDGE_MCP_HTTP_ALLOW_REMOTE: "0" }, stdio: ["ignore","pipe","pipe"], windowsHide: true });
  child.stdout.on("data", x => { output = (output+x).slice(-4000); });
  child.stderr.on("data", x => { output = (output+x).slice(-4000); });
  await waitIsolatedHttpReady({child,baseUrl:base,label:"portable-profile",diagnostics:()=>output});
  const modern = await response(await fetch(base+"/mcp", { method:"POST",headers:{"content-type":"application/json","mcp-protocol-version":"2026-07-28","mcp-method":"tools/list"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{name:"portable-profile-test",version:"1.0.0"},"io.modelcontextprotocol/clientCapabilities":{}}}}) }));
  assert.deepEqual(names(modern.tools), expected);
  const headers = {"content-type":"application/json",accept:"application/json, text/event-stream"};
  const init = await fetch(base+"/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:2,method:"initialize",params:{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"portable-profile-test",version:"1.0.0"}}})});
  const session = init.headers.get("mcp-session-id"); assert.ok(session);
  const initBody = await response(init); assert.match(initBody.instructions,/portable profile/);
  const sessionHeaders = {...headers,"mcp-session-id":session};
  const notify = await fetch(base+"/mcp",{method:"POST",headers:sessionHeaders,body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized",params:{}})});
  assert.equal(notify.status,202);
  const legacy = await response(await fetch(base+"/mcp",{method:"POST",headers:sessionHeaders,body:JSON.stringify({jsonrpc:"2.0",id:3,method:"tools/list",params:{}})}));
  assert.deepEqual(names(legacy.tools),expected);
  await fetch(base+"/mcp",{method:"DELETE",headers:sessionHeaders});
  ok("isolated HTTP modern and legacy list exactly the portable catalog");
  console.log(JSON.stringify({checks, full:full.tools.length, portable:expected.length, excluded:excluded.length, excludedWrapperAssertions:excluded.length*3, dist}));
} finally {
  if(client) await client.close().catch(()=>{});
  if(child && child.exitCode===null && child.signalCode===null){
    const exit = new Promise(resolve=>child.once("exit",resolve)); child.kill();
    await Promise.race([exit,new Promise(resolve=>setTimeout(resolve,3000))]);
  }
  for(const key of Object.keys(process.env)) if(!(key in saved)) delete process.env[key];
  Object.assign(process.env,saved);
  await fs.rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}
