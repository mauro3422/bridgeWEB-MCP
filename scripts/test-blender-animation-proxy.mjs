import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.env.BRIDGE_PROXY_TEST_DIST||path.join(import.meta.dirname,"..","dist"));
const {blenderAnimationProxyToolModule:proxy}=await import(pathToFileURL(path.join(dist,"tools","blender-animation-proxy-tools.js")).href);
const names=proxy.tools.map(t=>t.name);assert.equal(names.length,6);assert.equal(new Set(names).size,6);
let n=0;
for(const schema of proxy.tools){
 assert.equal(typeof proxy.handlers[schema.name],"function");n++;
 if(schema.annotations.readOnlyHint){
  assert.equal(schema.inputSchema.properties.outputPath,undefined);
  await assert.rejects(proxy.handlers[schema.name]({outputPath:"D:/Dev/forbidden.json"}),/prohibited/);n++;
 }
 for(const k of ["glbPath","contractPath","expectedBlendFile","sourceBlendFile","targetBlendFile","planPath","outputBlendFile","outputDirectory","outputPath"]){
  if(!Object.hasOwn(schema.inputSchema.properties,k))continue;
  await assert.rejects(proxy.handlers[schema.name]({[k]:"relative"}),/Absolute/);n++;
 }
}
const dir="D:/Dev/SandToSingularity/docs/references/equipment-sg01/C10E_HAND_PACKAGE",glbPath=path.join(dir,"SG01_HAND_R.glb"),contractPath=path.join(dir,"HAND_RETARGET_CONTRACT.json");
const sha=f=>crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const args={glbPath,contractPath,expectedSha256:sha(glbPath),expectedContractSha256:sha(contractPath),side:"R"};
const v1=await proxy.handlers.blender_animation_package_audit(args);assert.ok(v1.eligible&&v1.samples===480);n++;
const v5=await proxy.handlers.blender_animation_runtime_audit(args);assert.ok(v5.eligible&&v5.skinVertexSamples===606081);n++;
const sourceBlendFile=path.join(dir,"SG01_HAND_PORTABLE.blend"),sourceSha256=sha(sourceBlendFile),s=JSON.parse(fs.readFileSync(contractPath,"utf8")).sides.R;
const mapping=b=>({source:b.name,target:b.name});
const work=fs.mkdtempSync(path.join(path.resolve("D:/Dev/bridge-mcp/.mssr/runtime"),"animation-proxy-test-"));
try{
const planPath=path.join(work,"plan.json");
const v3=await proxy.handlers.blender_rig_retarget_plan({outputPath:planPath,sourceBlendFile,sourceSha256,sourceArmatureName:s.rig,targetBlendFile:sourceBlendFile,targetSha256:sourceSha256,targetArmatureName:s.rig,sourceToTargetWxyz:[1,0,0,0],sourceMmPerUnit:1000,targetMmPerUnit:1000,bonePairs:s.bones.filter(b=>b.animated).map(mapping),anchorPairs:s.bones.filter(b=>!b.animated).map(mapping),protectedTargetBones:s.bones.filter(b=>!b.animated).map(b=>b.name)});assert.ok(v3.eligible&&v3.mappedBoneCount===15);n++;
assert.equal(sha(planPath),v3.evidenceSha256);n++;
const candidate=await proxy.handlers.blender_animation_retarget_candidate({planPath,planSha256:v3.evidenceSha256,sourceActionName:"R_Grip",targetBaseActionName:"R_Rest",candidateActionName:"ProxyGripCandidate",sourceStartFrame:1,sourceEndFrame:2,targetStartFrame:1,outputBlendFile:path.join(work,"candidate.blend")});assert.ok(candidate.eligible);n++;
const bad=JSON.parse(fs.readFileSync(planPath,"utf8"));bad.sourceBlendFile="relative.blend";const badPath=path.join(work,"bad.json");fs.writeFileSync(badPath,JSON.stringify(bad));await assert.rejects(proxy.handlers.blender_animation_retarget_candidate({planPath:badPath,planSha256:sha(badPath)}),/Absolute/);n++;
const g=JSON.parse(fs.readFileSync(glbPath).toString("utf8",20,20+fs.readFileSync(glbPath).readUInt32LE(12)));
const meshNames=g.nodes.filter(n=>n.mesh!==undefined).map(n=>n.name);
const v2=await proxy.handlers.blender_skinning_deformation_audit({expectedBlendFile:sourceBlendFile,expectedSourceSha256:sourceSha256,armatureName:s.rig,meshNames:[meshNames.find(n=>n.includes("Glove_Continuous"))],clips:[{actionName:"R_ExtractorGrip",frames:[1]}],mmPerUnit:1000,thresholdMm:1});assert.ok(!v2.eligible&&v2.summary.combinedVsLinear.maxMm>7);n++;
const v6=await proxy.handlers.blender_animation_package_export({sourceBlendFile,sourceSha256,outputDirectory:path.join(work,"package"),fps:30,sides:[{side:"R",armatureName:s.rig,meshNames,animatedBones:s.bones.filter(b=>b.animated).map(b=>b.name),clips:[{name:"R_Grip",actionName:"R_Grip",startFrame:1,endFrame:2}]}]});assert.ok(v6.eligible&&v6.gates[0].clips===1&&v6.gates[0].meshes===26);n++;
assert.equal(sha(sourceBlendFile),sourceSha256);n++;
console.log("Animation proxy isolated module PASS "+n+" checks, real V1–V6; 6 schemas");
}finally{fs.rmSync(work,{recursive:true,force:true});}
