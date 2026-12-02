import fs from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
import {z} from "zod";
import {replaceAtomic} from "./atomic-replace.mjs";
const MAX=128*1024;
async function bounded(file){const h=await fs.open(file,"r");try{const stat=await h.stat();if(!stat.isFile()||stat.size>MAX)throw Error("Invalid manifest size/type");const b=Buffer.alloc(MAX+1);let n=0;while(n<b.length){const r=await h.read(b,n,b.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead}if(n>MAX)throw Error("Manifest size");return b.subarray(0,n)}finally{await h.close()}}
async function readMaybe(file,parse){try{return parse(await bounded(file))}catch(e){if(e.code==="ENOENT")return null;throw e}}
async function atomic(file,bytes,beforeReplace){const tmp=file+"."+randomUUID()+".tmp";try{const h=await fs.open(tmp,"wx",0o600);try{await h.writeFile(bytes);await h.sync()}finally{await h.close()}await replaceAtomic(tmp,file,{beforeReplace})}finally{await fs.rm(tmp,{force:true})}}
const encode=value=>Buffer.from(JSON.stringify(value));
const revisionOk=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const uuidOk=v=>z.string().uuid().safeParse(v).success;
const validStamp=v=>z.string().datetime({offset:true}).safeParse(v).success;
const readMeta=async f=>{const b=await bounded(f);if(b.length>4096)throw Error("Metadata limit");return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b))};
const pointerFor=r=>({schema:"mauroprime-app-last-good-v1",revision:r.revision,publicationId:r.id});
function validateIntent(v,id){
 if(!v||v.schema!=="mauroprime-app-publication-v1"||v.id!==id||!uuidOk(v.id)||!revisionOk(v.revision)||(v.previous!=="absent"&&!revisionOk(v.previous))||!["publish","rollback"].includes(v.operation)||!validStamp(v.createdAt)||Object.keys(v).sort().join(",")!=="createdAt,id,operation,previous,revision,schema")throw Error("Invalid intent");
 return v;
}
function validateReceipt(v,intent){
 if(!v||v.state!=="published"||!validStamp(v.verifiedAt)||(v.reconciled!==undefined&&v.reconciled!==true))throw Error("Invalid receipt");
 const {state,verifiedAt,reconciled,...base}=v;
 validateIntent(base,intent.id);
 for(const k of Object.keys(intent))if(base[k]!==intent[k])throw Error("Receipt/intent mismatch");
 return v;
}
async function validateHistory(dir,parse,revision){
 const s=parse(await bounded(path.join(dir,"history",revision+".json")));
 if(s.revision!==revision)throw Error("History integrity mismatch");
 return s;
}
async function readPointer(dir){
 let p;try{p=await readMeta(path.join(dir,"last-good.json"))}catch(e){if(e.code==="ENOENT")return null;throw e}
 if(!p||p.schema!=="mauroprime-app-last-good-v1"||!revisionOk(p.revision)||!uuidOk(p.publicationId)||Object.keys(p).sort().join(",")!=="publicationId,revision,schema")throw Error("Invalid last-good pointer");
 return p;
}
async function verifyPointer(dir,parse,p){
 const i=validateIntent(await readMeta(path.join(dir,"journal",p.publicationId+".intent.json")),p.publicationId);
 const r=validateReceipt(await readMeta(path.join(dir,"journal",p.publicationId+".receipt.json")),i);
 if(r.revision!==p.revision)throw Error("Pointer receipt mismatch");
 await validateHistory(dir,parse,p.revision);
}
async function writePointer(dir,r){await atomic(path.join(dir,"last-good.json"),encode(pointerFor(r)))}
// An interrupted retention transaction blocks all supported publishers even if its stale lock was manually inspected/removed.
async function assertRetentionIdle(dir){try{await fs.lstat(path.join(dir,"retention-pending.json"));throw Error("Retention recovery pending; explicit review required")}catch(e){if(e.code!=="ENOENT")throw e}}
// Explicit operator repair. Never clears an existing lock or rewrites active bytes.
export async function reconcile({filename,parse,expected,publicationId,allowIntentOnly=false}){
 if(!revisionOk(expected)||!uuidOk(publicationId))throw Error("Explicit active revision and publication ID required");
 const dir=path.dirname(filename),lock=path.join(dir,"publish.lock"),l=await fs.open(lock,"wx",0o600);
 try{
  await l.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString(),operation:"reconcile"}));await l.sync();await assertRetentionIdle(dir);
  if((await readMaybe(filename,parse))?.revision!==expected)throw Error("Active revision conflict");
  const j=path.join(dir,"journal"),intent=validateIntent(await readMeta(path.join(j,publicationId+".intent.json")),publicationId);
  if(intent.revision!==expected)throw Error("Intent does not match active revision");
  await validateHistory(dir,parse,expected);
  let receipt;
  try{receipt=validateReceipt(await readMeta(path.join(j,publicationId+".receipt.json")),intent)}catch(e){
   if(e.code!=="ENOENT"||!allowIntentOnly)throw e;
   const prior=await readPointer(dir);
   if(prior)await verifyPointer(dir,parse,prior);
   if((prior?.revision??"absent")!==intent.previous)throw Error("Ambiguous interrupted publication; prior pointer mismatch");
   receipt={...intent,state:"published",verifiedAt:new Date().toISOString(),reconciled:true};
   if((await readMaybe(filename,parse))?.revision!==expected)throw Error("Active revision conflict");
   await atomic(path.join(j,publicationId+".receipt.json"),encode(receipt));
  }
  if((await readMaybe(filename,parse))?.revision!==expected)throw Error("Active revision conflict");
  await writePointer(dir,receipt);
  return {state:"reconciled",revision:expected,publicationId,reconciledReceipt:receipt.reconciled===true};
 }finally{await l.close();await fs.unlink(lock)}
}
export async function publish({filename,parse,expected,candidate,rollback}){
 if(expected!=="absent"&&!revisionOk(expected))throw Error("Explicit expected revision required");
 if((candidate===undefined)===(rollback===undefined))throw Error("Provide candidate or rollback");
 if(rollback!==undefined&&!revisionOk(rollback))throw Error("Invalid rollback revision");
 const dir=path.dirname(filename),history=path.join(dir,"history"),journal=path.join(dir,"journal");await fs.mkdir(history,{recursive:true});await fs.mkdir(journal,{recursive:true});
 const lock=path.join(dir,"publish.lock");const l=await fs.open(lock,"wx",0o600);
 try{
  await l.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));await l.sync();await assertRetentionIdle(dir);
  const current=await readMaybe(filename,parse),prior=current?.revision??"absent";
  if(prior!==expected)throw Error("Revision conflict: expected "+expected+", found "+prior);
  const next=rollback!==undefined?parse(await bounded(path.join(history,rollback+".json"))):parse(candidate);
  if(rollback!==undefined&&next.revision!==rollback)throw Error("History integrity mismatch");
  async function archive(s){if(!s)return;const f=path.join(history,s.revision+".json");const saved=await readMaybe(f,parse);if(saved){if(saved.revision!==s.revision)throw Error("History integrity mismatch");return}await atomic(f,encode(s.value));if((await readMaybe(f,parse))?.revision!==s.revision)throw Error("History verification failed")}
  await archive(current);await archive(next);
  if(prior===next.revision)return {state:"unchanged",previous:prior,revision:next.revision};
  const id=randomUUID(),intent={schema:"mauroprime-app-publication-v1",id,previous:prior,revision:next.revision,operation:rollback?"rollback":"publish",createdAt:new Date().toISOString()};
  await atomic(path.join(journal,id+".intent.json"),encode(intent));
  // All supported publishers hold the same lock; external editors must not write active file.
  if(((await readMaybe(filename,parse))?.revision??"absent")!==prior)throw Error("External change detected");
  await atomic(filename,encode(next.value),async()=>{if(((await readMaybe(filename,parse))?.revision??"absent")!==prior)throw Error("External change detected during replace")});
  if((await readMaybe(filename,parse))?.revision!==next.revision)throw Error("Postflight revision mismatch");
  const receipt={...intent,state:"published",verifiedAt:new Date().toISOString()};
  await atomic(path.join(journal,id+".receipt.json"),encode(receipt));await writePointer(dir,receipt);return receipt;
 }finally{await l.close();await fs.unlink(lock)}
}
export async function status({filename,parse}){const current=await readMaybe(filename,parse);return {state:current?"ready":"absent",revision:current?.revision??"absent"}}
async function main(){
 const [dist,command,expected,arg,version="v1"]=process.argv.slice(2);
 if(!dist||!["status","publish","rollback","adopt","reconcile"].includes(command)||!["v1","v2"].includes(version))throw Error("Usage: node publish.mjs <compiled dist> <status|publish|rollback|adopt|reconcile> <expected> <candidate|revision|publicationId> [v1|v2]");
 const {parseAppManifest:parse}=await import(pathToFileURL(path.resolve(dist,version==="v2"?"app-runtime-v2.js":"app-runtime.js")).href);
 if(typeof parse!=="function")throw Error("Build D3 canonical validator first");
 const filename=path.resolve(process.env[version==="v2"?"BRIDGE_APP_RUNTIME_V2_MANIFEST":"BRIDGE_APP_RUNTIME_MANIFEST"]||path.join(process.cwd(),".mssr","runtime",version==="v2"?"app-runtime-v2":"app-runtime","manifest.json"));
 if(command==="status"){console.log(JSON.stringify(await status({filename,parse})));return}
 if(command==="adopt"||command==="reconcile"){console.log(JSON.stringify(await reconcile({filename,parse,expected,publicationId:arg,allowIntentOnly:command==="reconcile"})));return}
 console.log(JSON.stringify(await publish({filename,parse,expected,...(command==="publish"?{candidate:await bounded(path.resolve(arg))}:{rollback:arg})})));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1});
