import assert from "node:assert/strict";
import path from "node:path";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.env.BRIDGE_PROXY_TEST_DIST||path.join(import.meta.dirname,"..","dist"));
const {blenderGeometryProxyToolModule:proxy}=await import(pathToFileURL(path.join(dist,"tools","blender-geometry-proxy-tools.js")).href);
const {createDefaultToolRegistry}=await import(pathToFileURL(path.join(dist,"tool-registry.js")).href);
const names=proxy.tools.map(t=>t.name);
assert.equal(names.length,21);
assert.equal(new Set(names).size,21);
const registry=createDefaultToolRegistry();
for(const schema of proxy.tools){
 assert.equal(registry.tools.filter(t=>t.name===schema.name).length,1,schema.name);
 assert.equal(typeof proxy.handlers[schema.name],"function");
 if(schema.annotations.readOnlyHint){
  assert.ok(registry.riskSummary.readOnly.includes(schema.name));
  assert.equal(schema.inputSchema.properties.outputPath,undefined);
  await assert.rejects(proxy.handlers[schema.name]({outputPath:"D:/Dev/should-not-write.json"}),/prohibited/);
 }else assert.ok(!registry.riskSummary.readOnly.includes(schema.name));
 await assert.rejects(proxy.handlers[schema.name]({expectedBlendFile:"relative.blend"}),/Absolute/);
}
const {evaluateBridgeMssrLifecyclePreflight}=await import(pathToFileURL(path.join(dist,"mssr-lifecycle-coverage.js")).href);
const loft=registry.tools.find(t=>t.name==="blender_mesh_profile_loft_candidate");
assert.deepEqual(loft.metadata.mssrLifecycle,{effect:"mutate",scale:"substantial"});
assert.equal(loft.annotations.readOnlyHint,false);
assert.equal(loft.annotations.destructiveHint,false);
assert.equal(evaluateBridgeMssrLifecyclePreflight({tool:loft,trace:{active:false,closed:false,traceId:null,routeCount:0,missingRequiredSkills:[]},projectScoped:true}).intercepted,true);
const ready={active:true,closed:false,traceId:"test-loft",routeCount:1,missingRequiredSkills:[]};
assert.equal(evaluateBridgeMssrLifecyclePreflight({tool:loft,trace:ready,projectScoped:true}).intercepted,false);
assert.equal(evaluateBridgeMssrLifecyclePreflight({tool:loft,trace:{...ready,missingRequiredSkills:["required"]},projectScoped:true}).intercepted,true);
await assert.rejects(proxy.handlers.blender_mesh_profile_loft_candidate({expectedBlendFile:"D:/Dev/blender-mcp/example.blend",outputBlendFile:"D:/Dev/blender-mcp/example.blend"}),/must differ/);
await assert.rejects(proxy.handlers.blender_mesh_reference_alignment({referenceImageFile:"relative.png"}),/Absolute PNG/);
await assert.rejects(proxy.handlers.blender_mesh_reference_alignment({referenceImageFile:"D:/Dev/example.blend"}),/Absolute PNG/);
await assert.rejects(proxy.handlers.blender_mesh_multiview_compare({outputDirectory:"relative"}),/Absolute output/);
await assert.rejects(proxy.handlers.blender_material_batch_candidate({expectedBlendFile:"D:/Dev/blender-mcp/example.blend",outputBlendFile:"D:/Dev/blender-mcp/example.blend"}),/must differ/);
console.log("Geometry proxy registry: twenty-one tools, read-only evidence policy and path rejection PASS");
