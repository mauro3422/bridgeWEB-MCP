// Explicit finite sequential dispatch. The native launcher remains the sole job/admission owner.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {spawn} from "node:child_process";
import {nativeManifestDigest,createNativeDependencies,verifyNativeDependencyReceipt} from "./codex-native-dependencies.mjs";
import {validateNativeReuseManifest} from "./codex-native-reuse-runner.mjs";
import {verifyCapabilityProjection} from "./codex-native-result-projection.mjs";
const sha=b=>createHash("sha256").update(b).digest("hex"),key=s=>typeof s==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{1,119}$/.test(s),fileKey=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9_-]{1,39}$/.test(s);
const exact=(v,k)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===k;
const exists=p=>{try{fs.lstatSync(p);return true}catch(e){if(e.code==="ENOENT")return false;throw e}};
const idx=(v,n)=>Number.isInteger(v)&&v>=0&&v<n;
const contained=(a,b)=>{const r=path.relative(a,b);return !!r&&r!==".."&&!r.startsWith(".."+path.sep)&&!path.isAbsolute(r)};
function owner(s){if(typeof s!=="string"||!path.isAbsolute(s)||fs.realpathSync(s)!==path.resolve(s)||!fs.statSync(s).isDirectory())throw Error("dispatch-owner-invalid");return path.resolve(s)}
function read(file,max=262144){if(typeof file!=="string"||!path.isAbsolute(file)||fs.realpathSync(file)!==path.resolve(file))throw Error("dispatch-file-invalid");const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size<1||s.size>max)throw Error("dispatch-file-invalid");const b=fs.readFileSync(file);if(b.length!==s.size||b.length>max)throw Error("dispatch-file-changed");return {value:JSON.parse(b),sha256:sha(b)}}
function write(file,v){const fd=fs.openSync(file,"wx",0o600);try{fs.writeFileSync(fd,JSON.stringify(v,null,2));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
export function planNativeDispatch(v){
 if(!exact(v,"jobs,runKey,schema")||v.schema!=="codex-native-dispatch-v1"||!fileKey(v.runKey)||!Array.isArray(v.jobs)||v.jobs.length<1||v.jobs.length>4)throw Error("dispatch-plan-invalid");
 const jobs=v.jobs.map(j=>{
  if(!exact(j,"id,owner,priority,tasks")||!fileKey(j.id)||!["high","normal","low"].includes(j.priority)||!Array.isArray(j.tasks)||j.tasks.length!==2)throw Error("dispatch-job-invalid");
  const cwd=owner(j.owner),prefix=path.join(cwd,"native-"+v.runKey+"-"+j.id);
  const tasks=j.tasks.map(t=>{
   if(!key(t?.taskKey)||!Number.isInteger(t.limit)||t.limit<1||t.limit>10)throw Error("dispatch-task-invalid");
   if(exact(t,"limit,query,taskKey")&&key(t.query))return {...t};
   if(!exact(t,"from,limit,taskKey")||!exact(t.from,"jobId,matchIndex,taskIndex")||!fileKey(t.from.jobId)||!idx(t.from.taskIndex,2)||!idx(t.from.matchIndex,10))throw Error("dispatch-binding-invalid");
   return {...t,from:{...t.from}};
  });
  if(tasks[0].taskKey===tasks[1].taskKey||tasks.every(t=>t.query)&&tasks[0].query===tasks[1].query)throw Error("dispatch-task-duplicate");
  const deps=[...new Set(tasks.filter(t=>t.from).map(t=>t.from.jobId))];
  return {id:j.id,owner:cwd,priority:j.priority,tasks,deps,manifest:prefix+"-manifest.json",receipt:prefix+"-receipt.json",dependency:prefix+"-dependencies.json",control:prefix+"-cancel.json"};
 });
 const ids=new Set(jobs.map(j=>j.id));
 if(ids.size!==jobs.length||jobs.some((a,i)=>jobs.some((b,k)=>i!==k&&(a.owner===b.owner||contained(a.owner,b.owner)))))throw Error("dispatch-owner-or-id-duplicate");
 if(jobs.some(j=>j.deps.some(d=>!ids.has(d)||d===j.id)))throw Error("dispatch-missing-or-self-dependency");
 const pending=jobs.slice(),order=[],done=new Set();
 while(pending.length){const i=pending.findIndex(j=>j.deps.every(d=>done.has(d)));if(i<0)throw Error("dispatch-cycle");const [j]=pending.splice(i,1);order.push(j);done.add(j.id)}
 return {runKey:v.runKey,order};
}
function assertNew(j){if(owner(j.owner)!==j.owner||[j.manifest,j.receipt,j.dependency,j.control,j.control+".request"].some(exists))throw Error("dispatch-output-exists")}
function receiptEvidence(j,manifest,rc){
 const normalized=validateNativeReuseManifest(manifest,j.owner);verifyNativeDependencyReceipt(rc.value,normalized,j.owner,nativeManifestDigest(normalized,j.owner));
 for(let i=0;i<2;i++)verifyCapabilityProjection(rc.value.tasks[i].resultProjection,normalized.tasks[i]);
 if(rc.value.admission?.status!=="admitted"||typeof rc.value.admission.runId!=="string")throw Error("dispatch-admission-unverified");
}
const launcher=fileURLToPath(new URL("./codex-scoped-launch.mjs",import.meta.url));
async function launch(args){
 return await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[launcher,...args],{stdio:["ignore","pipe","pipe"],windowsHide:true,shell:false});
  let chunks=[],n=0,overflow=false,errBytes=0;
  child.stdout.on("data",b=>{n+=b.length;if(n<=262144&&!overflow)chunks.push(b);else{overflow=true;chunks=[]}});
  child.stderr.on("data",b=>{errBytes+=b.length});
  child.once("error",reject);
  child.once("close",(code,signal)=>resolve({code,signal,overflow,errBytes,value:overflow?null:(()=>{try{return JSON.parse(Buffer.concat(chunks).toString("utf8"))}catch{return null}})()}));
 });
}
export async function dispatchNative({file,entry,waitMs=0,dryRun=false}){
 if(!Number.isInteger(waitMs)||waitMs<0||waitMs>120000)throw Error("dispatch-wait-invalid");
 const initial=read(file,32768),plan=planNativeDispatch(initial.value),claim=file+".claim",receipt=file+".receipt.json";
 if(typeof entry!=="string"||!path.isAbsolute(entry)||fs.realpathSync(entry)!==path.resolve(entry)||!fs.statSync(entry).isFile())throw Error("dispatch-entry-invalid");
 if(exists(claim)||exists(receipt))throw Error("dispatch-already-claimed");
 plan.order.forEach(assertNew);
 const graph={schema:"codex-native-dispatch-receipt-v1",planSha256:initial.sha256,runKey:plan.runKey,order:plan.order.map(j=>j.id)};
 if(dryRun)return {...graph,status:"planned",jobs:plan.order.map(j=>({id:j.id,dependencies:j.deps}))};
 write(claim,{schema:"codex-native-dispatch-claim-v1",planSha256:initial.sha256});
 const completed=new Map(),rows=[],launched=new Set();let stopped=false;
 const stop=()=>{stopped=true};
 process.on("SIGINT",stop);process.on("SIGTERM",stop);
 const checkPlan=()=>{if(read(file,32768).sha256!==initial.sha256)throw Error("dispatch-plan-changed")};
 function checkCompleted(){for(const x of completed.values()){if(read(x.job.manifest,16384).sha256!==x.manifestSha256||read(x.job.receipt).sha256!==x.receiptSha256)throw Error("dispatch-predecessor-changed")}}
 let current=null,reason=null;
 try{
  for(const j of plan.order){
   current=j.id;if(stopped)throw Error("dispatch-stopped");checkPlan();checkCompleted();assertNew(j);
   const bindings=[],prerequisites=j.deps.map(id=>{const p=completed.get(id);return {owner:p.job.owner,manifest:p.job.manifest,manifestSha256:p.manifestSha256,receipt:p.job.receipt,receiptSha256:p.receiptSha256}});
   const tasks=j.tasks.map((t,i)=>{
    if(!t.from)return {...t};
    const f=t.from,p=completed.get(f.jobId),projection=verifyCapabilityProjection(p.rc.value.tasks[f.taskIndex].resultProjection,p.manifest.tasks[f.taskIndex]),m=projection.matches[f.matchIndex];
    if(!m)throw Error("dispatch-match-missing");
    bindings.push({consumerTaskIndex:i,prerequisiteIndex:j.deps.indexOf(f.jobId),producerTaskIndex:f.taskIndex,matchIndex:f.matchIndex});
    return {taskKey:t.taskKey,limit:t.limit,query:m.name};
   });
   const manifest={schema:"codex-native-reuse-batch-v1",owner:j.owner,profile:"mssr",tasks};validateNativeReuseManifest(manifest,j.owner);
   write(j.manifest,manifest);const manifestSha256=read(j.manifest,16384).sha256;
   let expected=null,dependencySha256=null;
   if(bindings.length){write(j.dependency,{schema:"codex-native-dependencies-v2",consumerManifestSha256:nativeManifestDigest(manifest,j.owner),prerequisites,bindings});dependencySha256=read(j.dependency,32768).sha256;expected=createNativeDependencies({file:j.dependency,cwd:j.owner,manifest}).verify()}
   const args=["--profile","mssr","--cwd",j.owner,"--codex-entry",entry,"--summary-only","--native-reuse-manifest",j.manifest,"--native-reuse-receipt",j.receipt,"--native-reuse-admission","--native-reuse-project-results","--native-reuse-wait-ms",String(waitMs),"--native-reuse-priority",j.priority,"--native-reuse-cancel-file",j.control];
   if(expected)args.push("--native-reuse-dependencies",j.dependency);
   checkPlan();checkCompleted();if(stopped)throw Error("dispatch-stopped");
   // A signal stops the chain; the current launcher owns completion/cancellation.
   // External supervisor can use the exposed per-job cancellation control.
   launched.add(j.id);const result=await launch(args);
   if(result.code!==0||result.signal!==null||result.overflow||result.value?.status!=="verified"||result.value?.admissionRetirement?.released!==true){rows.push({id:j.id,status:result.value?.status==="deferred"?"deferred":"unavailable",exitCode:result.code});throw Error(result.value?.status==="deferred"?"dispatch-job-deferred":"dispatch-job-unverified")}
   const rc=read(j.receipt);
   receiptEvidence(j,manifest,rc);if(read(j.manifest,16384).sha256!==manifestSha256||rc.value.admission.runId!==result.value.admission?.runId||JSON.stringify(rc.value)!==JSON.stringify(Object.fromEntries(Object.entries(result.value).filter(([k])=>k!=="admissionRetirement"))))throw Error("dispatch-receipt-mismatch");
   if(expected&&(read(j.dependency,32768).sha256!==dependencySha256||JSON.stringify(createNativeDependencies({file:j.dependency,cwd:j.owner,manifest}).verify())!==JSON.stringify(expected)||JSON.stringify(rc.value.dependencies)!==JSON.stringify(expected)))throw Error("dispatch-dependency-mismatch");
   completed.set(j.id,{job:j,manifest,manifestSha256,receiptSha256:rc.sha256,rc});
   rows.push({id:j.id,status:"verified",manifestSha256,receiptSha256:rc.sha256,bindings:rc.value.dependencies?.bindings??[],turns:rc.value.tasks.length});
   checkPlan();checkCompleted();if(stopped)throw Error("dispatch-stopped");
  }
 }catch(e){reason=/^[a-z][a-z0-9-]{1,100}$/.test(e.message)?e.message:"dispatch-unverified";if(current&&launched.has(current)&&!rows.some(r=>r.id===current))rows.push({id:current,status:"unavailable",exitCode:null})}
 finally{process.off("SIGINT",stop);process.off("SIGTERM",stop)}
 const result={...graph,status:reason?"stopped":"verified",reason,stoppedAt:reason?current:null,jobs:rows,notLaunched:plan.order.filter(j=>!launched.has(j.id)).map(j=>j.id)};
 write(receipt,result);return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const opts={};for(let i=2;i<process.argv.length;i++){const a=process.argv[i];if(a==="--dry-run"){if(opts.dryRun)throw Error("dispatch-option-invalid");opts.dryRun=true;continue}const k={"--plan":"file","--codex-entry":"entry","--wait-ms":"waitMs"}[a];if(!k||opts[k]!==undefined||i+1>=process.argv.length||process.argv[i+1].startsWith("--"))throw Error("dispatch-option-invalid");opts[k]=k==="waitMs"?Number(process.argv[++i]):process.argv[++i]}const r=await dispatchNative(opts);console.log(JSON.stringify(r));process.exitCode=["planned","verified"].includes(r.status)?0:2}catch(e){console.error(e.message);process.exitCode=1}
}
