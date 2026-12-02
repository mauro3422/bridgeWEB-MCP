// Opt-in admission for cooperating native launchers only. No new sampler or daemon.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {randomUUID,createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
const GiB=1024**3;
export const POLICY=Object.freeze({maxJobs:2,reserveBytes:GiB,jobBytes:640*1024**2,maxAgeMs:360000,maxCommitPercent:85,maxWaiting:16,maxWaitMs:120000});
const priorities=Object.freeze({high:0,normal:1,low:2});
const isPriority=x=>typeof x==="string"&&Object.hasOwn(priorities,x);
const isHash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const validKeys=x=>Array.isArray(x)&&x.length<=2&&x.every(isHash)&&new Set(x).size===x.length;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const sha=x=>createHash("sha256").update(x).digest("hex");
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const validSample=(s,now)=>s?.schemaVersion===1&&s.status==="ready"&&s.advisoryOnly===true&&count(s.physicalTotalBytes)&&s.physicalTotalBytes>0&&count(s.physicalFreeBytes)&&s.physicalFreeBytes<=s.physicalTotalBytes&&count(s.commitPercent)&&s.commitPercent<=100&&Number.isFinite(Date.parse(s.observedAt))&&now-Date.parse(s.observedAt)>=0&&now-Date.parse(s.observedAt)<=POLICY.maxAgeMs;
export function assessNativeAdmission({sample,freeBytes,totalBytes,activeJobs,reservedBytes=activeJobs*POLICY.jobBytes,now=Date.now()}){
 const base={policyVersion:2,status:"deferred",reason:null,activeJobs:count(activeJobs)?activeJobs:null,reserveBytes:POLICY.reserveBytes,jobBytes:POLICY.jobBytes,maxJobs:POLICY.maxJobs};
 const deny=reason=>({...base,reason});
 if(!count(activeJobs)||!count(reservedBytes)||reservedBytes<activeJobs*POLICY.jobBytes||reservedBytes>activeJobs*GiB||!count(freeBytes)||!count(totalBytes)||freeBytes>totalBytes||!validSample(sample,now)||sample.physicalTotalBytes!==totalBytes)return deny("resource-observation-unavailable");
 const availableBytes=Math.min(sample.physicalFreeBytes,freeBytes),requiredBytes=POLICY.reserveBytes+reservedBytes+POLICY.jobBytes;
 Object.assign(base,{availableBytes,requiredBytes,commitPercent:sample.commitPercent,observationAgeMs:now-Date.parse(sample.observedAt)});
 if(sample.commitPercent>=POLICY.maxCommitPercent)return deny("commit-pressure");
 if(activeJobs>=POLICY.maxJobs)return deny("owned-job-capacity");
 if(availableBytes<requiredBytes)return deny("physical-memory-headroom");
 return {...base,status:"admitted"};
}
const exists=p=>{try{fs.lstatSync(p);return true}catch(e){if(e.code==="ENOENT")return false;throw e}};
function regularJson(file,limit){
 const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>limit||s.nlink!==1)throw Error("invalid-admission-record");
 return JSON.parse(fs.readFileSync(file,"utf8"));
}
function exclusiveJson(file,v){
 const fd=fs.openSync(file,"wx",0o600);try{fs.writeFileSync(fd,JSON.stringify(v));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
const bridgeRoot=fs.realpathSync(fileURLToPath(new URL("../",import.meta.url)));
const defaultDir=path.join(bridgeRoot,".mssr","runtime","native-admission-v1");
const defaultSnapshot=path.join(bridgeRoot,"data","runtime-health.json");
export const nativeAdmissionDirectory=defaultDir;
const terminalDir=dir=>dir+"-terminal";
function canonicalReceipt(file,cwd){
 if(typeof file!=="string"||!path.isAbsolute(file))throw Error("absolute-receipt-required");
 const target=path.join(fs.realpathSync(path.dirname(file)),path.basename(file)),rel=path.relative(cwd,target);
 if(!rel||rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel)||!target.endsWith(".json"))throw Error("owner-contained-receipt-required");
 return target;
}
const cleanResult=r=>r?.status==="verified"&&r.cleanup?.processExited===true&&r.cleanup.forced===false&&r.cleanup.exitCode===0&&r.cleanup.signal===null&&r.cleanup.stdioClosed===true&&r.framingFailed===false;
function terminalEvidence(slot,receipt,cwd){
 if(!slot||slot.schema!=="codex-native-admission-slot-v1"||!uuid(slot.runId)||!isHash(slot.ownerSha256)||slot.ownerSha256!==sha(cwd)||!validKeys(slot.taskDigests)||!slot.taskDigests.length||!isHash(slot.receiptPathSha256))throw Error("slot-identity-unverified");
 const target=canonicalReceipt(receipt,cwd);if(sha(target)!==slot.receiptPathSha256||fs.realpathSync(target)!==target)throw Error("receipt-path-mismatch");
 const stat=fs.lstatSync(target);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size<1||stat.size>262144)throw Error("invalid-terminal-receipt");
 const bytes=fs.readFileSync(target),r=JSON.parse(bytes);
 if(r.schema!=="codex-native-reuse-run-v1"||r.profile!==slot.profile||r.ownerSha256!==slot.ownerSha256||r.admission?.runId!==slot.runId||r.admission?.jobBytes!==slot.reservedBytes||!cleanResult(r)||!Array.isArray(r.tasks)||r.tasks.length<1||r.tasks.length>2||r.turnStarts!==r.tasks.length||r.initializeRequests!==1||r.tasks.some(t=>typeof t.taskKey!=="string"||t.receipt?.gatePassed!==true||t.ledger?.coverage!=="full-ledger-reconciled")||JSON.stringify([...new Set(r.tasks.map(t=>sha(t.taskKey)))].sort())!==JSON.stringify(slot.taskDigests))throw Error("terminal-receipt-unverified");
 return {schema:"codex-native-admission-terminal-v1",runId:slot.runId,ownerSha256:slot.ownerSha256,slotSha256:sha(JSON.stringify(slot)),receiptSha256:sha(bytes),receiptPathSha256:slot.receiptPathSha256,status:"verified-clean"};
}
function proofPath(dir,id){return path.join(terminalDir(dir),id+".json")}
function checkProofDir(dir,create=false){const d=terminalDir(dir);if(create)fs.mkdirSync(d,{recursive:true});if(!exists(d)||!fs.lstatSync(d).isDirectory()||fs.realpathSync(d)!==d)throw Error("terminal-proof-directory-unavailable");return d}
// Explicit recovery, never a process-kill or task retry. Only after the owned runner already completed cleanly.
export function reconcileNativeAdmission({cwd,runId,receipt,apply=false,dir=defaultDir}){
 if(!uuid(runId)||typeof apply!=="boolean"||fs.realpathSync(cwd)!==cwd)throw Error("invalid-reconciliation-request");
 const deny=reason=>({runId,status:"held",reason});
 if(!exists(dir))return deny("slot-not-found");
 if(!fs.lstatSync(dir).isDirectory()||fs.realpathSync(dir)!==dir)return deny("admission-state-unavailable");
 const lock=path.join(dir,"lock"),file=path.join(dir,runId+".json");
 if(apply){try{fs.mkdirSync(lock)}catch(e){return deny(e.code==="EEXIST"?"admission-lock-busy":"admission-state-unavailable")}}else if(exists(lock))return deny("admission-lock-busy");
 try{
  if(!exists(file))return deny("slot-not-found");
  const slot=regularJson(file,2048);if(slot.runId!==runId)return deny("slot-identity-unverified");
  let expected;try{expected=terminalEvidence(slot,receipt,cwd)}catch(e){return deny(e.message)}
  const proof=proofPath(dir,runId);if(!exists(proof))return deny("terminal-proof-missing");
  checkProofDir(dir);if(JSON.stringify(regularJson(proof,4096))!==JSON.stringify(expected))return deny("terminal-proof-mismatch");
  if(!apply)return {runId,status:"eligible",receiptSha256:expected.receiptSha256};
  fs.unlinkSync(file); // retain the exact proof for manual reconciliation evidence
  return {runId,status:"released",receiptSha256:expected.receiptSha256};
 }catch{return deny("admission-state-unavailable")}
 finally{if(apply)fs.rmdirSync(lock)}
}
export function createNativeAdmission({cwd,profile,dir=defaultDir,snapshot=defaultSnapshot,free=os.freemem,total=os.totalmem,now=Date.now,taskKeys=[],priority="normal",receiptFile=null,beforeReserve=null}){
 if(profile!=="mssr")throw Error("Admission currently requires MSSR profile");
 if(!isPriority(priority)||!Array.isArray(taskKeys)||taskKeys.length>2||taskKeys.some(x=>typeof x!=="string"||!x.length||x.length>160))throw Error("invalid-admission-task");
 const ownerSha256=sha(cwd),taskDigests=[...new Set(taskKeys.map(sha))].sort();
 const receiptTarget=receiptFile===null?null:canonicalReceipt(receiptFile,cwd);
 const lock=path.join(dir,"lock");let reservation=null,ticket=null;
 const defer=reason=>({policyVersion:2,status:"deferred",reason});
 const conflict=row=>row.ownerSha256===ownerSha256&&taskDigests.length>0&&(!row.taskDigests||row.taskDigests.length===0||row.taskDigests.some(x=>taskDigests.includes(x)));
 const sorted=rows=>rows.slice().sort((a,b)=>priorities[a.priority]-priorities[b.priority]||a.createdAt-b.createdAt||a.runId.localeCompare(b.runId));
 function list(){
  const slots=[],waiting=[],expired=[];
  if(!exists(dir))return {slots,waiting,expired};
  const s=fs.lstatSync(dir);if(!s.isDirectory()||s.isSymbolicLink()||fs.realpathSync(dir)!==dir)throw Error("invalid-admission-directory");
  const files=fs.readdirSync(dir);if(files.length>64)throw Error("admission-directory-limit");
  for(const x of files.filter(x=>x!=="lock")){
   const queued=x.startsWith("queue-"),id=x.slice(queued?6:0,-5);
   if(!x.endsWith(".json")||!uuid(id))throw Error("invalid-admission-record");
   const row=regularJson(path.join(dir,x),2048);
   if(row.runId!==id||row.profile!=="mssr"||!isHash(row.ownerSha256)||row.taskDigests!==undefined&&!validKeys(row.taskDigests))throw Error("invalid-admission-record");
   if(queued){
    if(row.schema!=="codex-native-admission-queue-v1"||!validKeys(row.taskDigests)||!row.taskDigests.length||!isPriority(row.priority)||!count(row.createdAt)||!count(row.expiresAt)||row.expiresAt<=row.createdAt||row.expiresAt-row.createdAt>POLICY.maxWaitMs||row.createdAt>now())throw Error("invalid-admission-queue");
    (row.expiresAt<=now()?expired:waiting).push(row);
   }else{
    if(row.schema!=="codex-native-admission-slot-v1"||![GiB,POLICY.jobBytes].includes(row.reservedBytes))throw Error("invalid-admission-slot");
    slots.push(row);
   }
  }
  return {slots,waiting,expired};
 }
 function evaluate(state){
  try{
   if(state.slots.some(conflict)||state.waiting.some(x=>x.runId!==ticket?.runId&&conflict(x)))return defer("duplicate-owner-task");
   if(ticket&&(!state.waiting.some(x=>x.runId===ticket.runId)||ticket.expiresAt<=now()))return defer("queue-ticket-expired");
   const head=sorted(state.waiting)[0];
   if(head&&head.runId!==ticket?.runId)return {...defer("queue-priority"),waitingJobs:state.waiting.length};
   const r=regularJson(snapshot,2*1024**2);
   const decision=assessNativeAdmission({sample:r.version===1&&Array.isArray(r.snapshots)?r.snapshots.at(-1)?.resources:null,freeBytes:free(),totalBytes:total(),activeJobs:state.slots.length,reservedBytes:state.slots.reduce((sum,row)=>sum+row.reservedBytes,0),now:now()});
   return {...decision,waitingJobs:state.waiting.length};
  }catch{return defer("admission-state-unavailable")}
 }
 function inspect(){
  try{if(exists(lock))return defer("admission-lock-busy");return {...evaluate(list()),advisory:true}}catch{return defer("admission-state-unavailable")}
 }
 function withLock(fn){
  try{fs.mkdirSync(dir,{recursive:true});if(fs.realpathSync(dir)!==dir)return defer("admission-state-unavailable");fs.mkdirSync(lock)}
  catch(e){return defer(e.code==="EEXIST"?"admission-lock-busy":"admission-state-unavailable")}
  try{
   const state=list();
   for(const x of state.expired)fs.unlinkSync(path.join(dir,"queue-"+x.runId+".json"));
   return fn(state);
  }catch{return defer("admission-state-unavailable")}
  finally{fs.rmdirSync(lock)}
 }
 function enqueue(expiresAt){
  if(ticket||reservation||!taskDigests.length)return defer("invalid-queue-request");
  return withLock(state=>{
   if(state.slots.some(conflict)||state.waiting.some(conflict))return defer("duplicate-owner-task");
   if(state.waiting.length>=POLICY.maxWaiting)return defer("queue-capacity");
   const createdAt=now();
   if(expiresAt<=createdAt||expiresAt-createdAt>POLICY.maxWaitMs)return defer("queue-ticket-expired");
   const runId=randomUUID(),row={schema:"codex-native-admission-queue-v1",runId,profile,ownerSha256,taskDigests,priority,createdAt,expiresAt};
   exclusiveJson(path.join(dir,"queue-"+runId+".json"),row);
   ticket=row;return {status:"queued",runId,priority,waitingJobs:state.waiting.length+1};
  });
 }
 function acquire(){
  if(reservation)throw Error("admission-already-reserved");
  return withLock(state=>{
   const decision=evaluate(state);if(decision.status!=="admitted")return decision;
   if(beforeReserve){try{beforeReserve()}catch{return defer("dependency-unverified")}}
   const runId=randomUUID(),file=path.join(dir,runId+".json");
   exclusiveJson(file,{schema:"codex-native-admission-slot-v1",runId,profile,ownerSha256,taskDigests,reservedBytes:POLICY.jobBytes,...(receiptTarget?{receiptPathSha256:sha(receiptTarget)}:{})});
   reservation={runId,file};
   if(ticket){fs.unlinkSync(path.join(dir,"queue-"+ticket.runId+".json"));ticket=null}
   return {...decision,runId};
  });
 }
 async function wait(waitMs,signal){
  if(!Number.isSafeInteger(waitMs)||waitMs<0||waitMs>POLICY.maxWaitMs)throw Error("invalid-admission-wait");
  if(signal?.aborted)return defer("cancelled");
  if(!waitMs)return acquire();
  const start=now(),expiresAt=start+waitMs;
  let last=defer("queue-ticket-expired");
  try{
   while(!signal?.aborted&&now()<expiresAt){
    if(!ticket){last=enqueue(expiresAt);if(last.status!=="queued"&&last.reason!=="admission-lock-busy")return last}
    if(ticket){last=acquire();if(last.status==="admitted")return {...last,priority,waitedMs:now()-start};if(["duplicate-owner-task","queue-ticket-expired","admission-state-unavailable","dependency-unverified"].includes(last.reason))return last}
    try{await delay(Math.min(1000,Math.max(1,expiresAt-now())),undefined,{signal})}catch(e){if(e.name!=="AbortError")throw e}
   }
   return {...defer(signal?.aborted?"cancelled":"queue-timeout"),lastReason:last.reason,waitedMs:now()-start};
  }finally{
   if(ticket){
    // A queued request never owns a model process; if cleanup cannot acquire
    // the mutex, expiration makes this ticket non-executable.
    withLock(state=>{if(state.waiting.some(x=>x.runId===ticket.runId))fs.unlinkSync(path.join(dir,"queue-"+ticket.runId+".json"));return {status:"withdrawn"}});
    ticket=null;
   }
  }
 }
 function retire(result){
  if(receiptTarget)throw Error("receipt-bound-slot-requires-durable-retirement");
  if(!reservation)return {released:false,reason:"no-reservation"};
  const c=result?.cleanup;
  if(result?.status!=="verified"||!c?.processExited||c.forced||c.exitCode!==0||c.signal!==null||!c.stdioClosed||result.framingFailed!==false)return {released:false,reason:"manual-reconciliation-required"};
  // Removing our own exclusive slot is safe without the scan lock: a concurrent
  // admission may count it conservatively or defer on missing read, never undercount an active slot.
  const row=regularJson(reservation.file,2048);
  if(row.runId!==reservation.runId||row.ownerSha256!==sha(cwd))throw Error("admission-slot-identity-mismatch");
  fs.unlinkSync(reservation.file);reservation=null;return {released:true};
 }
 async function retireDurable(result){
  if(!reservation||!receiptTarget||!cleanResult(result))return {released:false,reason:"manual-reconciliation-required"};
  const slot=regularJson(reservation.file,2048),proof=terminalEvidence(slot,receiptTarget,cwd);
  if(slot.runId!==reservation.runId)throw Error("admission-slot-identity-mismatch");
  checkProofDir(dir,true);const proofFile=proofPath(dir,slot.runId);exclusiveJson(proofFile,proof);
  // Seal is durable before removal. A stopped launcher leaves a recoverable slot and proof.
  const end=Date.now()+1500;let r;
  do{r=reconcileNativeAdmission({cwd,runId:slot.runId,receipt:receiptTarget,apply:true,dir});if(r.status==="released"){reservation=null;try{fs.unlinkSync(proofFile)}catch{}return {released:true}}if(r.reason!=="admission-lock-busy")break;await delay(50)}while(Date.now()<end);
  return {released:false,reason:r.reason??"manual-reconciliation-required"};
 }
 return {inspect,acquire,retire,retireDurable,wait,enqueue};
}
