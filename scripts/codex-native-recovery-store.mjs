// Single-use local checkpoint for a cleanly retired, newly owned native thread.
// Advisory evidence, not a boundary against a malicious local filesystem writer.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
const sha=x=>createHash("sha256").update(x).digest("hex");
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
function canonicalTarget(file,cwd){
 if(typeof file!=="string"||!path.isAbsolute(file))throw Error("Absolute recovery checkpoint required");
 const parent=fs.realpathSync(path.dirname(file)),target=path.join(parent,path.basename(file)),rel=path.relative(cwd,target);
 if(!rel||rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel)||!path.basename(target).endsWith(".json"))throw Error("Checkpoint must be inside owner and end in .json");
 return target;
}
function exclusiveWrite(file,value){
 const fd=fs.openSync(file,"wx",0o600);
 try{fs.writeFileSync(fd,JSON.stringify(value,null,2));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function load(file){
 const st=fs.lstatSync(file);
 if(!st.isFile()||st.isSymbolicLink()||st.size<1||st.size>65536||st.nlink!==1)throw Error("Invalid recovery record");
 return JSON.parse(fs.readFileSync(file,"utf8"));
}
function exists(file){try{fs.lstatSync(file);return true}catch(e){if(e.code==="ENOENT")return false;throw e}}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function createNativeRecoveryStore({phase,file,cwd,entry,plan,manifest}){
 if(!["prepare","resume"].includes(phase)||manifest.schema!=="codex-native-same-task-v1"||plan.profile!=="mssr"||plan.fullAccess||!equal(plan.retained,["MSSR"]))throw Error("Recovery requires explicit same-task MSSR mode");
 const target=canonicalTarget(file,cwd),prepareClaim=target+".prepare-claim",resumeClaim=target+".resume-claim";
 const home=path.resolve(process.env.CODEX_HOME||path.join(os.homedir(),".codex")),sqliteHome=path.resolve(process.env.CODEX_SQLITE_HOME||home);
 const identity={ownerSha256:sha(cwd),manifestSha256:sha(JSON.stringify(manifest)),targetSha256:sha(target),homeSha256:sha(home),sqliteHomeSha256:sha(sqliteHome),entrySha256:sha(fs.readFileSync(fs.realpathSync(entry))),entryPathSha256:sha(fs.realpathSync(entry)),planSha256:sha(JSON.stringify(plan.args)),profile:"mssr",model:"gpt-6-luna",access:"workspace-write",taskKey:manifest.tasks[0].taskKey};
 let started=false,prior=null;
 function validate(){
  if(phase==="prepare"){
   if([target,prepareClaim,resumeClaim].some(exists))throw Error("Recovery checkpoint or claim already exists");
  }else{
   if(exists(resumeClaim))throw Error("Recovery already claimed; manual reconciliation required");
   const claim=load(prepareClaim),record=load(target);
   if(claim.schema!=="codex-native-recovery-claim-v1"||claim.phase!=="prepare"||!equal(claim.identity,identity)||record.schema!=="codex-native-recovery-checkpoint-v1"||!equal(record.identity,identity)||record.prepareClaimSha256!==sha(fs.readFileSync(prepareClaim))||record.cleanExit!==true)throw Error("Recovery identity or clean retirement mismatch");
   const cp=record.checkpoint,row=cp?.row,u=row?.usage?.cumulative;
   if(!uuid(row?.threadId)||!uuid(row?.turnId)||row.taskKey!==identity.taskKey||!hash(cp.prefixSha256)||row.receipt?.gatePassed!==true||row.receipt?.nativeThreadId!==row.threadId||row.receipt?.usageCoverage!==true||row.ledger?.coverage!=="full-ledger-reconciled"||!u||!["inputTokens","cachedInputTokens","outputTokens"].every(k=>Number.isSafeInteger(u[k])&&u[k]>=0)||u.inputTokens<=0||u.cachedInputTokens>u.inputTokens)throw Error("Invalid verified recovery checkpoint");
   prior={checkpoint:cp,checkpointSha256:sha(fs.readFileSync(target))};
  }
  return {phase,identity,checkpoint:prior?.checkpoint??null};
 }
 function claim(){
  if(started)throw Error("Recovery phase already started");
  const snapshot=validate();
  exclusiveWrite(phase==="prepare"?prepareClaim:resumeClaim,{schema:"codex-native-recovery-claim-v1",phase,identity,...(prior?{checkpointSha256:prior.checkpointSha256}:{})});
  started=true;
  return snapshot;
 }
 function persist(checkpoint){
  if(!started||phase!=="prepare"||!checkpoint||exists(target))throw Error("Recovery checkpoint not eligible");
  exclusiveWrite(target,{schema:"codex-native-recovery-checkpoint-v1",identity,prepareClaimSha256:sha(fs.readFileSync(prepareClaim)),cleanExit:true,checkpoint});
  return {checkpointSha256:sha(fs.readFileSync(target)),threadId:checkpoint.row.threadId};
 }
 return {validate,claim,persist};
}
