import assert from "node:assert/strict";import fs from "node:fs/promises";import os from "node:os";import path from "node:path";import {randomUUID} from "node:crypto";import {DatabaseSync} from "node:sqlite";
import {initializeRegistry,createRegistry} from "./registry.mjs";import {backupRegistry,verifyBackup,recoverRegistry} from "./backup.mjs";import {parseCatalog,canonical} from "./catalog.mjs";import {createSession} from "../forms/contract.mjs";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"d65-registry-backup-")),db=path.join(dir,"source.sqlite"),bundle=path.join(dir,"backup"),restored=path.join(dir,"recovered.sqlite"),bytes=await fs.readFile(new URL("./catalog.example.json",import.meta.url));
const proposal=f=>{const s=createSession(f,{idFactory:randomUUID});for(const x of f.fields)if(x.kind==="text"&&x.required&&!x.initial.trim())s.edit(x.id,"synthetic");return s.review().proposal};
try{
 initializeRegistry(db,bytes);const registry=createRegistry(db),p=proposal(registry.open("auro3d-demo","print-quote").form);registry.receive(p);
 const modified=parseCatalog(bytes);modified.forms[0].title="Backup revision";registry.publish(Buffer.from(canonical(modified)),registry.list().revision);
 const snapshot=await backupRegistry(db,bundle);assert.equal(snapshot.versions,2);assert.equal(snapshot.receipts,1);assert.equal((await verifyBackup(bundle,snapshot.databaseSha256)).receipt.headRevision,registry.list().revision);
 await assert.rejects(backupRegistry(db,bundle),/EEXIST/);await assert.rejects(verifyBackup(bundle,"0".repeat(64)),/digest/);
 const current=registry.open("auro3d-demo","print-quote").form,post=proposal(current);registry.receive(post);assert.equal(registry.list().sequence,2);
 const recovery=await recoverRegistry(bundle,snapshot.databaseSha256,restored);assert.equal(recovery.knownReceipts,1);assert.equal(recovery.activationRequired,true);assert.equal(recovery.oldProposalsInvalid,true);const reg=createRegistry(restored);assert.equal(reg.list().sequence,1);
 assert.notEqual(reg.open("auro3d-demo","print-quote").form.revision,current.revision);assert.throws(()=>reg.receive(post),/Stale/);assert.throws(()=>reg.receive(p),/Stale/);
 const next=proposal(reg.open("auro3d-demo","print-quote").form);assert.throws(()=>reg.receive({...next,proposalId:p.proposalId}),/ID conflict/);assert.equal(reg.receive(next).executed,false);
 await assert.rejects(recoverRegistry(bundle,snapshot.databaseSha256,db),/EEXIST/);assert.equal(registry.list().sequence,2);
 const source=new DatabaseSync(db,{readOnly:true});try{assert.equal(source.prepare("SELECT count(*) AS n FROM form_receipts").get().n,2)}finally{source.close()}
 // Alter the receipt, and then the database: both must be rejected.
 const receiptPath=path.join(bundle,"receipt.json"),original=await fs.readFile(receiptPath,"utf8");await fs.writeFile(receiptPath,JSON.stringify({...snapshot,receipts:0}));await assert.rejects(verifyBackup(bundle,snapshot.databaseSha256),/receipt mismatch/);await fs.writeFile(receiptPath,original);
 const corrupt=new DatabaseSync(path.join(bundle,"registry.sqlite"));try{corrupt.prepare("UPDATE registry_versions SET snapshot=? WHERE sequence=2").run("{}")}finally{corrupt.close()}
 await assert.rejects(verifyBackup(bundle,snapshot.databaseSha256),/digest mismatch/);
 console.log("PASS SQLite backup/verify, immutable source, exclusive recovery, new registry identity, retained receipt conflicts, old proposals rejected, tamper rejected");
}finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150})}
