import assert from "node:assert/strict";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fork, spawn, execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import { createHash } from "node:crypto";

const dist = path.resolve(process.argv[2] ?? "dist");
const { createQuietDeskSupervisor, launchCanonicalQuietDeskWorker } = await import(pathToFileURL(path.join(dist, "tools", "quietdesk-supervisor.js")));
const { createQuietDeskToolModule } = await import(pathToFileURL(path.join(dist, "tools", "quietdesk-tools.js")));
const results = [];
const pass = (name) => { results.push(name); console.log("PASS " + name); };
const refused = () => new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
const noLaunch = () => { throw new Error("unexpected launch"); };
const health = { service: "quietdesk", status: "ok", profile: "full" };
{
  const supervisor = createQuietDeskSupervisor({ probe: async () => health, launch: noLaunch });
  assert.equal(await supervisor.run(h => h), health);
  await supervisor.close();
  pass("healthy external provider reused and never owned");
}
{
  const supervisor = createQuietDeskSupervisor({ probe: async () => ({ service: "not-quietdesk", status: "ok" }), launch: noLaunch });
  await assert.rejects(supervisor.run(h => h), /identity mismatch/);
  pass("unexpected service fails closed");
}
{
  const supervisor = createQuietDeskSupervisor({ probe: async () => { throw new Error("timeout"); }, launch: noLaunch });
  await assert.rejects(supervisor.run(h => h), /timeout/);
  pass("ambiguous timeout does not spawn");
}
{
  const supervisor = createQuietDeskSupervisor({ probe: async () => { throw refused(); }, launch: noLaunch });
  await assert.rejects(supervisor.run(h => h, false), /obtain a fresh status/);
  pass("offline token release/execute cannot trigger startup");
}
{
  let attempts = 0;
  const supervisor = createQuietDeskSupervisor({
    probe: async () => { throw refused(); },
    launch: () => { attempts++; throw new Error("missing test binary"); },
    cooldownMs: 5000,
  });
  await assert.rejects(supervisor.run(h => h), /missing test binary/);
  await assert.rejects(supervisor.run(h => h), /cooling down/);
  assert.equal(attempts, 1);
  pass("failed startup bounded by cooldown");
}
{
  let calls = 0;
  const supervisor = createQuietDeskSupervisor({ probe: async () => health, launch: noLaunch });
  await assert.rejects(supervisor.run(async () => { calls++; throw new Error("request ambiguous"); }), /ambiguous/);
  assert.equal(calls, 1);
  pass("operation is executed once and never replayed");
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function eventually(fn, ms=7000) {
  const deadline = Date.now()+ms;
  for (;;) {
    try { const value = await fn(); if (value) return value; } catch {}
    if (Date.now() >= deadline) throw new Error("condition deadline");
    await delay(50);
  }
}
async function probeAt(port) {
  const r = await fetch("http://127.0.0.1:"+port+"/health", { signal: AbortSignal.timeout(1500), redirect:"error" });
  if (!r.ok) throw new Error("HTTP "+r.status);
  return r.json();
}
const isDown = async (port) => {
  try { await probeAt(port); return false; } catch(e) { return e.cause?.code === "ECONNREFUSED"; }
};

if (process.platform === "win32") {
  const port = await freePort();
  let launches = 0, worker;
  const supervisor = createQuietDeskSupervisor({
    probe: () => probeAt(port),
    launch: () => { launches++; worker = launchCanonicalQuietDeskWorker(port); return worker; },
    idleMs: 400,
  });
  const module = createQuietDeskToolModule({ baseUrl:"http://127.0.0.1:"+port, supervisor });
  try {
    assert.equal(await isDown(port), true);
    await assert.rejects(module.handlers.quietdesk_release_capture({captureId:"old",freshnessToken:"old"}), /fresh status/);
    await assert.rejects(module.handlers.quietdesk_status({bad:"arg"}));
    assert.equal(launches,0);
    pass("invalid input and offline release never launch");
    const statuses = await Promise.all(Array.from({length:16},()=>module.handlers.quietdesk_status({})));
    assert.ok(statuses.every(x=>x.service==="quietdesk" && x.profile==="full" && x.status==="ok"));
    assert.equal(launches,1);
    assert.ok(worker?.pid);
    pass("real cold start: 16 simultaneous requests, one worker");
    const firstWorker = worker;
    const snapshot = await module.handlers.quietdesk_desktop_snapshot({windowRef:"quietdesk-test-nonexistent"});
    assert.deepEqual(snapshot.windows,[]);
    await supervisor.run(async () => {
      await delay(850);
      assert.equal((await probeAt(port)).status,"ok");
      assert.equal(worker,firstWorker);
    });
    pass("active lease survives longer than idle timeout");
    await eventually(()=>isDown(port));
    await eventually(()=>firstWorker.exitCode!==null || firstWorker.signalCode!==null);
    pass("idle expiry terminates only owned worker and daemon");
    await module.handlers.quietdesk_status({});
    assert.equal(launches,2);
    pass("cold restart after idle works");
    const crashedWorker = worker;
    // Controlled termination through owner IPC; never kill by name.
    crashedWorker.send({type:"stop"});
    await eventually(()=>isDown(port));
    await eventually(()=>crashedWorker.exitCode!==null || crashedWorker.signalCode!==null);
    await module.handlers.quietdesk_status({});
    assert.equal(launches,3);
    pass("recovery after owned daemon termination works");
    // Keep the lease open across exact capture + attachment + release.
    if (process.env.QD_TEST_FIXTURE_CAPTURE === "1") {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(),"quietdesk-cold-fixture-"));
      const fixture = spawn("D:\\Dev\\QuietDesk\\apps\\auditor-native\\target\\debug\\examples\\accesskit_fixture.exe",
        [path.join(dir,"counter.txt")],{windowsHide:true,stdio:"ignore"});
      try {
        await supervisor.run(async ()=>{
          const game = await eventually(async ()=>{
            const snap=await module.handlers.quietdesk_desktop_snapshot({});
            return snap.windows.find(w=>w.processId===fixture.pid && w.title==="QuietDesk AccessKit QA" && w.visible && !w.minimized);
          });
          const cap = await module.handlers.quietdesk_capture_view({windowRef:game.id});
          assert.equal(cap.released,true);
          assert.equal(cap.windowRef,game.id);
          assert.ok(cap.widthPx>0 && cap.heightPx>0 && cap.byteSize>0);
          const daemonPid=Number(execFileSync("powershell.exe",["-NoProfile","-Command",
            "(Get-NetTCPConnection -LocalPort "+port+" -State Listen).OwningProcess"],{encoding:"utf8"}).trim());
          assert.ok(Number.isInteger(daemonPid)&&daemonPid>0);
          const root=path.join(os.tmpdir(),"QuietDesk","captures");
          const entries=await fs.readdir(root,{withFileTypes:true});
          const owned=entries.filter(e=>e.isDirectory()&&e.name.startsWith("qd-session-"+daemonPid+"-"));
          assert.equal(owned.length,1);
          assert.deepEqual((await fs.readdir(path.join(root,owned[0].name))).filter(x=>x.endsWith(".png")),[]);
          assert.equal(await fs.readFile(path.join(dir,"counter.txt"),"utf8"),"0");
          console.log(JSON.stringify({windowRef:game.id,width:cap.widthPx,height:cap.heightPx,bytes:cap.byteSize,sha256:cap.contentSha256,released:cap.released,ownedPngs:0}));
        });
        pass("real nonactivating fixture capture attachment and disk release");
      } finally {
        if(fixture.exitCode===null&&fixture.signalCode===null) {
          fixture.kill();
          await eventually(()=>fixture.exitCode!==null||fixture.signalCode!==null);
        }
        await fs.rm(dir,{recursive:true,force:true});
      }
    }
  } finally {
    await supervisor.close();
    await eventually(()=>isDown(port));
  }

  // A separate Bridge-like owner exits without close(); the IPC child must reap its daemon.
  const parentPort=await freePort();
  const harness = path.join(os.tmpdir(),"quietdesk-parent-test-"+process.pid+".mjs");
  await fs.writeFile(harness,
    'import {launchCanonicalQuietDeskWorker} from '+JSON.stringify(pathToFileURL(path.join(dist,"tools","quietdesk-supervisor.js")).href)+';\n'+
    'launchCanonicalQuietDeskWorker('+parentPort+');setInterval(()=>{},1000);\n',
    {flag:"wx"});
  const owner=fork(harness,[],{windowsHide:true,stdio:["ignore","ignore","ignore","ipc"]});
  try {
    await eventually(async()=> (await probeAt(parentPort)).service==="quietdesk");
    owner.kill();
    await eventually(()=>isDown(parentPort));
    pass("abrupt parent exit disconnects worker and reaps exact daemon");
  } finally {
    if (owner.exitCode===null && owner.signalCode===null) owner.kill();
    await fs.unlink(harness);
  }
}
console.log(JSON.stringify({ok:true,passed:results.length,results}));
