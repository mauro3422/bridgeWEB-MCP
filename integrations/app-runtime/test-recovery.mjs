import assert from "node:assert/strict";import fs from "node:fs/promises";import os from "node:os";import path from "node:path";import {randomUUID} from "node:crypto";import {pathToFileURL} from "node:url";import {publish,reconcile} from "./publish.mjs";
const dist=path.resolve(process.argv[2]),bytes=v=>Buffer.from(JSON.stringify(v)),temp=await fs.mkdtemp(path.join(os.tmpdir(),"runtime-d5-"));
try{for(const version of ["v1","v2"]){
 const mod=await import(pathToFileURL(path.join(dist,version==="v1"?"app-runtime.js":"app-runtime-v2.js")).href),parse=mod.parseAppManifest,registry=version==="v1"?mod.createDynamicAppRegistry:mod.createDynamicAppRegistryV2;
 const dir=path.join(temp,version),filename=path.join(dir,"manifest.json"),pointer=path.join(dir,"last-good.json"),opts={filename,parse};await fs.mkdir(dir,{recursive:true});
 const a=JSON.parse(await fs.readFile(new URL(version==="v1"?"./manifest.example.json":"./d4/manifest.example.json",import.meta.url))),b=structuredClone(a),c=structuredClone(a);
 b.apps[0].components[0].value="B";c.apps[0].components[0].value="C";const ra=parse(bytes(a)).revision,rb=parse(bytes(b)).revision,rc=parse(bytes(c)).revision;
 const first=await publish({...opts,expected:"absent",candidate:bytes(a)});assert.equal(JSON.parse(await fs.readFile(pointer)).revision,ra);
 const second=await publish({...opts,expected:ra,candidate:bytes(b)});assert.equal((await registry(filename).read({})).revision,rb);
 await fs.writeFile(filename,"{broken");let read=await registry(filename).read({});assert.equal(read.revision,rb);assert.equal(read.status,"invalid");assert.equal(read.source,"local");assert.equal(await fs.readFile(filename,"utf8"),"{broken");
 await fs.unlink(filename);read=await registry(filename).read({});assert.equal(read.revision,rb);assert.equal(read.status,"missing");await assert.rejects(fs.access(filename));
 // A corrupt history file must not be served on a cold registry.
 const history=path.join(dir,"history",rb+".json");await fs.writeFile(history,bytes(a));read=await registry(filename).read({});assert.equal(read.source,"builtin");assert.notEqual(read.revision,rb);await fs.writeFile(history,bytes(b));
 // A receipt with a mismatching intent must not be trusted.
 const receipt=path.join(dir,"journal",second.id+".receipt.json"),saved=await fs.readFile(receipt);await fs.writeFile(receipt,bytes({...second,previous:"absent"}));assert.equal((await registry(filename).read({})).source,"builtin");await fs.writeFile(receipt,saved);
 // Reconstruct crash after atomic active swap but before receipt and pointer.
 await fs.writeFile(filename,bytes(c));await fs.writeFile(path.join(dir,"history",rc+".json"),bytes(c));
 const id=randomUUID(),intent={schema:"mauroprime-app-publication-v1",id,previous:rb,revision:rc,operation:"publish",createdAt:new Date().toISOString()};
 await fs.writeFile(path.join(dir,"journal",id+".intent.json"),bytes(intent));
 await assert.rejects(reconcile({...opts,expected:rc,publicationId:id}),/ENOENT/);
 await assert.rejects(reconcile({...opts,expected:rb,publicationId:id,allowIntentOnly:true}),/conflict/);
 const fixed=await reconcile({...opts,expected:rc,publicationId:id,allowIntentOnly:true});assert.equal(fixed.reconciledReceipt,true);assert.deepEqual(await fs.readFile(filename),bytes(c));
 // Interrupted after receipt but before pointer: explicit adoption.
 await fs.unlink(pointer);await reconcile({...opts,expected:rc,publicationId:id});assert.equal(JSON.parse(await fs.readFile(pointer)).revision,rc);
 await fs.writeFile(filename,"invalid");assert.equal((await registry(filename).read({})).revision,rc);
 // Never clear an existing lock, even if a caller claims it is stale.
 const lock=path.join(dir,"publish.lock");await fs.writeFile(lock,"existing");await assert.rejects(reconcile({...opts,expected:rc,publicationId:id}),/EEXIST/);assert.equal(await fs.readFile(lock,"utf8"),"existing");await fs.unlink(lock);
 console.log("PASS "+version+": cold invalid/missing recovery, tamper rejection, intent-only reconciliation, receipt adoption, active bytes preserved and lock protection");
}}finally{await fs.rm(temp,{recursive:true,force:true})}
