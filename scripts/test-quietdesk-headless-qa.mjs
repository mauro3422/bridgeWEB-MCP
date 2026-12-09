// Actual provider smoke and adversarial receipt/argument controls for fixed headless MCP.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {createQuietDeskToolModule} from "../dist/tools/quietdesk-tools.js";
const request={consumer:"ContentNotes",fixture:"synthetic",resolution:"850x540",scenarios:["map","cooperative"]};
const root="D:\\Dev\\QuietDesk";
const name="headless-2b8657be3f5745bf86171fff4a21071d.json";
const bytes=await fs.readFile(path.join(root,"docs","benchmarks","cooperative-consumers",name));
const d=JSON.parse(bytes.toString());
const sha=createHash("sha256").update(bytes).digest("hex");
assert.equal(sha,"e60e62db0dc20b97166b7a5f1a3bd41d4b43b91ec531abea54ecd7092af964d6");
const summary={schema:"quietdesk.headless-transport.v1",reportName:name,reportSha256:sha,runId:d.runId,
  consumer:request.consumer,fixture:request.fixture,resolution:[850,540],build:"debug",requestedScenarios:request.scenarios,
  ok:true,temporaryArtifactsRemoved:true,runs:d.runs.map(r=>({
    scenario:r.scenario,ok:r.ok,elapsedMs:r.elapsedMs,processStopped:r.processStopped,
    sourceUnchanged:r.sourceUnchanged,binaryUnchanged:r.binaryUnchanged,errorCode:r.errorCode,
    stageTelemetryAvailable:r.stageTelemetryAvailable,peakTreeWorkingSetBytes:r.metrics.peakTreeWorkingSetBytes,
    framebufferSha256:r.framebuffer.sha256,verifiedActions:r.result.cooperative?.verified??0
  }))};
const calls=[];
const mock=(result)=>createQuietDeskToolModule({cooperativeRunner:async(...args)=>{calls.push(args);return result;}}).handlers.quietdesk_headless_qa;
const success=mock({code:0,stdout:JSON.stringify(summary)});
assert.deepEqual(await success(request),summary);
assert.deepEqual(calls[0],["python.exe",[path.win32.join(root,"scripts","registered-consumer-qa.py"),"--consumer","ContentNotes","--fixture","synthetic","--size","850x540","--build","debug","--scenarios","map","cooperative","--transport-receipt"],root,75000]);
for(const bad of [
  {...request,fixture:"pilot"},{...request,resolution:"800x500"},{...request,scenarios:["map","map"]},
  {...request,scenarios:["scroll"]},{...request,scenarios:["map","drag","refs"]},
  {...request,build:"release"},{...request,executable:"evil.exe"},{...request,timeoutMs:1},
]){
  await assert.rejects(()=>success(bad));
}
assert.equal(calls.length,1,"rejected requests must not start a process");
const changes=[
  {...summary,reportName:"../outside.json"},
  {...summary,reportName:"headless-"+"f".repeat(32)+".json"},
  {...summary,reportSha256:"0".repeat(64)},
  {...summary,temporaryArtifactsRemoved:false},
  {...summary,runs:[{...summary.runs[0],processStopped:false},summary.runs[1]]},
  {...summary,runs:[{...summary.runs[0],elapsedMs:summary.runs[0].elapsedMs+1},summary.runs[1]]},
  {...summary,runs:[summary.runs[1],summary.runs[0]]},
  {...summary,runs:[summary.runs[0],{...summary.runs[1],verifiedActions:7}]},
];
for(const v of changes)await assert.rejects(()=>mock({code:0,stdout:JSON.stringify(v)})(request));
await assert.rejects(()=>mock({code:1,stdout:JSON.stringify(summary)})(request));
await assert.rejects(()=>mock({code:0,timedOut:true,stdout:JSON.stringify(summary)})(request));
console.log(JSON.stringify({test:"headless receipt gate",passed:1+8+8+2}));
if(process.argv.includes("--real")){
  const call=createQuietDeskToolModule().handlers.quietdesk_headless_qa;
  for(const q of [
    {consumer:"HorizonStudio",fixture:"fixture",resolution:"800x500",scenarios:["scroll","cooperative"]},
    request,
  ]){
    const start=Date.now();const v=await call(q);
    assert.equal(v.ok,true);assert.equal(v.temporaryArtifactsRemoved,true);
    assert.equal(v.runs.length,2);assert.ok(v.runs.every(r=>r.processStopped&&r.sourceUnchanged&&r.binaryUnchanged));
    console.log(JSON.stringify({realProvider:true,elapsedMs:Date.now()-start,...v}));
  }
}
