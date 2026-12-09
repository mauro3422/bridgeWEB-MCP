import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createQuietDeskToolModule } from "../dist/tools/quietdesk-tools.js";
import { createDefaultToolRegistry } from "../dist/tool-registry.js";
import { getPathPolicy } from "../dist/tools/shared/path.js";

const calls = [];
const fakeFetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
  calls.push({ pathname: url.pathname, search: url.search, method: init.method ?? "GET", body });

  const payloads = new Map([
    ["/health", { service: "quietdesk", version: "fixture", status: "ok", platform: "windows", userPresence: { active: false, idleMs: 1000 }, foregroundWindow: null }],
    ["/v1/desktop/snapshot", { snapshotId: "snap:1", windows: [] }],
    ["/v1/desktop/coverage", { observationRef: "snap:1", level: "usable" }],
    ["/v1/desktop/candidates", { observationRef: "snap:1", operations: [], targets: [] }],
    ["/v1/desktop/semantic-context", { snapshot: { snapshotId: "snap:1" }, candidates: { observationRef: "snap:1" } }],
    ["/v1/desktop/capture", { captureId: "capture:1", windowRef: "win:1", artifactRef: "C:\\Users\\fixture\\AppData\\Local\\QuietDesk\\captures\\capture.png", capturedAtUnixMs: 1, expiresAtUnixMs: 2, widthPx: 640, heightPx: 480, contentSha256: "a".repeat(64), freshnessToken: "fresh:1" }],
    ["/v1/desktop/capture/release", { released: true }],
    ["/v1/telemetry/runtime", { disturbance: {}, semanticCoverage: {}, recentEvidence: [] }],
    ["/v1/desktop/execute", { status: "succeeded", reasonCodes: [], evidenceRefs: [] }],
  ]);
  const payload = payloads.get(url.pathname);
  if (!payload) return new Response("not found", { status: 404 });
  return Response.json(payload);
};

const module = createQuietDeskToolModule({ fetch: fakeFetch, timeoutMs: 1000 });
assert.equal(module.name, "quietdesk");
assert.equal(module.tools.length, 12);

await module.handlers.quietdesk_status({});
await module.handlers.quietdesk_desktop_snapshot({ windowRef: "win:1" });
await module.handlers.quietdesk_desktop_coverage({ windowRef: "win:1", sessionId: "session:1" });
await module.handlers.quietdesk_desktop_candidates({ windowRef: "win:1" });
await module.handlers.quietdesk_desktop_semantic_context({ windowRef: "win:1" });
const capture = await module.handlers.quietdesk_desktop_capture({ windowRef: "win:1", ttlMs: 30_000 });
await module.handlers.quietdesk_runtime_telemetry({ sessionId: "session:1" });
await module.handlers.quietdesk_execute_semantic({
  windowRef: "win:1",
  selection: { operationId: "uia.invoke", targetId: "target:1", targetFreshnessToken: "target:fresh" },
  policy: { disturbance: "silent", autonomy: "bounded", pauseOnUserActivity: true },
  sessionId: "session:1",
  decision: { provider: "large_model", decisionId: "decision:1", confidence: 0.98, margin: 0.8 },
});

assert.equal(capture.captureId, "capture:1");
assert.deepEqual(calls.map((call) => [call.method, call.pathname]), [
  ["GET", "/health"],
  ["GET", "/v1/desktop/snapshot"],
  ["GET", "/v1/desktop/coverage"],
  ["GET", "/v1/desktop/candidates"],
  ["GET", "/v1/desktop/semantic-context"],
  ["POST", "/v1/desktop/capture"],
  ["GET", "/v1/telemetry/runtime"],
  ["POST", "/v1/desktop/execute"],
]);
assert.equal(calls[1].search, "?windowRef=win%3A1");
assert.equal(calls[2].search, "?windowRef=win%3A1&sessionId=session%3A1");
assert.deepEqual(calls[5].body, { windowRef: "win:1", ttlMs: 30_000 });
assert.equal(calls[7].body.payload.kind, "none");
assert.equal(calls[7].body.selection.targetFreshnessToken, "target:fresh");
assert.equal(calls[7].body.policy.disturbance, "silent");
const released = await module.handlers.quietdesk_release_capture({captureId: capture.captureId, freshnessToken: capture.freshnessToken});
assert.equal(released.released, true);
assert.deepEqual(calls[8], {pathname:"/v1/desktop/capture/release",search:"",method:"POST",body:{captureId:"capture:1",freshnessToken:"fresh:1"}});
await assert.rejects(() => module.handlers.quietdesk_release_capture({captureId:"capture:1",freshnessToken:"fresh:1",path:"D:\\secret"}), /unrecognized key/i);

assert.throws(
  () => createQuietDeskToolModule({ baseUrl: "https://example.com" }),
  /loopback HTTP origins/,
);
await assert.rejects(
  () => module.handlers.quietdesk_desktop_capture({ windowRef: "win:1", ttlMs: 30_001 }),
  /less than or equal to 30000/,
);
await assert.rejects(
  () => module.handlers.quietdesk_execute_semantic({
    windowRef: "win:1",
    selection: { operationId: "uia.invoke", targetId: "target:1", targetFreshnessToken: "target:fresh", x: 12 },
    policy: { disturbance: "silent", autonomy: "bounded" },
  }),
  /unrecognized key/i,
);

const registry = createDefaultToolRegistry();
const quietDeskTools = registry.tools.filter((tool) => tool.name.startsWith("quietdesk_"));
assert.equal(quietDeskTools.length, 12);
for (const tool of quietDeskTools) assert.equal(tool.metadata?.role, "provider-proxy");
const statusTool = quietDeskTools.find((tool) => tool.name === "quietdesk_status");
assert.equal(statusTool?.annotations?.readOnlyHint, true);
const captureTool = quietDeskTools.find((tool) => tool.name === "quietdesk_desktop_capture");
assert.equal(captureTool?.annotations?.readOnlyHint, false);
assert.equal(captureTool?.annotations?.destructiveHint, false);
assert.deepEqual(captureTool?.metadata?.mssrLifecycle, { effect: "inspect", scale: "trivial" });
const releaseTool = quietDeskTools.find((tool) => tool.name === "quietdesk_release_capture");
assert.equal(releaseTool?.annotations?.readOnlyHint, false);
const executeTool = quietDeskTools.find((tool) => tool.name === "quietdesk_execute_semantic");
assert.equal(executeTool?.annotations?.destructiveHint, true);
assert.deepEqual(executeTool?.metadata?.mssrLifecycle, { effect: "external-side-effect", scale: "unknown" });

const capturesRoot = path.join(os.homedir(), "AppData", "Local", "QuietDesk", "captures");
if (fs.existsSync(capturesRoot)) {
  assert.ok(getPathPolicy().readOnlyRoots.some((root) => path.resolve(root) === path.resolve(capturesRoot)));
}

console.log("QuietDesk Bridge provider-proxy tools: PASS");

const qaCalls=[];
const fakeReceipt={consumer:"ContentNotes",ok:true,windowFound:true,commands:Array.from({length:8},()=>({verified:true})),staleRejected:true,duplicateRejected:true,boardUnchanged:true,temporaryArtifactsRemoved:true,processStopped:true,reportPath:"D:\\Dev\\QuietDesk\\docs\\benchmarks\\cooperative-consumers\\ContentNotes-live-20261205-130806.json"};
const qaModule=createQuietDeskToolModule({fetch:fakeFetch,cooperativeRunner:async (...args)=>{qaCalls.push(args);return {code:0,stdout:JSON.stringify(fakeReceipt),timedOut:false}}});
assert.equal((await qaModule.handlers.quietdesk_cooperative_qa({consumer:"ContentNotes"})).commands.length,8);
assert.equal(qaCalls[0][0],"powershell.exe");
assert.equal(qaCalls[0][3],75000);
assert.ok(qaCalls[0][1].includes("D:\\Dev\\ContentNotes\\target\\debug\\content-notes-quietdesk-qa.exe"));
await assert.rejects(()=>qaModule.handlers.quietdesk_cooperative_qa({consumer:"ContentNotes",executable:"evil.exe"}));
await assert.rejects(()=>qaModule.handlers.quietdesk_cooperative_qa({consumer:"Blender"}));
assert.equal(qaCalls.length,1);
const failed=createQuietDeskToolModule({fetch:fakeFetch,cooperativeRunner:async()=>({code:0,stdout:JSON.stringify({...fakeReceipt,temporaryArtifactsRemoved:false})})});
await assert.rejects(()=>failed.handlers.quietdesk_cooperative_qa({consumer:"ContentNotes"}));
const escaped=createQuietDeskToolModule({fetch:fakeFetch,cooperativeRunner:async()=>({code:0,stdout:JSON.stringify({...fakeReceipt,reportPath:"D:\\outside.json"})})});
await assert.rejects(()=>escaped.handlers.quietdesk_cooperative_qa({consumer:"ContentNotes"}),/receipt identity/);
const timeout=createQuietDeskToolModule({fetch:fakeFetch,cooperativeRunner:async()=>({code:0,timedOut:true})});
await assert.rejects(()=>timeout.handlers.quietdesk_cooperative_qa({consumer:"ContentNotes"}),/cleanup is unconfirmed/);
console.log("QuietDesk cooperative fixture delegation: PASS");

const root=path.join(os.tmpdir(),"QuietDesk","captures");
fs.mkdirSync(root,{recursive:true});
const session=path.join(root,"qd-session-"+process.pid+"-"+Date.now());
fs.mkdirSync(session);
const file=path.join(session,"capture-123-abcd.png");
const digest="a".repeat(64);
let mode="ok",releases=0,attachments=0;
const viewModule=createQuietDeskToolModule({
 fetch:async(input,init)=>{
  const route=new URL(String(input)).pathname;
  if(route==="/v1/desktop/capture/release"){
   assert.deepEqual(JSON.parse(init.body),{captureId:"cap:1",freshnessToken:"fresh:1"});
   releases++;if(mode==="release-fail")return Response.json({released:false});
   if(fs.existsSync(file))fs.unlinkSync(file);
   return Response.json({released:true});
  }
  fs.writeFileSync(file,"fixture");
  return Response.json({captureId:"cap:1",freshnessToken:"fresh:1",windowRef:mode==="wrong-window"?"win:other":"win:1",artifactRef:file,contentSha256:digest,widthPx:2,heightPx:3,backend:"test"});
 },
 attachImages:async({items})=>{
  attachments++;assert.equal(items[0].expectedSha256,digest);
  if(mode==="attach-fail")throw Error("test attachment failure");
  return {itemCount:1,totalBytes:7,attached:[{width:2,height:3,sha256:digest}],__bridgeImages:[{type:"image",mimeType:"image/png",data:"AA=="}]};
 }
});
try{
 const receipt=await viewModule.handlers.quietdesk_capture_view({windowRef:"win:1"});
 assert.equal(receipt.released,true);assert.equal(receipt.__bridgeImages.length,1);assert.equal(fs.existsSync(file),false);assert.equal(releases,1);
 mode="attach-fail";await assert.rejects(()=>viewModule.handlers.quietdesk_capture_view({windowRef:"win:1"}),/attachment failure/);assert.equal(fs.existsSync(file),false);
 mode="wrong-window";await assert.rejects(()=>viewModule.handlers.quietdesk_capture_view({windowRef:"win:1"}),/identity mismatch/);assert.equal(fs.existsSync(file),false);assert.equal(attachments,2);
 mode="release-fail";await assert.rejects(()=>viewModule.handlers.quietdesk_capture_view({windowRef:"win:1"}));assert.equal(fs.existsSync(file),true);assert.equal(releases,4);
}finally{fs.rmSync(session,{recursive:true,force:true});}
console.log("QuietDesk automatic capture release: PASS");
