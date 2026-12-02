import assert from "node:assert/strict";
import fs from "node:fs/promises";import path from "node:path";import os from "node:os";import {performance} from "node:perf_hooks";import {pathToFileURL} from "node:url";
import {publish} from "./publish.mjs";import {auditHistory} from "./audit-history.mjs";import {quarantine,restore} from "./retention.mjs";
const dist=path.resolve(process.argv[2]||"dist"),imp=f=>import(pathToFileURL(path.join(dist,f)).href),schemas=await imp("app-runtime-recovery.js"),bytes=v=>Buffer.from(JSON.stringify(v)),asOf="2026-12-02T00:00:00.000Z",rounds=32,readers=32,writers=4;
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"app-runtime-load-")),stats=a=>{const v=[...a].sort((x,y)=>x-y);return {n:v.length,p50:+v[Math.floor((v.length-1)*.5)].toFixed(2),p95:+v[Math.floor((v.length-1)*.95)].toFixed(2),max:+v.at(-1).toFixed(2)}};
try{for(const version of ["v1","v2"]){
 const mod=await imp(version==="v1"?"app-runtime.js":"app-runtime-v2.js"),parse=mod.parseAppManifest,registry=version==="v1"?mod.createDynamicAppRegistry:mod.createDynamicAppRegistryV2;
 const dir=path.join(temp,version);await fs.mkdir(dir);const filename=path.join(dir,"manifest.json"),args={filename,parse,schemas,asOf},sample=JSON.parse(await fs.readFile(new URL(version==="v1"?"./manifest.example.json":"./d4/manifest.example.json",import.meta.url))),instance=registry(filename),readTimes=[],writeTimes=[],auditTimes=[],records=[];
 const create=(i,j)=>{const v=structuredClone(sample);v.apps[0].components[0].value="load-"+i+"-"+j;return bytes(v)};
 let current=await publish({...args,expected:"absent",candidate:create(-1,0)});records.push(current);
 let oldReads=0,newReads=0,conflicts=0;
 for(let i=0;i<rounds;i++){
  const previous=current.revision,candidates=Array.from({length:writers},(_,j)=>create(i,j)),candidateRevs=candidates.map(b=>parse(b).revision);
  const start=performance.now(),allWrites=Promise.allSettled(candidates.map(candidate=>publish({...args,expected:previous,candidate})));
  const allReads=Promise.all(Array.from({length:readers},async()=>{const start=performance.now(),v=await instance.read({});readTimes.push(performance.now()-start);assert.equal(v.source,"local");assert.equal(v.status,"ready");assert.equal(v.writes,false);return v.revision}));
  const [results,observed]=await Promise.all([allWrites,allReads]);writeTimes.push(performance.now()-start);
  const good=results.filter(x=>x.status==="fulfilled");assert.equal(good.length,1);current=good[0].value;records.push(current);assert.ok(candidateRevs.includes(current.revision));
  for(const x of results.filter(x=>x.status==="rejected")){assert.match(String(x.reason),/EEXIST|Revision conflict/);conflicts++}
  for(const rev of observed){assert.ok(rev===previous||rev===current.revision,"torn or losing revision");rev===previous?oldReads++:newReads++}
  const fresh=await instance.read({});assert.equal(fresh.revision,current.revision);fresh.app.components[0].value="consumer mutation";assert.notEqual((await instance.read({})).app.components[0].value,"consumer mutation");
 }
 assert.equal(conflicts,rounds*(writers-1));
 // Backdate only synthetic fixture receipts to exercise a non-empty retention plan.
 for(let i=0;i<records.length;i++){const r=records[i],when=new Date(Date.UTC(2026,0,i+1)).toISOString(),receipt={...r,createdAt:when,verifiedAt:when};const {state,verifiedAt,...intent}=receipt;await fs.writeFile(path.join(dir,"journal",r.id+".receipt.json"),bytes(receipt));await fs.writeFile(path.join(dir,"journal",r.id+".intent.json"),bytes(intent))}
 const active=await fs.readFile(filename),p=await fs.readFile(path.join(dir,"last-good.json"));
 let start=performance.now(),plan=await auditHistory(args);auditTimes.push(performance.now()-start);assert.equal(plan.blocked,false);assert.equal(plan.counts.complete,rounds+1);assert.equal(plan.counts.retained,10);assert.equal(plan.candidates.length,68);
 // Reader bursts while history is being quarantined/restored must preserve active revision.
 const burst=async()=>{const r=await Promise.all(Array.from({length:readers},()=>instance.read({})));for(const v of r){assert.equal(v.revision,current.revision);assert.equal(v.status,"ready")}};
 start=performance.now();const [q]=await Promise.all([quarantine({...args,expectedPlanSha256:plan.planSha256}),burst()]);const quarantineMs=performance.now()-start;assert.equal(q.files,68);
 start=performance.now();const [r]=await Promise.all([restore({...args,id:q.id,expectedReceiptSha256:q.receiptSha256}),burst()]);const restoreMs=performance.now()-start;assert.equal(r.state,"restored");
 start=performance.now();const post=await auditHistory(args);auditTimes.push(performance.now()-start);assert.equal(post.planSha256,plan.planSha256);assert.deepEqual(await fs.readFile(filename),active);assert.deepEqual(await fs.readFile(path.join(dir,"last-good.json")),p);
 // Cold reads recover only the exact verified last-good revision; active remains corrupt until explicit repair.
 await fs.writeFile(filename,Buffer.alloc(128*1024+1,32));const cold=registry(filename);const bad=await Promise.all(Array.from({length:readers},()=>cold.read({})));for(const v of bad){assert.equal(v.revision,current.revision);assert.equal(v.status,"invalid");assert.equal(v.source,"local")}assert.equal((await fs.stat(filename)).size,128*1024+1);await fs.writeFile(filename,active);assert.equal((await cold.read({})).status,"ready");
 const out={version,rounds,writerAttempts:rounds*writers,writes:rounds,conflicts,concurrentReads:oldReads+newReads,oldReads,newReads,additionalRetentionAndColdReads:readers*3,readMs:stats(readTimes),writeRoundMs:stats(writeTimes),auditMs:stats(auditTimes),quarantineMs:+quarantineMs.toFixed(2),restoreMs:+restoreMs.toFixed(2),archivedFiles:q.files,archivedBytes:q.bytes,exactRestoration:true};
 // Generous watchdog bounds catch hangs, not hardware-dependent performance claims.
 assert.ok(out.readMs.max<15000&&out.writeRoundMs.max<15000,"Load responsiveness budget exceeded");console.log(JSON.stringify(out));
}}finally{await fs.rm(temp,{recursive:true,force:true})}
