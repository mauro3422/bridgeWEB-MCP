import assert from "node:assert/strict";
import fs from "node:fs/promises";import path from "node:path";import os from "node:os";import {createHash} from "node:crypto";import {spawnSync} from "node:child_process";import {pathToFileURL,fileURLToPath} from "node:url";
import {publish,reconcile} from "./publish.mjs";import {auditHistory} from "./audit-history.mjs";import {quarantine,restore,recover} from "./retention.mjs";
const dist=path.resolve(process.argv[2]||"dist"),imp=f=>import(pathToFileURL(path.join(dist,f)).href),schemas=await imp("app-runtime-recovery.js"),asOf="2026-12-02T00:00:00.000Z",sha=b=>createHash("sha256").update(b).digest("hex"),bytes=v=>Buffer.from(JSON.stringify(v));
async function argsFor(dir,version){const mod=await imp(version==="v1"?"app-runtime.js":"app-runtime-v2.js");return {filename:path.join(dir,"manifest.json"),parse:mod.parseAppManifest,schemas,asOf,registry:version==="v1"?mod.createDynamicAppRegistry:mod.createDynamicAppRegistryV2}}
if(process.argv[3]==="--crash"){const [dir,version,stage,expected,id]=process.argv.slice(4);const args=await argsFor(dir,version);const testHook=async name=>{if(name===stage)process.exit(77)};if(stage==="candidate-restored")await restore({...args,id,expectedReceiptSha256:expected,testHook});else await quarantine({...args,expectedPlanSha256:expected,testHook});throw Error("Crash point not reached")}
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"app-retention-executor-"));
try{for(const version of ["v1","v2"]){
 const dir=path.join(temp,version);await fs.mkdir(dir);const args=await argsFor(dir,version),sample=JSON.parse(await fs.readFile(new URL(version==="v1"?"./manifest.example.json":"./d4/manifest.example.json",import.meta.url))),records=[];let previous="absent";
 for(let i=0;i<13;i++){const v=structuredClone(sample);v.apps[0].components[0].value="old-"+i;const r=await publish({...args,expected:previous,candidate:bytes(v)});previous=r.revision;const when=new Date(Date.UTC(2026,0,i+1)).toISOString();const receipt={...r,createdAt:when,verifiedAt:when};const {state,verifiedAt,...intent}=receipt;await fs.writeFile(path.join(dir,"journal",r.id+".receipt.json"),bytes(receipt));await fs.writeFile(path.join(dir,"journal",r.id+".intent.json"),bytes(intent));records.push(r)}
 const plan=await auditHistory(args),active=await fs.readFile(args.filename),pointer=await fs.readFile(path.join(dir,"last-good.json"));assert.equal(plan.candidates.length,8);
 const q=()=>quarantine({...args,expectedPlanSha256:plan.planSha256});
 await assert.rejects(quarantine({...args,expectedPlanSha256:"0".repeat(64)}),/conflict/);
 const lock=path.join(dir,"publish.lock"),pending=path.join(dir,"retention-pending.json");await fs.writeFile(lock,"held");await assert.rejects(q(),/EEXIST/);assert.equal(await fs.readFile(lock,"utf8"),"held");await fs.unlink(lock);
 const pair=await Promise.allSettled([q(),q()]);assert.equal(pair.filter(x=>x.status==="fulfilled").length,1);const a=pair.find(x=>x.status==="fulfilled").value;assert.equal(a.files,8);assert.equal(a.state,"quarantined");
 const base=path.join(dir,"retention-archive",a.id),restoreArgs={...args,id:a.id,expectedReceiptSha256:a.receiptSha256};
 for(const e of plan.candidates){await assert.rejects(fs.access(path.join(dir,e.file)));assert.equal(sha(await fs.readFile(path.join(base,e.file))),e.sha256)}
 assert.deepEqual(await fs.readFile(args.filename),active);assert.deepEqual(await fs.readFile(path.join(dir,"last-good.json")),pointer);assert.equal((await args.registry(args.filename).read({})).revision,previous);assert.equal((await auditHistory(args)).planSha256,a.postPlanSha256);
 await fs.writeFile(args.filename,"corrupt");assert.equal((await args.registry(args.filename).read({})).revision,previous);await fs.writeFile(args.filename,active);
 await assert.rejects(restore({...restoreArgs,expectedReceiptSha256:"0".repeat(64)}),/conflict/);
 const e=plan.candidates[0],archived=path.join(base,e.file),saved=await fs.readFile(archived);await fs.writeFile(archived,"tampered");await assert.rejects(restore(restoreArgs),/mismatch/);await fs.writeFile(archived,saved);
 await fs.writeFile(path.join(dir,e.file),saved);await assert.rejects(restore(restoreArgs),/Candidate still active/);await fs.unlink(path.join(dir,e.file));
 assert.equal((await restore(restoreArgs)).state,"restored");assert.equal((await auditHistory(args)).planSha256,plan.planSha256);await assert.rejects(restore(restoreArgs),/already restored/);
 for(const stage of ["copies-verified","candidate-removed","candidate-restored"]){
  const arch=stage==="candidate-restored"?await q():null,expected=arch?.receiptSha256??plan.planSha256;
  const p=spawnSync(process.execPath,[fileURLToPath(import.meta.url),dist,"--crash",dir,version,stage,expected,arch?.id??""],{encoding:"utf8",timeout:30000});assert.equal(p.status,77,p.stderr);
  const marker=await fs.readFile(pending),stale=await fs.readFile(lock);assert.equal((await auditHistory(args)).blocked,true);
  await assert.rejects(recover({...args,expectedMarkerSha256:sha(marker)}),/EEXIST/);assert.deepEqual(await fs.readFile(lock),stale);
  // Child is confirmed exited; only this disposable fixture's stale lock is manually removed.
  await fs.unlink(lock);assert.ok((await auditHistory(args)).issues.some(i=>i.code==="retention-recovery-pending"));
  await assert.rejects(publish({...args,expected:previous,candidate:active}),/Retention recovery pending/);
  await assert.rejects(reconcile({...args,expected:previous,publicationId:records.at(-1).id}),/Retention recovery pending/);
  await assert.rejects(recover({...args,expectedMarkerSha256:"0".repeat(64)}),/conflict/);
  assert.equal((await recover({...args,expectedMarkerSha256:sha(marker)})).state,"recovered");assert.equal((await auditHistory(args)).planSha256,plan.planSha256);
  await assert.rejects(fs.access(pending));await assert.rejects(fs.access(lock));assert.deepEqual(await fs.readFile(args.filename),active);assert.deepEqual(await fs.readFile(path.join(dir,"last-good.json")),pointer);
 }
 // The same current plan remains valid after recovery, and a subsequent publication invalidates restore CAS.
 const last=await q(),next=structuredClone(sample);next.apps[0].components[0].value="new-publication";await publish({...args,expected:previous,candidate:bytes(next)});await assert.rejects(restore({...args,id:last.id,expectedReceiptSha256:last.receiptSha256}),/Unexpected active evidence|mismatch/);assert.equal((await auditHistory(args)).blocked,false);
 console.log("PASS "+version+": 8-file quarantine/restore, CAS, concurrent writers, byte preservation, archive tamper, collision, cold recovery, three real process-exit windows, publisher/reconcile interlock and subsequent publication conflict");
}}finally{await fs.rm(temp,{recursive:true,force:true})}
