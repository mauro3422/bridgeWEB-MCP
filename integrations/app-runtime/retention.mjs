import fs from "node:fs/promises";
import path from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
import {auditHistory} from "./audit-history.mjs";

const sha=b=>createHash("sha256").update(b).digest("hex"), encode=v=>Buffer.from(JSON.stringify(v));
const hex=/^[a-f0-9]{64}$/,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const relative=/^(?:history\/[a-f0-9]{64}\.json|journal\/[a-f0-9-]{36}\.(?:intent|receipt)\.json)$/;
const MAX_META=4*1024*1024,MAX_FILE=128*1024;
const fail=m=>{throw Error(m)};
const equal=(a,b,m)=>{if(a!==b)fail(m)};
const missing=e=>e.code==="ENOENT";
async function exists(p){try{return await fs.lstat(p)}catch(e){if(missing(e))return null;throw e}}
async function directory(p,create=false){if(create){try{await fs.mkdir(p)}catch(e){if(e.code!=="EEXIST")throw e}}const st=await fs.lstat(p);if(!st.isDirectory()||st.isSymbolicLink())fail("Unsafe directory: "+path.basename(p))}
async function read(p,max=MAX_FILE){const st=await fs.lstat(p);if(!st.isFile()||st.isSymbolicLink()||st.size>max)fail("Unsafe/oversize file: "+path.basename(p));const h=await fs.open(p,"r");try{const b=Buffer.alloc(Math.min(max+1,st.size+1));let n=0;while(n<b.length){const r=await h.read(b,n,b.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead}if(n!==st.size)fail("File changed during read");return b.subarray(0,n)}finally{await h.close()}}
async function exact(p,e){const b=await read(p);equal(b.length,e.bytes,"File length mismatch: "+e.file);equal(sha(b),e.sha256,"File hash mismatch: "+e.file);return b}
async function optionalExact(p,e){try{return await exact(p,e)}catch(err){if(missing(err))return null;throw err}}
// Stage outside the active journal/history, fsync, then use exclusive hard-link publication.
// A crash leaves at most a scratch file in quarantine; no overwrite of existing evidence.
async function exclusive(p,b,scratch){const tmp=path.join(scratch,"."+randomUUID()+".tmp");let h;try{h=await fs.open(tmp,"wx",0o600);await h.writeFile(b);await h.sync();await h.close();h=null;await fs.link(tmp,p);const got=await read(p,Math.max(MAX_FILE,b.length));equal(sha(got),sha(b),"Exclusive write readback mismatch")}finally{if(h)await h.close();try{await fs.unlink(tmp)}catch(e){if(!missing(e))throw e}}}
async function meta(p){const bytes=await read(p,MAX_META);return {bytes,value:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))}}
function validatePlan(plan,filename){if(!plan||plan.schema!=="mauroprime-app-retention-plan-v1"||!hex.test(plan.planSha256)||plan.blocked||!Array.isArray(plan.files)||!Array.isArray(plan.candidates)||plan.files.length>4098||plan.candidates.length>4096||!plan.candidates.length)fail("Invalid/non-actionable retention plan");
 const {planSha256,...body}=plan;equal(sha(encode(body)),planSha256,"Plan integrity mismatch");
 const allowed=new Set([path.basename(filename),"last-good.json"]),files=new Map();
 for(const e of plan.files){if(!e||typeof e.file!=="string"||(!allowed.has(e.file)&&!relative.test(e.file))||!hex.test(e.sha256)||!Number.isSafeInteger(e.bytes)||e.bytes<0||e.bytes>MAX_FILE||files.has(e.file))fail("Invalid plan file");files.set(e.file,e)}
 const removed=new Set();for(const e of plan.candidates){if(!relative.test(e.file)||removed.has(e.file)||JSON.stringify(files.get(e.file))!==JSON.stringify(e))fail("Invalid archive candidate");removed.add(e.file)}
 return {files,removed}}
const fileAt=(base,e)=>path.join(base,...e.file.split("/"));
async function roots(filename){const dir=path.dirname(filename);await directory(dir);await directory(path.join(dir,"history"));await directory(path.join(dir,"journal"));const archive=path.join(dir,"retention-archive");await directory(archive,true);return {dir,archive,lock:path.join(dir,"publish.lock"),pending:path.join(dir,"retention-pending.json")}}
async function withLock(filename,operation,fn){const r=await roots(filename),token=encode({pid:process.pid,startedAt:new Date().toISOString(),operation,nonce:randomUUID()}),h=await fs.open(r.lock,"wx",0o600);
 try{await h.writeFile(token);await h.sync();return await fn(r,token)}finally{await h.close();const b=await read(r.lock,4096);equal(sha(b),sha(token),"Lock changed; operator review required");await fs.unlink(r.lock)}}
async function noPending(r){if(await exists(r.pending))fail("Retention recovery pending; explicit review required")}
async function readAudit(args,lock,pending){return auditHistory({...args,ownedLock:lock,ownedPending:pending})}
async function bundle(r,id,create=false){if(!uuid.test(id))fail("Invalid archive ID");const base=path.join(r.archive,id);await directory(base,create);for(const f of ["history","journal"])await directory(path.join(base,f),create);return base}
async function manifest(r,id,filename,expected){const base=await bundle(r,id),m=await meta(path.join(base,"manifest.json"));equal(sha(m.bytes),expected,"Archive manifest hash mismatch");const v=m.value;if(v.schema!=="mauroprime-app-retention-archive-v1"||v.id!==id||v.filename!==path.basename(filename))fail("Archive manifest identity mismatch");const validated=validatePlan(v.plan,filename);return {base,plan:v.plan,...validated}}
async function begin(r,base,id,operation,manifestSha256){const marker=encode({schema:"mauroprime-app-retention-pending-v1",id,operation,manifestSha256});await exclusive(r.pending,marker,base);return marker}
async function clear(r,marker){equal(sha(await read(r.pending,4096)),sha(marker),"Pending marker changed");await fs.unlink(r.pending)}
async function inventory(r,files,removed,{allowMissing=false,expectRemoved=false}={}){
 const actual=new Set([...[...await fs.readdir(path.join(r.dir,"history"))].map(n=>"history/"+n),...[...await fs.readdir(path.join(r.dir,"journal"))].map(n=>"journal/"+n)]);
 for(const rel of actual)if(!files.has(rel))fail("Unexpected active evidence: "+rel);
 for(const e of files.values()){
  const b=await optionalExact(fileAt(r.dir,e),e);
  if(removed.has(e.file)){if(expectRemoved&&b)fail("Candidate still active: "+e.file);if(!allowMissing&&!expectRemoved&&!b)fail("Candidate missing: "+e.file)}
  else if(!b)fail("Protected evidence missing: "+e.file);
 }
}
async function ensureArchive(base,plan){for(const e of plan.candidates)await exact(fileAt(base,e),e)}
async function verifyRestored(args,token,marker,plan){const post=await readAudit({...args,asOf:plan.asOf},token,marker);equal(post.planSha256,plan.planSha256,"Restored inventory differs from original plan");return post}
async function receipt(base,name,value){const p=path.join(base,name),b=encode(value);await exclusive(p,b,base);return {...value,receiptSha256:sha(b)}}
export async function quarantine(args){
 if(!hex.test(args.expectedPlanSha256))fail("Explicit reviewed plan SHA-256 required");
 return withLock(args.filename,"retention-quarantine",async(r,token)=>{
  await noPending(r);const plan=await readAudit(args,token);equal(plan.planSha256,args.expectedPlanSha256,"Retention plan conflict");if(plan.blocked)fail("Retention plan blocked");if(!plan.candidates.length)return {state:"unchanged",files:0,planSha256:plan.planSha256};
  const {files,removed}=validatePlan(plan,args.filename);await inventory(r,files,removed);
  const id=randomUUID(),base=await bundle(r,id,true),m=encode({schema:"mauroprime-app-retention-archive-v1",id,filename:path.basename(args.filename),plan});await exclusive(path.join(base,"manifest.json"),m,base);const manifestSha256=sha(m),marker=await begin(r,base,id,"quarantine",manifestSha256);
  // Before removal every candidate has an independent, byte-exact durable copy.
  for(const e of plan.candidates)await exclusive(fileAt(base,e),await exact(fileAt(r.dir,e),e),base);
  await ensureArchive(base,plan);await inventory(r,files,removed);await args.testHook?.("copies-verified",{id,base});
  for(const e of plan.candidates){await exact(fileAt(r.dir,e),e);await exact(fileAt(base,e),e);await fs.unlink(fileAt(r.dir,e));await args.testHook?.("candidate-removed",{id,file:e.file,base})}
  await inventory(r,files,removed,{expectRemoved:true});const post=await readAudit(args,token,marker);
  if(post.blocked||post.active!==plan.active||JSON.stringify(post.pointer)!==JSON.stringify(plan.pointer))fail("Post-quarantine audit failed");
  const expectedFiles=plan.files.filter(e=>!removed.has(e.file));equal(JSON.stringify(post.files),JSON.stringify(expectedFiles),"Post-quarantine evidence differs");
  const result=await receipt(base,"quarantine.receipt.json",{schema:"mauroprime-app-retention-receipt-v1",id,state:"quarantined",manifestSha256,planSha256:plan.planSha256,postPlanSha256:post.planSha256,files:plan.candidates.length,bytes:plan.candidateBytes,verifiedAt:new Date().toISOString()});
  await clear(r,marker);return result;
 });
}
export async function restore(args){
 if(!uuid.test(args.id)||!hex.test(args.expectedReceiptSha256))fail("Explicit archive ID and quarantine receipt SHA-256 required");
 return withLock(args.filename,"retention-restore",async(r,token)=>{
  await noPending(r);const base=await bundle(r,args.id),q=await meta(path.join(base,"quarantine.receipt.json"));equal(sha(q.bytes),args.expectedReceiptSha256,"Quarantine receipt conflict");const v=q.value;
  if(v.schema!=="mauroprime-app-retention-receipt-v1"||v.id!==args.id||v.state!=="quarantined"||!hex.test(v.manifestSha256)||!hex.test(v.postPlanSha256))fail("Invalid quarantine receipt");
  if(await exists(path.join(base,"restore.receipt.json")))fail("Archive already restored");
  const {plan,files,removed}=await manifest(r,args.id,args.filename,v.manifestSha256);equal(plan.planSha256,v.planSha256,"Receipt plan mismatch");await ensureArchive(base,plan);await inventory(r,files,removed,{expectRemoved:true});
  const current=await readAudit({...args,asOf:plan.asOf},token);equal(current.planSha256,v.postPlanSha256,"Current history differs from quarantine receipt; review required");
  const marker=await begin(r,base,args.id,"restore",v.manifestSha256);
  for(const e of plan.candidates){await exclusive(fileAt(r.dir,e),await exact(fileAt(base,e),e),base);await args.testHook?.("candidate-restored",{id:args.id,file:e.file,base})}
  await verifyRestored(args,token,marker,plan);const result=await receipt(base,"restore.receipt.json",{schema:"mauroprime-app-retention-receipt-v1",id:args.id,state:"restored",manifestSha256:v.manifestSha256,planSha256:plan.planSha256,files:plan.candidates.length,verifiedAt:new Date().toISOString()});await clear(r,marker);return result;
 });
}
// Explicit recovery always rolls back to the pre-quarantine inventory. Never clears a stale lock.
export async function recover(args){
 if(!hex.test(args.expectedMarkerSha256))fail("Explicit pending marker SHA-256 required");
 return withLock(args.filename,"retention-recover",async(r,token)=>{
  const p=await meta(r.pending);equal(sha(p.bytes),args.expectedMarkerSha256,"Pending marker conflict");const v=p.value;
  if(v.schema!=="mauroprime-app-retention-pending-v1"||!uuid.test(v.id)||!["quarantine","restore"].includes(v.operation)||!hex.test(v.manifestSha256))fail("Invalid pending marker");
  const {base,plan,files,removed}=await manifest(r,v.id,args.filename,v.manifestSha256);await inventory(r,files,removed,{allowMissing:true});
  const needed=[];for(const e of plan.candidates){const src=await optionalExact(fileAt(r.dir,e),e),copy=await optionalExact(fileAt(base,e),e);if(!src&&!copy)fail("Neither active nor archived evidence exists: "+e.file);if(!src)needed.push(e)}
  for(const e of needed)await exclusive(fileAt(r.dir,e),await exact(fileAt(base,e),e),base);
  await verifyRestored(args,token,p.bytes,plan);const result=await receipt(base,"recovery-"+randomUUID()+".receipt.json",{schema:"mauroprime-app-retention-receipt-v1",id:v.id,state:"recovered",interrupted:v.operation,manifestSha256:v.manifestSha256,planSha256:plan.planSha256,restoredFiles:needed.length,verifiedAt:new Date().toISOString()});await clear(r,p.bytes);return result;
 });
}
async function main(){
 const [dist,version,command,expected,arg]=process.argv.slice(2);
 if(!dist||!["v1","v2"].includes(version)||!["quarantine","restore","recover"].includes(command)||!hex.test(expected??""))fail("Usage: node retention.mjs <dist> <v1|v2> quarantine <planSha256> <ISO as-of> | restore <receiptSha256> <archiveId> | recover <markerSha256>");
 const imp=f=>import(pathToFileURL(path.resolve(dist,f)).href),{parseAppManifest:parse}=await imp(version==="v1"?"app-runtime.js":"app-runtime-v2.js"),schemas=await imp("app-runtime-recovery.js");
 const filename=path.resolve(process.env[version==="v1"?"BRIDGE_APP_RUNTIME_MANIFEST":"BRIDGE_APP_RUNTIME_V2_MANIFEST"]||path.join(process.cwd(),".mssr","runtime",version==="v1"?"app-runtime":"app-runtime-v2","manifest.json"));
 const args={filename,parse,schemas};console.log(JSON.stringify(await (command==="quarantine"?quarantine({...args,asOf:arg,expectedPlanSha256:expected}):command==="restore"?restore({...args,id:arg,expectedReceiptSha256:expected}):recover({...args,expectedMarkerSha256:expected})),null,2));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1});
