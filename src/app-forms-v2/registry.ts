// Generated from tested D6.2/D6.4 JavaScript; runtime validation is canonical. Do not edit.
// @ts-nocheck
// Trusted local operator database. No MCP registration, arbitrary actions or V1 mutations.
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {openSync,closeSync,statSync} from "node:fs";
import {canonical,sha,parseCatalog,buildSnapshot,verifySnapshot,exportCatalog,selectForm,proposalForSnapshot,MAX_BYTES,MAX_VERSIONS,MAX_RECEIPTS} from "./catalog.js";
const DB_SCHEMA=1;
const check=(ok,message)=>{if(!ok)throw Error(message)};
const DDL=`
CREATE TABLE registry_versions(sequence INTEGER PRIMARY KEY, revision TEXT NOT NULL UNIQUE, snapshot TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT;
CREATE TABLE registry_head(id INTEGER PRIMARY KEY CHECK(id=1), sequence INTEGER NOT NULL REFERENCES registry_versions(sequence)) STRICT;
CREATE TABLE form_receipts(proposal_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, revision TEXT NOT NULL, received_at INTEGER NOT NULL) STRICT;
PRAGMA user_version=1;
`;
function connect(filename,readOnly){
 check(statSync(filename).isFile(),"Registry must be an existing file");
 const db=new DatabaseSync(filename,{readOnly});
 try{db.exec("PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON;");if(!readOnly)db.exec("PRAGMA synchronous=FULL;");check(db.prepare("PRAGMA user_version").get().user_version===DB_SCHEMA,"Incompatible registry database");return db}catch(e){db.close();throw e}
}
function transaction(db,write,fn){
 db.exec(write?"BEGIN IMMEDIATE":"BEGIN");
 try{const result=fn();db.exec("COMMIT");return result}catch(e){try{db.exec("ROLLBACK")}catch{}throw e}
}
function using(filename,write,fn){const db=connect(filename,!write);try{return transaction(db,write,()=>fn(db))}finally{db.close()}}
const rowSelect="SELECT v.sequence,v.revision,v.created_at,CASE WHEN length(CAST(v.snapshot AS BLOB))<=? THEN v.snapshot END AS snapshot FROM registry_versions v";
function decode(row){check(row&&typeof row.snapshot==="string","Missing or oversized registry snapshot");const snapshot=verifySnapshot(Buffer.from(row.snapshot),row.revision);check(snapshot.sequence===row.sequence,"Sequence mismatch");return {revision:row.revision,snapshot,createdAt:row.created_at}}
function head(db){
 const value=decode(db.prepare(rowSelect+" JOIN registry_head h ON h.sequence=v.sequence WHERE h.id=1").get(MAX_BYTES));
 const count=db.prepare("SELECT count(*) AS n,max(sequence) AS last FROM registry_versions").get();
 check(count.n===value.snapshot.sequence&&count.last===value.snapshot.sequence&&count.n<=MAX_VERSIONS,"Registry history/head mismatch");
 if(value.snapshot.sequence>1){const prev=db.prepare("SELECT revision FROM registry_versions WHERE sequence=?").get(value.snapshot.sequence-1);check(prev?.revision===value.snapshot.previousRevision,"Broken registry history link")}
 return value;
}
function insert(db,snapshot){const encoded=canonical(snapshot),revision=sha(encoded);verifySnapshot(Buffer.from(encoded),revision);db.prepare("INSERT INTO registry_versions VALUES(?,?,?,?)").run(snapshot.sequence,revision,encoded,Date.now());return revision}
export function initializeRegistry(filename,bytes){
 const catalog=parseCatalog(bytes),snapshot=buildSnapshot(catalog,null,randomUUID());
 // Explicit exclusive creation. A failed initialization is not silently adopted/overwritten.
 closeSync(openSync(filename,"wx"));
 const db=new DatabaseSync(filename);
 try{db.exec("PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;");
 return transaction(db,true,()=>{db.exec(DDL);const revision=insert(db,snapshot);db.prepare("INSERT INTO registry_head VALUES(1,1)").run();return {revision,sequence:1,created:true}})}finally{db.close()}
}
export function createRegistry(filename,{receiptQuota=MAX_RECEIPTS,versionQuota=MAX_VERSIONS}={}){
 check(Number.isInteger(receiptQuota)&&receiptQuota>=1&&receiptQuota<=MAX_RECEIPTS&&Number.isInteger(versionQuota)&&versionQuota>=1&&versionQuota<=MAX_VERSIONS,"Invalid quota");
 const read=fn=>using(filename,false,fn),write=fn=>using(filename,true,fn);
 function list(){return read(db=>{const {revision,snapshot}=head(db);return {schema:"mauroprime-form-list-v1",revision,sequence:snapshot.sequence,forms:snapshot.forms.map(({form:f})=>({appId:f.appId,formId:f.formId,title:f.title,revision:f.revision})),writes:false}})}
 function open(appId,formId){return read(db=>{const {revision,snapshot}=head(db);return {schema:"mauroprime-form-open-v2",source:"registry",catalogRevision:revision,form:selectForm(snapshot,appId,formId),writes:false}})}
 function publish(bytes,expectedRevision){
  const catalog=parseCatalog(bytes);
  return write(db=>{const active=head(db);check(active.revision===expectedRevision,"Catalog revision conflict");
   if(canonical(catalog)===canonical(exportCatalog(active.snapshot)))return {revision:active.revision,sequence:active.snapshot.sequence,changed:false};
   check(active.snapshot.sequence<versionQuota,"Version quota reached; explicit operator review required");
   const next=buildSnapshot(catalog,active.snapshot),revision=insert(db,next);
   db.prepare("UPDATE registry_head SET sequence=? WHERE id=1").run(next.sequence);
   check(head(db).revision===revision,"Publication readback mismatch");
   return {revision,sequence:next.sequence,changed:true}
  })
 }
 function receive(raw){
  // Same write transaction as publish: no read/validate/commit race across processes.
  return write(db=>{const active=head(db),p=proposalForSnapshot(raw,active.snapshot),fingerprint=sha(canonical(p));
   const row=db.prepare("SELECT fingerprint,revision,received_at FROM form_receipts WHERE proposal_id=?").get(p.proposalId);
   check(!row||(row.fingerprint===fingerprint&&row.revision===p.revision),"Proposal ID conflict");
   const receivedAt=row?.received_at??Date.now();
   if(!row){check(db.prepare("SELECT count(*) AS n FROM form_receipts").get().n<receiptQuota,"Receipt quota reached; explicit operator review required");db.prepare("INSERT INTO form_receipts VALUES(?,?,?,?)").run(p.proposalId,fingerprint,p.revision,receivedAt)}
   return {schema:"mauroprime-form-receipt-v2",proposalId:p.proposalId,revision:p.revision,fingerprint,receivedAt:new Date(receivedAt).toISOString(),duplicate:!!row,executionAuthorized:false,executed:false,receiptStored:true}
  })
 }
 function history(){
  return read(db=>{const active=head(db),rows=db.prepare(rowSelect+" ORDER BY sequence LIMIT ?").all(MAX_BYTES,MAX_VERSIONS+1);check(rows.length===active.snapshot.sequence,"Registry history count mismatch");
   let previous=null;return rows.map(row=>{const value=decode(row),s=value.snapshot;
    if(previous){check(s.registryId===previous.snapshot.registryId&&s.sequence===previous.snapshot.sequence+1&&s.previousRevision===previous.revision,"Registry lineage mismatch");check(canonical(exportCatalog(s))!==canonical(exportCatalog(previous.snapshot)),"Unexpected no-op version");check(canonical(buildSnapshot(exportCatalog(s),previous.snapshot))===canonical(s),"Form generation lineage mismatch")}
    else{check(s.sequence===1&&canonical(buildSnapshot(exportCatalog(s),null,s.registryId))===canonical(s),"Initial snapshot mismatch")}
    previous=value;return {sequence:s.sequence,revision:value.revision,previousRevision:s.previousRevision,createdAt:new Date(value.createdAt).toISOString(),forms:s.forms.length}
   })
  })
 }
 function exportVersion(revision){return read(db=>{const active=head(db);const value=revision===undefined?active:decode(db.prepare(rowSelect+" WHERE v.revision=?").get(MAX_BYTES,revision));check(value.snapshot.registryId===active.snapshot.registryId,"Registry identity mismatch");return exportCatalog(value.snapshot)})}
 return {list,open,publish,receive,history,exportVersion}
}
