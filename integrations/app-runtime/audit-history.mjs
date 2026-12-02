import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
const hash=b=>createHash("sha256").update(b).digest("hex");
const hex=/^[0-9a-f]{64}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ENTRIES=4096,MAX_BYTES=64*1024*1024,KEEP_COUNT=10,KEEP_DAYS=30;
export async function auditHistory({filename,parse,schemas,asOf,ownedLock,ownedPending}){
 const now=Date.parse(asOf);if(!Number.isFinite(now)||new Date(now).toISOString()!==asOf)throw Error("Canonical UTC as-of required");
 const dir=path.dirname(filename),files=[],issues=[],intents=new Map(),receipts=new Map(),history=new Map(),protectedRevisions=new Map();
 let consumed=0,entries=0,active=null,pointer=null;
 const issue=(code,file)=>issues.push({code,file});
 function protect(revision,reason){if(revision==="absent"||!hex.test(revision))return;const reasons=protectedRevisions.get(revision)??new Set();reasons.add(reason);protectedRevisions.set(revision,reasons)}
 async function read(rel,max){
  const file=path.join(dir,...rel.split("/"));
  const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>max)throw Error("Invalid file");
  const h=await fs.open(file,"r");try{
   const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const r=await h.read(b,n,b.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead}
   if(n>max||consumed+n>MAX_BYTES)throw Error("Audit byte limit");
   consumed+=n;const bytes=b.subarray(0,n);files.push({file:rel,bytes:n,sha256:hash(bytes)});return bytes;
  }finally{await h.close()}
 }
 const json=b=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));
 // Internal executor may ignore only its own byte-exact lock and pending marker.
 for(const [name,owned,code] of [["publish.lock",ownedLock,"publication-lock-present"],["retention-pending.json",ownedPending,"retention-recovery-pending"]]){
  try{const f=path.join(dir,name),st=await fs.lstat(f);if(!owned||!st.isFile()||st.isSymbolicLink()||st.size>4096||!(await fs.readFile(f)).equals(owned))issue(code,name)}
  catch(e){if(e.code!=="ENOENT"||owned)issue("guard-unreadable-or-missing",name)}
 }
 try{active=parse(await read(path.basename(filename),128*1024)).revision;protect(active,"active")}catch(e){issue(e.code==="ENOENT"?"active-missing":"active-invalid",path.basename(filename))}
 try{pointer=schemas.lastGoodPointer.parse(json(await read("last-good.json",4096)));protect(pointer.revision,"last-good")}catch(e){issue(e.code==="ENOENT"?"pointer-missing":"pointer-invalid","last-good.json")}
 for(const folder of ["history","journal"]){
  try{
   const st=await fs.lstat(path.join(dir,folder));if(!st.isDirectory()||st.isSymbolicLink())throw Error("Invalid directory");
   const handle=await fs.opendir(path.join(dir,folder));
   for await(const entry of handle){
    if(++entries>MAX_ENTRIES)throw Error("Audit entry limit");
    const rel=folder+"/"+entry.name;
    if(!entry.isFile()||entry.isSymbolicLink()){issue("unknown-entry",rel);continue}
    try{
     if(folder==="history"){
      const revision=entry.name.slice(0,-5);
      if(!entry.name.endsWith(".json")||!hex.test(revision)){issue("unknown-entry",rel);continue}
      const data=parse(await read(rel,128*1024));
      if(data.revision!==revision)throw Error("History hash mismatch");history.set(revision,rel);
     }else{
      const match=entry.name.match(/^(.+)\.(intent|receipt)\.json$/);
      if(!match||!uuid.test(match[1])){issue("unknown-entry",rel);continue}
      const schema=match[2]==="intent"?schemas.publicationIntent:schemas.publicationReceipt;
      const v=schema.parse(json(await read(rel,4096)));if(v.id!==match[1])throw Error("ID mismatch");
      (match[2]==="intent"?intents:receipts).set(v.id,v);
     }
    }catch{issue("integrity-or-read-error",rel)}
   }
  }catch{issue("directory-unavailable-or-limit",folder)}
 }
 const complete=[],pending=[],refs=new Set();
 for(const [id,i] of intents){
  for(const rev of [i.previous,i.revision])if(rev!=="absent"){refs.add(rev);if(!history.has(rev))issue("referenced-history-missing",id+":"+rev)}
  const r=receipts.get(id);
  if(!r){pending.push(id);protect(i.previous,"pending:"+id);protect(i.revision,"pending:"+id);continue}
  if(["schema","id","previous","revision","operation","createdAt"].some(k=>i[k]!==r[k])||Date.parse(r.verifiedAt)<Date.parse(i.createdAt)){issue("receipt-intent-mismatch",id);protect(i.previous,"inconsistent");protect(i.revision,"inconsistent");continue}
  complete.push(r);
 }
 for(const [id,r] of receipts)if(!intents.has(id)){issue("receipt-without-intent",id);protect(r.previous,"orphan-receipt");protect(r.revision,"orphan-receipt")}
 if(pointer){const r=receipts.get(pointer.publicationId);if(!r||!complete.includes(r)||r.revision!==pointer.revision||!history.has(pointer.revision))issue("pointer-evidence-invalid","last-good.json")}
 if(active&&!history.has(active))issue("active-history-missing",active);
 if(active&&pointer&&active!==pointer.revision)issue("active-pointer-differ","last-good.json");
 // Unreferenced history may be evidence of a crash before intent creation.
 for(const [revision,rel] of history)if(!refs.has(revision)){protect(revision,"unreferenced-history");issue("unreferenced-history",rel)}
 complete.sort((a,b)=>Date.parse(b.verifiedAt)-Date.parse(a.verifiedAt)||a.id.localeCompare(b.id));
 const keep=new Set(complete.filter((r,i)=>i<KEEP_COUNT||Date.parse(r.verifiedAt)>=now-KEEP_DAYS*86400000||r.id===pointer?.publicationId||r.revision===active).map(r=>r.id));
 for(const r of complete)if(keep.has(r.id)){protect(r.previous,"retained-publication");protect(r.revision,"retained-publication")}
 const eligible=complete.filter(r=>!keep.has(r.id));
 const removable=new Set(eligible.flatMap(r=>["journal/"+r.id+".intent.json","journal/"+r.id+".receipt.json"]));
 for(const [rev,rel] of history)if(!protectedRevisions.has(rev))removable.add(rel);
 const blocked=issues.length>0||pending.length>0;
 const candidates=blocked?[]:files.filter(f=>removable.has(f.file)).sort((a,b)=>a.file.localeCompare(b.file));
 // Stable plan fingerprint binds inputs, policy and file bytes, not the order of directory iteration.
 const plan={schema:"mauroprime-app-retention-plan-v1",asOf,policy:{keepCount:KEEP_COUNT,keepDays:KEEP_DAYS},active,pointer,blocked,issues:issues.sort((a,b)=>a.file.localeCompare(b.file)||a.code.localeCompare(b.code)),pending:pending.sort(),protected:[...protectedRevisions].sort(([a],[b])=>a.localeCompare(b)).map(([revision,reasons])=>({revision,reasons:[...reasons].sort()})),counts:{history:history.size,complete:complete.length,retained:keep.size,pending:pending.length},files:files.sort((a,b)=>a.file.localeCompare(b.file)),candidates,candidateBytes:candidates.reduce((a,f)=>a+f.bytes,0),writes:false};
 return {...plan,planSha256:hash(JSON.stringify(plan))};
}
async function main(){
 const [dist,version,asOf=new Date().toISOString()]=process.argv.slice(2);
 if(!dist||!["v1","v2"].includes(version))throw Error("Usage: node audit-history.mjs <compiled dist> <v1|v2> [ISO UTC as-of]");
 const imp=f=>import(pathToFileURL(path.resolve(dist,f)).href);
 const {parseAppManifest:parse}=await imp(version==="v1"?"app-runtime.js":"app-runtime-v2.js"),schemas=await imp("app-runtime-recovery.js");
 const filename=path.resolve(process.env[version==="v1"?"BRIDGE_APP_RUNTIME_MANIFEST":"BRIDGE_APP_RUNTIME_V2_MANIFEST"]||path.join(process.cwd(),".mssr","runtime",version==="v1"?"app-runtime":"app-runtime-v2","manifest.json"));
 console.log(JSON.stringify(await auditHistory({filename,parse,schemas,asOf}),null,2));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1});
