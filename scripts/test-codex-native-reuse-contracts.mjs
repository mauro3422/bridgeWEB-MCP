import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {validateNativeReuseManifest} from "./codex-native-reuse-runner.mjs";
import {reuseProfile,reuseTaskSpec,verifyReuseSources} from "./codex-native-reuse-contracts.mjs";
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"reuse-contract-")));
const outside=fs.mkdtempSync(path.join(os.tmpdir(),"reuse-outside-"));
try{
 const sha=createHash("sha256").update("fixture").digest("hex");
 for(const profile of ["blender","bambu"]){
  const extension=profile==="blender"?".blend":".3mf";
  const make=(i,dir=root)=>{const file=path.join(dir,"source-"+i+extension);fs.writeFileSync(file,"fixture");return {taskKey:"task-"+i,file,sha256:sha,...(profile==="blender"?{meshName:"Cube",faces:6,boundaryEdges:0,nonmanifoldEdges:0}:{plateCount:50,objectInstances:73})}};
  const a=make(1),b=make(2);
  const manifest={schema:"codex-native-reuse-batch-v1",owner:root,profile,tasks:[a,b]};
  const batch=validateNativeReuseManifest(manifest,root),spec=reuseTaskSpec(profile,batch.tasks[0],root);
  assert.equal(reuseProfile(profile).providers.length,2);
  assert.equal(Object.keys(spec.resultEquals).length,profile==="blender"?6:7);
  assert.equal(spec.arguments.detailLimit,0);
  assert(verifyReuseSources(batch,root));
  assert.throws(()=>validateNativeReuseManifest({...manifest,tasks:[a,{...b,file:a.file}]},root),/distinct/);
  assert.throws(()=>validateNativeReuseManifest({...manifest,tasks:[a,make(3,outside)]},root),/outside owner/);
  assert.throws(()=>validateNativeReuseManifest({...manifest,tasks:[a,{...b,sha256:"0".repeat(64)}]},root),/hash mismatch/);
  assert.throws(()=>validateNativeReuseManifest({...manifest,tasks:[a,{...b,tool:"execute_code"}]},root),/inspection task/);
  fs.writeFileSync(b.file,"changed");assert.throws(()=>verifyReuseSources(batch,root),/hash mismatch/);
 }
 console.log("CODEX_NATIVE_REUSE_CONTRACTS_PASS");
}finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(outside,{recursive:true,force:true})}
