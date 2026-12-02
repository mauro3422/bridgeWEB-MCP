import assert from "node:assert/strict";import fs from "node:fs/promises";import os from "node:os";import path from "node:path";import {spawn,spawnSync} from "node:child_process";import {fileURLToPath} from "node:url";import {randomUUID} from "node:crypto";import {DatabaseSync} from "node:sqlite";
import {parseCatalog,canonical,MAX_BYTES} from "./catalog.mjs";import {initializeRegistry,createRegistry} from "./registry.mjs";import {createSession,validateProposal} from "../forms/contract.mjs";
const self=fileURLToPath(import.meta.url),cli=fileURLToPath(new URL("./author.mjs",import.meta.url));
if(process.argv[2]==="child"){
 const [operation,file,input,expected]=process.argv.slice(3);
 try{const registry=createRegistry(file),data=await fs.readFile(input);const result=operation==="publish"?registry.publish(data,expected):registry.receive(JSON.parse(data.toString("utf8")));console.log(JSON.stringify({ok:true,result}))}
 catch(e){console.log(JSON.stringify({ok:false,error:e.message}));process.exitCode=1}process.exit();
}
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"forms-d64-")),file=path.join(dir,"registry.sqlite"),bytes=await fs.readFile(new URL("./catalog.example.json",import.meta.url)),catalog=parseCatalog(bytes),encode=x=>Buffer.from(canonical(x)),copy=x=>structuredClone(x);
const change=fn=>{const x=copy(catalog);fn(x);return x},find=(c,id)=>c.forms.find(f=>f.appId===id);
const app="auro3d-demo",formId="print-quote",blender="blender-demo",bevel="bevel";
function proposal(form,overrides={}){const s=createSession(form,{idFactory:randomUUID});for(const f of form.fields)if(f.kind==="text"&&f.required&&!f.initial.trim())s.edit(f.id,"synthetic item");for(const [k,v] of Object.entries(overrides))s.edit(k,v);return s.review().proposal}
function child(operation,filename,input,expected=""){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,[self,"child",operation,filename,input,expected],{windowsHide:true,stdio:["ignore","pipe","pipe"]});let out="",err="";p.stdout.on("data",c=>out+=c);p.stderr.on("data",c=>err+=c);p.on("error",reject);p.on("close",code=>{try{resolve({code,...JSON.parse(out)})}catch(e){reject(Error(out+err))}})})}
const put=async(name,data)=>{const target=path.join(dir,name);await fs.writeFile(target,data);return target};
try{
 // Strict schema, shape, limits, canonical order.
 assert.equal(catalog.forms.length,3);for(const bad of [change(x=>x.extra=true),change(x=>x.forms.push(x.forms[0])),change(x=>x.forms[0].revision="a".repeat(64)),change(x=>x.forms[0].fields[0].action="shell"),change(x=>x.forms[0].fields[1].step=0),change(x=>x.forms[0].fields.push(x.forms[0].fields[0])),{...catalog,forms:[]}])assert.throws(()=>parseCatalog(encode(bad)));
 assert.throws(()=>parseCatalog(Buffer.alloc(MAX_BYTES+1)));assert.throws(()=>parseCatalog(Buffer.from([0xff])));
 assert.deepEqual(parseCatalog(encode({...catalog,forms:[...catalog.forms].reverse()})),catalog);
 assert.throws(()=>createRegistry(file).list());assert.equal(await fs.stat(file).then(()=>true,()=>false),false);
 const first=initializeRegistry(file,bytes),reg=createRegistry(file);assert.throws(()=>initializeRegistry(file,bytes),/EEXIST/);assert.equal(reg.list().sequence,1);assert.equal(reg.list().forms.length,3);
 const base=reg.open(app,formId).form,unrelated=reg.open(blender,bevel).form,initialProposal=proposal(base),stableProposal=proposal(unrelated);
 for(const item of reg.list().forms){const f=reg.open(item.appId,item.formId).form;assert.deepEqual(validateProposal(proposal(f),f).revision,item.revision)}
 assert.throws(()=>reg.open("unknown","bad"),/Unknown/);
 const noOp=reg.publish(encode({...catalog,forms:[...catalog.forms].reverse()}),first.revision);assert.equal(noOp.changed,false);assert.equal(noOp.revision,first.revision);
 const r1=reg.receive(initialProposal);assert.equal(r1.duplicate,false);assert.equal(r1.executed,false);assert.equal(r1.executionAuthorized,false);
 const pFile=await put("proposal.json",JSON.stringify(initialProposal));const cross=await child("receive",file,pFile);assert.equal(cross.code,0);assert.equal(cross.result.duplicate,true);assert.equal(cross.result.fingerprint,r1.fingerprint);assert.equal(cross.result.receivedAt,r1.receivedAt);
 const reordered={...initialProposal,values:Object.fromEntries(Object.entries(initialProposal.values).reverse())};assert.equal(reg.receive(reordered).duplicate,true);
 assert.throws(()=>reg.receive({...initialProposal,values:{...initialProposal.values,quantity:2}}),/ID conflict/);
 assert.throws(()=>reg.receive({...initialProposal,writes:true}));
 assert.throws(()=>createRegistry(file,{receiptQuota:1}).receive(stableProposal),/Receipt quota/);
 assert.throws(()=>createRegistry(file,{versionQuota:1}).publish(encode(change(x=>find(x,app).title="Updated")),first.revision),/Version quota/);
 const modified=change(x=>find(x,app).title="Updated quote"),next=reg.publish(encode(modified),first.revision);assert.equal(next.sequence,2);assert.notEqual(reg.open(app,formId).form.revision,base.revision);assert.equal(reg.open(blender,bevel).form.revision,unrelated.revision);
 assert.throws(()=>reg.publish(bytes,first.revision),/revision conflict/);assert.throws(()=>reg.receive(initialProposal),/Stale/);assert.equal(reg.receive(stableProposal).duplicate,false);
 // Returning to identical definition is a new generation, not resurrection of old proposals.
 const back=reg.publish(bytes,next.revision);assert.notEqual(reg.open(app,formId).form.revision,base.revision);assert.throws(()=>reg.receive(initialProposal),/Stale/);assert.equal(reg.open(blender,bevel).form.revision,unrelated.revision);
 const removed=change(x=>x.forms=x.forms.filter(f=>f.appId!==app)),beforeRemove=reg.open(app,formId).form;
 const removedRev=reg.publish(encode(removed),back.revision);assert.throws(()=>reg.open(app,formId),/Unknown/);assert.throws(()=>reg.receive(proposal(beforeRemove)),/Unknown/);
 const returned=reg.publish(bytes,removedRev.revision);assert.notEqual(reg.open(app,formId).form.revision,beforeRemove.revision);
 const secondDb=path.join(dir,"second.sqlite");initializeRegistry(secondDb,bytes);assert.notEqual(createRegistry(secondDb).open(app,formId).form.revision,base.revision);assert.throws(()=>createRegistry(secondDb).receive(initialProposal),/Stale/);
 // Same expected revision, two competing processes: exactly one publication.
 const a=await put("candidate-a.json",encode(change(x=>find(x,app).title="A"))),b=await put("candidate-b.json",encode(change(x=>find(x,app).title="B")));
 const race=await Promise.all([child("publish",file,a,returned.revision),child("publish",file,b,returned.revision)]);
 assert.equal(race.filter(x=>x.ok).length,1);assert.match(race.find(x=>!x.ok).error,/revision conflict/);
 const current=reg.list(),draft=reg.open(app,formId).form,p=proposal(draft),raceP=await put("race-proposal.json",JSON.stringify(p)),raceCatalog=await put("race-catalog.json",encode(change(x=>find(x,app).title="Concurrent change")));
 const [pub,rec]=await Promise.all([child("publish",file,raceCatalog,current.revision),child("receive",file,raceP)]);
 assert.equal(pub.ok,true);if(rec.ok)assert.equal(rec.result.executed,false);else assert.match(rec.error,/Stale/);
 assert.throws(()=>reg.receive(p),/Stale/);assert.equal(reg.history().length,7);assert.deepEqual(reg.exportVersion(first.revision),catalog);assert.equal(reg.list().sequence,7);
 // Explicit export and catalog publication only: CLI readback with no side effects.
 for(const [args,check] of [[["list",file],r=>assert.equal(r.sequence,7)],[["open",file,app,formId],r=>assert.equal(r.form.title,"Concurrent change")],[["history",file],r=>assert.equal(r.length,7)],[["export",file,first.revision],r=>assert.deepEqual(r,catalog)],[["validate",a],r=>assert.equal(r.catalog.forms.length,3)]]){
  const out=spawnSync(process.execPath,[cli,...args],{encoding:"utf8",timeout:15000});assert.equal(out.status,0,out.stderr);check(JSON.parse(out.stdout))}
 // Tamper current snapshot without matching digest. All current operations fail closed.
 const db=new DatabaseSync(file);let count;try{
 assert.deepEqual(db.prepare("PRAGMA table_info(form_receipts)").all().map(x=>x.name),["proposal_id","fingerprint","revision","received_at"]);count=db.prepare("SELECT count(*) AS n FROM form_receipts").get().n;assert.equal(count,rec.ok?3:2);
 db.prepare("UPDATE registry_versions SET snapshot=? WHERE sequence=7").run("{}");
 }finally{db.close()}
 assert.throws(()=>reg.list());assert.throws(()=>reg.open(app,formId));assert.throws(()=>reg.receive(stableProposal));assert.throws(()=>reg.publish(bytes,pub.result.revision));
 const ro=new DatabaseSync(file,{readOnly:true});try{assert.equal(ro.prepare("SELECT count(*) AS n FROM form_receipts").get().n,count);assert.equal(ro.prepare("SELECT sequence FROM registry_head").get().sequence,7)}finally{ro.close()}
 assert.equal((await fs.readFile(file)).includes(Buffer.from("synthetic item")),false);
 console.log(JSON.stringify({forms:3,strictSchema:true,canonicalOrder:true,noOp:true,unchangedRevision:true,staleRejected:true,abaRejected:true,recreatedRejected:true,crossRegistryRejected:true,crossProcessReplay:true,competingPublish:"one-winner",publishReceiveRace:rec.ok?"receipt-before-publication":"stale-rejected",history:7,quotaFailClosed:true,tamperFailClosed:true,metadataOnly:true,cli:true}));
}finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150})}
