import assert from "node:assert/strict";import fs from "node:fs/promises";import os from "node:os";import path from "node:path";import {pathToFileURL} from "node:url";import {publish,status} from "./publish.mjs";
const {parseAppManifest:parse,createDynamicAppRegistry}=await import(pathToFileURL(path.resolve(process.argv[2],"app-runtime.js")).href);
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"app-publish-")),filename=path.join(dir,"manifest.json"),opts={filename,parse};const a=JSON.parse(await fs.readFile(new URL("./manifest.example.json",import.meta.url),"utf8")),b=structuredClone(a);b.apps[0].components[0].value="B";const bytes=v=>Buffer.from(JSON.stringify(v));const ra=parse(bytes(a)).revision,rb=parse(bytes(b)).revision;
try{
 assert.equal((await status(opts)).revision,"absent");await assert.rejects(publish({...opts,expected:"absent",candidate:Buffer.from("{bad")}));
 const x=await publish({...opts,expected:"absent",candidate:bytes(a)});assert.equal(x.revision,ra);assert.equal((await createDynamicAppRegistry(filename).read({})).revision,ra);
 await assert.rejects(publish({...opts,expected:"absent",candidate:bytes(b)}),/conflict/);
 const pair=await Promise.allSettled([publish({...opts,expected:ra,candidate:bytes(b)}),publish({...opts,expected:ra,candidate:bytes(b)})]);assert.equal(pair.filter(p=>p.status==="fulfilled").length,1);assert.equal((await status(opts)).revision,rb);
 assert.equal((await createDynamicAppRegistry(filename).read({})).revision,rb);
 const r=await publish({...opts,expected:rb,rollback:ra});assert.equal(r.operation,"rollback");assert.equal((await status(opts)).revision,ra);
 assert.equal((await publish({...opts,expected:ra,candidate:bytes(a)})).state,"unchanged");
 await fs.writeFile(path.join(dir,"history",rb+".json"),bytes(a));await assert.rejects(publish({...opts,expected:ra,rollback:rb}),/integrity/);assert.equal((await status(opts)).revision,ra);
 const journal=await fs.readdir(path.join(dir,"journal"));assert.equal(journal.filter(n=>n.endsWith(".receipt.json")).length,3);assert.equal(journal.filter(n=>n.endsWith(".intent.json")).length,3);console.log("PASS: durable A/B/A, fresh registry, invalid/stale/concurrent rejection, history tamper detection, journal receipts");
}finally{await fs.rm(dir,{recursive:true,force:true})}