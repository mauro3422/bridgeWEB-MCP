// Operator-only snapshot and recovery. Never replace or restore an active DB in place.
import {DatabaseSync,backup} from "node:sqlite";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {createRegistry,initializeRegistry} from "./registry.mjs";
import {canonical,MAX_RECEIPTS} from "./catalog.mjs";
const MAX_DB=32*1024*1024,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,REV=/^[a-f0-9]{64}$/;
const check=(ok,message)=>{if(!ok)throw Error(message)};
async function hashFile(filename,max=MAX_DB){
 const h=await fs.open(filename,"r");try{const st=await h.stat();check(st.isFile()&&st.size>0&&st.size<=max,"Invalid file size");const bytes=Buffer.alloc(st.size);let offset=0;while(offset<bytes.length){const r=await h.read(bytes,offset,bytes.length-offset,offset);check(r.bytesRead>0,"Truncated file");offset+=r.bytesRead}check((await h.stat()).size===st.size,"File size changed");return createHash("sha256").update(bytes).digest("hex")}finally{await h.close()}
}
function inspect(filename){
 const reg=createRegistry(filename),history=reg.history(),head=reg.list(),catalog=reg.exportVersion(head.revision);
 const db=new DatabaseSync(filename,{readOnly:true});
 try{
  const integrity=db.prepare("PRAGMA integrity_check(1)").get();check(integrity.integrity_check==="ok","SQLite integrity failure");
  check(db.prepare("PRAGMA foreign_key_check").all().length===0,"Foreign key failure");
  const receipts=db.prepare("SELECT proposal_id,fingerprint,revision,received_at FROM form_receipts ORDER BY proposal_id LIMIT ?").all(MAX_RECEIPTS+1);
  check(receipts.length<=MAX_RECEIPTS&&receipts.every(r=>UUID.test(r.proposal_id)&&REV.test(r.fingerprint)&&REV.test(r.revision)&&Number.isSafeInteger(r.received_at)&&r.received_at>0&&r.received_at<=8640000000000000),"Invalid receipt inventory");
  return {head,history,catalog,receipts,receiptSha256:createHash("sha256").update(canonical(receipts)).digest("hex")}
 }finally{db.close()}
}
const receiptFor=(hash,info)=>({schema:"mauroprime-form-registry-backup-v1",databaseSha256:hash,headRevision:info.head.revision,versions:info.history.length,receipts:info.receipts.length,receiptSha256:info.receiptSha256});
export async function backupRegistry(source,bundle){
 // Destination directory is exclusive; partial/incomplete bundles are never accepted.
 const st=await fs.stat(source);check(st.isFile()&&st.size<=MAX_DB,"Source size limit");
 const src=new DatabaseSync(source,{readOnly:true});try{
  check(src.prepare("PRAGMA user_version").get().user_version===1,"Wrong DB schema");
  await fs.mkdir(bundle);const target=path.join(bundle,"registry.sqlite");
  await backup(src,target);
  const hash=await hashFile(target),info=inspect(target),receipt=receiptFor(hash,info);
  await fs.writeFile(path.join(bundle,"receipt.json"),JSON.stringify(receipt,null,2)+"\n",{flag:"wx"});
  return receipt
 }finally{src.close()}
}
export async function verifyBackup(bundle,expectedSha256){
 check(typeof expectedSha256==="string"&&REV.test(expectedSha256),"Expected backup SHA required");
 const target=path.join(bundle,"registry.sqlite"),hash=await hashFile(target);check(hash===expectedSha256,"Backup digest mismatch");
 const receiptPath=path.join(bundle,"receipt.json"),st=await fs.stat(receiptPath);check(st.isFile()&&st.size<=8192,"Receipt limit");
 const receipt=JSON.parse(await fs.readFile(receiptPath,"utf8")),info=inspect(target);
 check(canonical(receipt)===canonical(receiptFor(hash,info)),"Backup receipt mismatch");
 check(await hashFile(target)===hash,"Backup changed during verification");return {receipt,info}
}
export async function recoverRegistry(bundle,expectedSha256,newFilename){
 const {receipt,info}=await verifyBackup(bundle,expectedSha256);
 // Reissue every form under a new registry UUID. Old proposals cannot become current.
 // Preserve known receipt IDs/fingerprints as conflict evidence. No old history is discarded from backup.
 const init=initializeRegistry(newFilename,Buffer.from(canonical(info.catalog)));
 const db=new DatabaseSync(newFilename);
 try{db.exec("PRAGMA synchronous=FULL; BEGIN IMMEDIATE");try{const insert=db.prepare("INSERT INTO form_receipts VALUES(?,?,?,?)");for(const row of info.receipts)insert.run(row.proposal_id,row.fingerprint,row.revision,row.received_at);db.exec("COMMIT")}catch(e){db.exec("ROLLBACK");throw e}}finally{db.close()}
 const restored=inspect(newFilename);check(restored.head.revision===init.revision&&restored.receiptSha256===info.receiptSha256&&canonical(restored.catalog)===canonical(info.catalog),"Recovery readback mismatch");
 check(restored.head.forms.every(f=>!info.head.forms.some(x=>x.revision===f.revision)),"Recovered form revision reused");
 return {schema:"mauroprime-form-registry-recovery-v1",sourceSha256:receipt.databaseSha256,sourceRevision:receipt.headRevision,recoveredRevision:init.revision,knownReceipts:restored.receipts.length,recoveredDatabaseSha256:await hashFile(newFilename),activationRequired:true,oldProposalsInvalid:true}
}
