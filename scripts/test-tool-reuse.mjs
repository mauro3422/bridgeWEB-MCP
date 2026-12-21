import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const load = name => import(pathToFileURL(resolve(process.argv[2] || 'dist', name+'.js')));
const {reuseReview} = await load("tool-reuse");
const {buildToolAudit} = await load("tool-audit");
const {getDefaultToolCatalog} = await load("tool-registry");
const tools = getDefaultToolCatalog();
const fields = ["meshName","evaluateModifiers"];
const result = reuseReview(tools,{fields},["blender"]);
console.log(tools.length,result);
assert(result.candidates.some(t=>t.tool==="blender_mesh_topology_audit" && t.action==="review-reuse"));
assert.equal(reuseReview(tools,{tool:"blender_mesh_topology_audit", fields:[...fields,"customDistance"]}).candidates[0].action,"review-extension");
assert.deepEqual(reuseReview(tools,{fields},["github"]).candidates,[]);
const tool = {name:"demo",description:"demo",inputSchema:{},metadata:{role:"fallback",family:"test",lifecycle:"stable"}};
for (const [calls,uniqueSessions,count] of [[3,1,0],[2,2,0],[3,2,1]]) {
 const item = buildToolAudit([tool],{sqliteAvailable:true,rows:[{tool:"demo",calls,uniqueSessions,okCalls:calls}]},{view:"all",limit:5});
 assert.equal(item.promotionReview.length,count);
}
for (const [name,role,action] of [["run_command","dedicated","identify-shared-operation"],["proxy","provider-proxy","inspect-provider-coverage"]]) {
 const item=buildToolAudit([{...tool,name,metadata:{...tool.metadata,role}}],{sqliteAvailable:true,rows:[{tool:name,calls:4,uniqueSessions:2,okCalls:4}]},{view:"all",limit:10});
 assert.equal(item.promotionReview[0].action,action);
}
console.log("reuse / extension / scope / promotion OK");