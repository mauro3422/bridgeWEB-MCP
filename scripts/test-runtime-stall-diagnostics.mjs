import assert from "node:assert/strict";
import { createRuntimeActivity, createRuntimeStallProbe, trackRuntimeTool, measureRuntimeSync } from "../dist/runtime-stall-diagnostics.js";

let now = 0, wallNow = "2026-11-24T00:00:00Z", cpu = 0, thread = 0;
const clock = { now: () => now, wallNow: () => wallNow,
  processCpu: () => ({ user: cpu * 1000, system: 0 }),
  threadCpu: () => ({ user: thread * 1000, system: 0 }) };
const tracker = createRuntimeActivity(clock);
const probe = createRuntimeStallProbe(100,250,{clock,activity:tracker,
  persistence: () => ({pending:3,completed:12,failed:0,dropped:0})});
const finishShort = tracker.begin("short-tool","tool");
now = 10; finishShort();
now = 100; cpu = 5; thread = 2; probe.tick();
assert.equal(probe.status().stallCount,0);
wallNow = "2026-11-23T00:00:00Z"; // wall clock moved backwards
const finishTool = tracker.begin("fixture_tool","tool");
now = 150; const finishSync = tracker.begin("sqlite.trace-state","sync");
now = 470; finishSync();
now = 500; cpu = 105; thread = 82; probe.tick();
const status = probe.status();
assert.equal(status.lastStallLagMs,300);
assert.equal(status.stallCount,1);
assert.equal(status.clock,"monotonic");
assert.equal(status.attribution,"temporal-overlap-not-causation");
const first = status.recentStalls[0];
assert.equal(first.intervalElapsedMs,400);
assert.equal(first.processCpuMs,100);
assert.equal(first.mainThreadCpuMs,80);
assert.deepEqual(first.persistenceAtSample,{pending:3,completed:12,failed:0,dropped:0});
assert.equal(first.activity.operations[0].name,"fixture_tool");
assert.equal(first.activity.operations[0].activeAtSample,true);
assert.equal(first.activity.operations[1].name,"sqlite.trace-state");
assert.equal(first.activity.operations[1].overlapMs,320);
assert.equal(first.activity.operations[1].activeAtSample,false);
assert.ok(!first.activity.operations.some(x=>x.name==="short-tool"));
finishTool();
// A completed operation must not bleed into later unrelated intervals.
for(let i=0;i<10;i++){ now+=500; probe.tick(); }
assert.equal(probe.status().recentStalls.length,8);
assert.equal(probe.status().stallCount,11);
assert.equal(probe.status().recentStalls.at(-1).activity.overlappingCount,0);
const crowded = createRuntimeActivity(clock);
const completions = Array.from({length:140},()=>crowded.begin("fixture_tool","tool"));
now+=100;
assert.equal(crowded.overlap(now-100,now).activeTrackingDrops,12);
assert.equal(crowded.overlap(now-100,now).operations.length,12);
assert.equal(crowded.overlap(now-100,now).omittedOverlaps,116);
completions.forEach(f=>f());
const evicted = crowded.overlap(now-100,now);
assert.equal(evicted.overlappingCount,32);
assert.equal(evicted.completedTrackingEvictions,96);
const noThread = createRuntimeStallProbe(100,250,{clock:{...clock,threadCpu:()=>null},activity:createRuntimeActivity(clock)});
now+=500; noThread.tick();
assert.equal(noThread.status().recentStalls[0].mainThreadCpuMs,null);
await assert.rejects(()=>trackRuntimeTool("fixture_tool",async()=>{throw new Error("fixture")}),/fixture/);
assert.throws(()=>measureRuntimeSync("sqlite.trace-state",()=>{throw new Error("fixture")}),/fixture/);
assert.equal(await trackRuntimeTool("fixture_tool",async()=>42),42);
assert.equal(measureRuntimeSync("sqlite.trace-state",()=>42),42);
console.log("Runtime stall diagnostics: monotonic clock, CPU deltas, overlap, bounded retention, failure cleanup PASS");
