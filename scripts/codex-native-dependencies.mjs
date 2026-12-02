// Finite, explicit cross-owner dependency gate. Receipts are local evidence, not signatures.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {validateNativeReuseManifest} from "./codex-native-reuse-runner.mjs";
import {verifyCapabilityProjection} from "./codex-native-result-projection.mjs";
const sha=b=>createHash("sha256").update(b).digest("hex");
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const exact=(v,k)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===k;
function canonicalOwner(owner){if(typeof owner!=="string"||!path.isAbsolute(owner))throw Error("dependency-owner-invalid");const p=fs.realpathSync(owner);if(!fs.statSync(p).isDirectory())throw Error("dependency-owner-invalid");return p}
function boundedFile(owner,file,limit){
 if(typeof file!=="string"||!path.isAbsolute(file)||!file.endsWith(".json"))throw Error("dependency-path-invalid");
 const p=fs.realpathSync(file),rel=path.relative(owner,p),s=fs.lstatSync(file);
 if(!rel||rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel)||p!==path.resolve(file)||!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size<1||s.size>limit)throw Error("dependency-path-invalid");
 const bytes=fs.readFileSync(p);if(bytes.length!==s.size||bytes.length>limit)throw Error("dependency-file-changed");
 return {path:p,bytes,sha256:sha(bytes),value:JSON.parse(bytes)};
}
export function nativeManifestDigest(manifest,cwd){
 return sha(JSON.stringify(validateNativeReuseManifest({schema:"codex-native-reuse-batch-v1",...manifest},cwd)));
}
export function verifyNativeDependencyReceipt(r,manifest,owner,digest){
 const same=manifest.schema==="codex-native-same-task-v1";
 if(r?.schema!=="codex-native-reuse-run-v1"||r.ownerSha256!==sha(owner)||r.profile!=="mssr"||r.manifestSha256!==digest||r.status!=="verified"||r.recoveryPhase!==undefined||r.historyMode!==(same?"one-new-persistent-thread-two-turns":"new-persistent-threads")||r.access!=="workspace-write"||JSON.stringify(r.providers)!=='["MSSR"]'||r.initializeRequests!==1||r.turnStarts!==2||!Array.isArray(r.tasks)||r.tasks.length!==2||r.failure!==undefined||r.framingFailed!==false||r.cleanup?.processExited!==true||r.cleanup.forced!==false||r.cleanup.exitCode!==0||r.cleanup.signal!==null||r.cleanup.stdioClosed!==true)throw Error("dependency-receipt-unverified");
 if(r.tasks.some((t,i)=>t.taskKey!==manifest.tasks[i].taskKey||!uuid(t.threadId)||!uuid(t.turnId)||t.readiness?.ready!==true||t.readiness.threadId!==t.threadId||t.readiness.serverName!=="MSSR"||t.readiness.toolName!=="mssr_capability_search"||t.ledger?.coverage!=="full-ledger-reconciled"||t.ledger.actionCount!==1||t.receipt?.gatePassed!==true||t.receipt.assertionGate!==true||t.receipt.complete!==true||t.receipt.requiredTool!=="MSSR/mssr_capability_search"||t.receipt.nativeThreadId!==t.threadId||t.receipt.requiredToolCompleted!==1||t.receipt.commandCallsCompleted!==0||t.receipt.expectedResultChecks!==1||t.receipt.resultChecksPassed!==1))throw Error("dependency-task-unverified");
 if(r.tasks[0].turnId===r.tasks[1].turnId||(r.tasks[0].threadId===r.tasks[1].threadId)!==same)throw Error("dependency-thread-unverified");
 if(same&&(r.continuationPreflight?.verified!==true||r.tasks[1].prefix?.verified!==true||!hash(r.continuationPreflight.prefixSha256)||r.continuationPreflight.prefixSha256!==r.tasks[1].prefix.prefixSha256||r.tasks[1].prefix.priorTurnId!==r.tasks[0].turnId))throw Error("dependency-prefix-unverified");
 return r.tasks.map(t=>({taskKeySha256:sha(t.taskKey),threadId:t.threadId,turnId:t.turnId}));
}
export function createNativeDependencies({file,cwd,manifest}){
 const owner=canonicalOwner(cwd),consumerManifestSha256=nativeManifestDigest(manifest,owner);
 if(manifest.profile!=="mssr")throw Error("dependency-profile-unsupported");
 const initial=boundedFile(owner,file,32768),d=initial.value;
 const typed=d?.schema==="codex-native-dependencies-v2";
 if(!exact(d,typed?"bindings,consumerManifestSha256,prerequisites,schema":"consumerManifestSha256,prerequisites,schema")||!["codex-native-dependencies-v1","codex-native-dependencies-v2"].includes(d.schema)||d.consumerManifestSha256!==consumerManifestSha256||!Array.isArray(d.prerequisites)||d.prerequisites.length<1||d.prerequisites.length>4)throw Error("dependency-manifest-invalid");
 const records=d.prerequisites.map(p=>{
  if(!exact(p,"manifest,manifestSha256,owner,receipt,receiptSha256")||!hash(p.manifestSha256)||!hash(p.receiptSha256))throw Error("dependency-prerequisite-invalid");
  const upstream=canonicalOwner(p.owner);if(upstream===owner)throw Error("dependency-owner-must-differ");
  return {...p,owner:upstream};
 });
 if(new Set(records.map(p=>p.receiptSha256)).size!==records.length)throw Error("dependency-duplicate");
 const index=(i,n)=>Number.isInteger(i)&&i>=0&&i<n;
 const bindings=typed?d.bindings:[];
 if(!Array.isArray(bindings)||(typed&&(bindings.length<1||bindings.length>2))||bindings.some(b=>!exact(b,"consumerTaskIndex,matchIndex,prerequisiteIndex,producerTaskIndex")||!index(b.consumerTaskIndex,2)||!index(b.producerTaskIndex,2)||!index(b.prerequisiteIndex,records.length)||!index(b.matchIndex,10))||new Set(bindings.map(b=>b.consumerTaskIndex)).size!==bindings.length)throw Error("dependency-binding-invalid");
 function verify(){
  if(boundedFile(owner,initial.path,32768).sha256!==initial.sha256)throw Error("dependency-manifest-changed");
  const sources=[];
  const prerequisites=records.map(p=>{
   const mf=boundedFile(p.owner,p.manifest,16384),rc=boundedFile(p.owner,p.receipt,262144);
   if(mf.sha256!==p.manifestSha256||rc.sha256!==p.receiptSha256)throw Error("dependency-bytes-changed");
   const source=validateNativeReuseManifest(mf.value,p.owner);
   if(source.profile!=="mssr")throw Error("dependency-profile-unsupported");
   const digest=nativeManifestDigest(source,p.owner),tasks=verifyNativeDependencyReceipt(rc.value,source,p.owner,digest);
   sources.push({manifest:source,receipt:rc.value});
   return {ownerSha256:sha(p.owner),manifestSha256:digest,receiptSha256:rc.sha256,tasks};
  });
  const results=bindings.map(b=>{
   const s=sources[b.prerequisiteIndex],row=s.receipt.tasks[b.producerTaskIndex],projection=verifyCapabilityProjection(row.resultProjection,s.manifest.tasks[b.producerTaskIndex]);
   const match=projection.matches[b.matchIndex];
   if(!match||match.name!==manifest.tasks[b.consumerTaskIndex].query)throw Error("dependency-binding-mismatch");
   return {...b,name:match.name,kind:match.kind,projectionSha256:row.resultProjection.sha256,sourceReceiptSha256:prerequisites[b.prerequisiteIndex].receiptSha256};
  });
  return {schema:typed?"codex-native-dependency-evidence-v2":"codex-native-dependency-evidence-v1",status:"verified",manifestSha256:initial.sha256,consumerManifestSha256,prerequisites,...(typed?{bindings:results}:{})};
 }
 return {verify};
}
