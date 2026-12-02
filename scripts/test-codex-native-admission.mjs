import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {assessNativeAdmission,createNativeAdmission,POLICY} from "./codex-native-admission.mjs";
const GiB=1024**3,now=Date.now(),sample={schemaVersion:1,status:"ready",advisoryOnly:true,observedAt:new Date(now).toISOString(),physicalTotalBytes:16*GiB,physicalFreeBytes:8*GiB,commitPercent:60};
const input={sample,freeBytes:8*GiB,totalBytes:16*GiB,activeJobs:0,now};
const a=(v={})=>assessNativeAdmission({...input,...v});
assert.equal(a().status,"admitted");
const firstRequired=POLICY.reserveBytes+POLICY.jobBytes,secondRequired=firstRequired+POLICY.jobBytes;
assert.equal(POLICY.reserveBytes,GiB);assert.equal(POLICY.jobBytes,640*1024**2);
assert.equal(a({freeBytes:firstRequired-1}).reason,"physical-memory-headroom");
assert.equal(a({freeBytes:firstRequired}).status,"admitted");
assert.equal(a({activeJobs:1,freeBytes:secondRequired-1}).reason,"physical-memory-headroom");
assert.equal(a({activeJobs:1,freeBytes:secondRequired}).status,"admitted");
assert.equal(a({activeJobs:1,reservedBytes:GiB,freeBytes:secondRequired}).reason,"physical-memory-headroom");
assert.equal(a({activeJobs:2}).reason,"owned-job-capacity");
assert.equal(a({sample:{...sample,physicalFreeBytes:GiB}}).reason,"physical-memory-headroom");
assert.equal(a({sample:{...sample,commitPercent:85}}).reason,"commit-pressure");
for(const s of [null,{...sample,status:"unavailable"},{...sample,commitPercent:null},{...sample,observedAt:new Date(now-360001).toISOString()},{...sample,observedAt:new Date(now+1).toISOString()},{...sample,physicalTotalBytes:17*GiB}]){
 assert.equal(a({sample:s}).reason,"resource-observation-unavailable");
}
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"native-admission-")));
const snap=path.join(root,"sample.json"),dir=path.join(root,"slots");
const verified={status:"verified",cleanup:{processExited:true,forced:false,exitCode:0,signal:null,stdioClosed:true},framingFailed:false};
fs.writeFileSync(snap,JSON.stringify({version:1,snapshots:[{resources:sample}]}));
const make=()=>createNativeAdmission({cwd:root,profile:"mssr",dir,snapshot:snap,free:()=>8*GiB,total:()=>16*GiB,now:()=>now});
try{
 const observer=make();assert.equal(observer.inspect().status,"admitted");assert(!fs.existsSync(dir));
 const first=make(),second=make(),third=make();
 assert.equal(first.acquire().status,"admitted");assert.equal(second.acquire().status,"admitted");
 assert.equal(third.acquire().reason,"owned-job-capacity");
 assert.equal(first.retire({...verified,status:"unavailable"}).released,false);assert.equal(third.inspect().activeJobs,2);
 assert.equal(first.retire(verified).released,true);
 assert.equal(third.acquire().status,"admitted");
 assert.equal(second.retire({...verified,cleanup:{...verified.cleanup,forced:true}}).released,false);
 assert.equal(second.retire(verified).released,true);assert.equal(third.retire(verified).released,true);
 fs.mkdirSync(path.join(dir,"lock"));assert.equal(observer.inspect().reason,"admission-lock-busy");assert.equal(observer.acquire().reason,"admission-lock-busy");fs.rmdirSync(path.join(dir,"lock"));
 fs.writeFileSync(path.join(dir,"broken"),"bad");assert.equal(observer.inspect().reason,"admission-state-unavailable");fs.unlinkSync(path.join(dir,"broken"));
 // Priority, FIFO, owner/task deduplication and queue withdrawal.
 const queue=(task,priority="normal",cwd=root)=>createNativeAdmission({cwd,profile:"mssr",dir,snapshot:snap,free:()=>8*GiB,total:()=>16*GiB,taskKeys:[task],priority});
 const low=queue("low","low"),normal=queue("normal"),high=queue("high","high"),high2=queue("high2","high");
 assert.equal(low.enqueue(Date.now()+10000).status,"queued");
 assert.equal(normal.enqueue(Date.now()+10000).status,"queued");
 assert.equal(high.enqueue(Date.now()+10000).status,"queued");
 await delay(10);assert.equal(high2.enqueue(Date.now()+10000).status,"queued");
 assert.equal(queue("high").enqueue(Date.now()+10000).reason,"duplicate-owner-task");
 assert.equal(low.acquire().reason,"queue-priority");assert.equal(normal.acquire().reason,"queue-priority");assert.equal(high2.acquire().reason,"queue-priority");
 assert.equal(high.acquire().status,"admitted");assert.equal(queue("high").acquire().reason,"duplicate-owner-task");
 assert.equal(high2.acquire().status,"admitted");assert.equal(normal.acquire().reason,"owned-job-capacity");
 assert(high.retire(verified).released);assert(high2.retire(verified).released);
 assert.equal(normal.acquire().status,"admitted");assert.equal(low.acquire().status,"admitted");assert(normal.retire(verified).released);assert(low.retire(verified).released);
 const one=queue("same"),otherOwner=queue("same","normal",path.dirname(root));
 assert.equal(one.acquire().status,"admitted");assert.equal(otherOwner.acquire().status,"admitted");assert(one.retire(verified).released);assert(otherOwner.retire(verified).released);
 const blocked=createNativeAdmission({cwd:root,profile:"mssr",dir,snapshot:snap,free:()=>GiB,total:()=>16*GiB,taskKeys:["wait-blocked"]});
 const controller=new AbortController();const pending=blocked.wait(2000,controller.signal);await delay(100);controller.abort();assert.equal((await pending).reason,"cancelled");assert.equal(fs.readdirSync(dir).length,0);
 assert.equal((await blocked.wait(150)).reason,"queue-timeout");assert.equal(fs.readdirSync(dir).length,0);
 const expired=queue("expired");assert.equal(expired.enqueue(Date.now()+100).status,"queued");await delay(150);assert.equal(expired.acquire().reason,"queue-ticket-expired");
 assert.equal(fs.readdirSync(dir).length,0);
 const admitted=queue("wait-admitted");assert.equal((await admitted.wait(1000)).status,"admitted");assert(admitted.retire(verified).released);
 console.log("NATIVE_QUEUE_PRIORITY_DEDUP_CANCEL_PASS");
 // Actual concurrent processes use one shared fixture directory; the mutex protects
 // admission of the second slot, and contention defers rather than overbooking.
 const worker=path.join(root,"worker.mjs");
 const moduleUrl=new URL("./codex-native-admission.mjs",import.meta.url).href;
 fs.writeFileSync(worker,[
  'import fs from "node:fs";',
  'import {createNativeAdmission} from '+JSON.stringify(moduleUrl)+';',
  'import {setTimeout as delay} from "node:timers/promises";',
  'const [cwd,dir,snapshot,barrier,ready]=process.argv.slice(2);',
  'const gate=createNativeAdmission({cwd,profile:"mssr",dir,snapshot,free:()=>8*1024**3,total:()=>16*1024**3});',
  'fs.writeFileSync(ready,"ready");while(!fs.existsSync(barrier))await delay(10);',
  'const r=gate.acquire();console.log(JSON.stringify(r));'
 ].join("\n"));
 const barrier=path.join(root,"go"),children=[];
 for(let i=0;i<5;i++){
  const ready=path.join(root,"ready-"+i),child=spawn(process.execPath,[worker,root,dir,snap,barrier,ready],{stdio:["ignore","pipe","pipe"],windowsHide:true});
  let out="",err="";child.stdout.on("data",b=>out+=b);child.stderr.on("data",b=>err+=b);
  const done=new Promise((resolve,reject)=>{child.once("error",reject);child.once("close",code=>{if(code===0)resolve(JSON.parse(out));else reject(Error(err))})});
  children.push({ready,done,child});
 }
 try{
  const deadline=Date.now()+5000;while(!children.every(x=>fs.existsSync(x.ready))&&Date.now()<deadline)await delay(25);
  assert(children.every(x=>fs.existsSync(x.ready)));fs.writeFileSync(barrier,"go");
  const rows=await Promise.all(children.map(x=>x.done)),admitted=rows.filter(x=>x.status==="admitted").length;
  assert(admitted>=1&&admitted<=2);assert.equal(fs.readdirSync(dir).length,admitted);
  assert(rows.every(x=>x.status==="admitted"||["admission-lock-busy","owned-job-capacity"].includes(x.reason)));
  // Their processes have exited without a qualified receipt. Slots must remain.
  assert.equal(make().inspect().activeJobs,admitted);
  console.log("OWNED_CONCURRENT_ADMISSION_PASS admitted="+admitted+" attempted=5");
 }finally{for(const x of children)if(x.child.exitCode===null&&x.child.signalCode===null)x.child.kill();await Promise.allSettled(children.map(x=>x.done))}
 console.log("CODEX_NATIVE_ADMISSION_PASS");
}finally{fs.rmSync(root,{recursive:true,force:true})}
