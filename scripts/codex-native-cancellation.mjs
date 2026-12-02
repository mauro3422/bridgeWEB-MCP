// Cooperative per-run cancellation for Windows/headless supervisors.
import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
const exists=p=>{try{fs.lstatSync(p);return true}catch(e){if(e.code==="ENOENT")return false;throw e}};
export function createNativeCancellation({file,cwd,onCancel}){
 if(typeof file!=="string"||!path.isAbsolute(file)||typeof onCancel!=="function")throw Error("Invalid cancellation control");
 const target=path.join(fs.realpathSync(path.dirname(file)),path.basename(file)),rel=path.relative(cwd,target),request=target+".request";
 if(!rel||rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel)||!target.endsWith(".json"))throw Error("Cancellation control must be owner-contained JSON");
 if(exists(target)||exists(request))throw Error("Cancellation control or request already exists");
 const runId=randomUUID();let timer=null,started=false,cancelled=false;
 const poll=()=>{
  if(!started||cancelled)return;
  try{
   const s=fs.lstatSync(request);
   if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size<1||s.size>512)return;
   const v=JSON.parse(fs.readFileSync(request,"utf8"));
   if(v?.schema!=="codex-native-cancel-request-v1"||v.runId!==runId||Object.keys(v).sort().join(",")!=="runId,schema")return;
   cancelled=true;onCancel();
  }catch{}
 };
 function start(){
  if(started||exists(request))throw Error("Cancellation control already started or stale request");
  const fd=fs.openSync(target,"wx",0o600);
  try{fs.writeFileSync(fd,JSON.stringify({schema:"codex-native-cancel-control-v1",runId},null,2));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  started=true;timer=setInterval(poll,100);poll();
 }
 function stop(){clearInterval(timer);timer=null}
 return {start,stop,poll};
}
