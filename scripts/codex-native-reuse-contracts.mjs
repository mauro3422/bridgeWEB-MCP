// Explicit read-only saved-file contracts. Not a general tool allowlist or authorization.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
const key=x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{1,119}$/.test(x);
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===keys;
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
export const profiles=Object.freeze({
 mssr:Object.freeze({serverName:"MSSR",toolName:"mssr_capability_search",providers:Object.freeze(["MSSR"])}),
 blender:Object.freeze({serverName:"blender-standalone",toolName:"blender_mesh_topology_audit",providers:Object.freeze(["MSSR","blender-standalone"])}),
 bambu:Object.freeze({serverName:"bambu-studio",toolName:"bambu_project_metadata_inspect",providers:Object.freeze(["MSSR","bambu-studio"])})
});
export function reuseProfile(name){if(!Object.hasOwn(profiles,name))throw Error("Unsupported reuse profile");return profiles[name]}
function sourceFile(cwd,file,hash,ext){
 if(typeof file!=="string"||!path.isAbsolute(file)||typeof hash!=="string"||!/^[a-f0-9]{64}$/.test(hash))throw Error("Invalid source identity");
 const real=fs.realpathSync(file),rel=path.relative(cwd,real);
 if(!rel||rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel)||path.extname(real).toLowerCase()!==ext)throw Error("Source outside owner or wrong file type");
 const st=fs.statSync(real);
 if(!st.isFile()||st.size<1||st.size>64*1024*1024)throw Error("Invalid bounded source size");
 if(createHash("sha256").update(fs.readFileSync(real)).digest("hex")!==hash)throw Error("Source hash mismatch");
 return real;
}
export function validateReuseTask(profile,t,cwd){
 if(!key(t?.taskKey))throw Error("Invalid task key");
 if(profile==="mssr"){
  if(!exact(t,"limit,query,taskKey")||!key(t.query)||!Number.isInteger(t.limit)||t.limit<1||t.limit>10)throw Error("Invalid bounded reuse task");
  return {taskKey:t.taskKey,query:t.query,limit:t.limit};
 }
 if(profile==="blender"){
  if(!exact(t,"boundaryEdges,faces,file,meshName,nonmanifoldEdges,sha256,taskKey")||typeof t.meshName!=="string"||!t.meshName.trim()||t.meshName.length>120||/[\r\n\x00]/.test(t.meshName)||![t.faces,t.boundaryEdges,t.nonmanifoldEdges].every(count))throw Error("Invalid Blender inspection task");
  return {...t,file:sourceFile(cwd,t.file,t.sha256,".blend")};
 }
 if(profile==="bambu"){
  if(!exact(t,"file,objectInstances,plateCount,sha256,taskKey")||![t.plateCount,t.objectInstances].every(count)||t.plateCount<1)throw Error("Invalid Bambu inspection task");
  return {...t,file:sourceFile(cwd,t.file,t.sha256,".3mf")};
 }
 throw Error("Unsupported reuse profile");
}
export function reuseTaskSpec(profile,t,cwd){
 const task=validateReuseTask(profile,t,cwd);
 if(profile==="mssr")return {arguments:{query:task.query,limit:task.limit},resultEquals:{"/query":task.query}};
 if(profile==="blender")return {arguments:{expectedBlendFile:task.file,meshName:task.meshName,detailLimit:0,maxSamples:0},resultEquals:{"/sourceSha256":task.sha256,"/interactiveBlenderTouched":false,"/originalSceneModified":false,"/diagnosis/evaluated/faces":task.faces,"/diagnosis/evaluated/boundary_edges":task.boundaryEdges,"/diagnosis/evaluated/nonmanifold_edges":task.nonmanifoldEdges}};
 return {arguments:{path:task.file,expectedPrinter:"A2L",detailLimit:0},resultEquals:{"/ok":true,"/plateSummary/plateCount":task.plateCount,"/plateSummary/objectInstances":task.objectInstances,"/plateDetails/scanComplete":true,"/plateDetails/returnedCount":0,"/plateDetails/omittedCount":task.plateCount,"/printerComparison/status":"match"}};
}
export function verifyReuseSources(batch,cwd){
 for(const task of batch.tasks){const checked=validateReuseTask(batch.profile,task,cwd);if(batch.profile!=="mssr"&&checked.file!==task.file)throw Error("Source canonical identity changed")}
 return true;
}
