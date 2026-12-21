import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createContentNotesToolModule } from "../dist/tools/contentnotes-mcp.js";
import { createToolRegistry, getDefaultToolCatalog, createDefaultToolRegistry } from "../dist/tool-registry.js";
const executable="D:\\Dev\\ContentNotes\\.runtime\\releases\\current\\content-notes.exe";
const names=["workspace_summary","notes_search","note_read","graph_neighbors","outline_read"].map(n=>"contentnotes_"+n);
const catalog=getDefaultToolCatalog();const defaultRegistry=createDefaultToolRegistry({localResources:null});
for(const name of names){
 const t=catalog.filter(x=>x.name===name);
 assert.equal(t.length,1);assert.equal(t[0].metadata.role,"provider-proxy");assert.equal(t[0].metadata.family,"contentnotes-mcp");
 assert.equal(t[0].inputSchema.additionalProperties,false);assert.ok(defaultRegistry.riskSummary.readOnly.includes(name));
}
assert.equal(catalog.filter(x=>x.name.startsWith("contentnotes_")).length,5);
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"cn-bridge-qa-"));
try{
 const workspace=path.join(dir,"workspace.json");
 const b={schema:3,revision:0,next_id:4,folders:[{id:3,title:"Ciencia",members:[1,2],position:[-200,-150]}],title:"QA",notes:[{id:1,kind:"idea",title:"Astronomía",body:"Pregunta",pos:[0,0]},{id:2,kind:"script",title:"Guion",body:"Voz original",pos:[300,0],beat:{voice:"Voz aprobada",visual:"NO LEER",seconds:5,pause:1}}],edges:[{from:1,to:2,label:"desarrolla"}],script_order:[2]};
 await fs.writeFile(workspace,JSON.stringify(b));const before=await fs.readFile(workspace);
 const lease=path.join(dir,".contentnotes-editor.lock");await fs.writeFile(lease,"fixture-editor");
 const registry=createToolRegistry([createContentNotesToolModule({executable,workspace,timeoutMs:10000})]);
 const summary=await registry.call(names[0],{});assert.equal(summary.revision,0);assert.equal(summary.data.notes,2);assert.equal(summary.data.schema,3);assert.equal(summary.data.folders[0].title,"Ciencia");assert.equal(summary.data.write_enabled,false);assert.equal(summary.snapshot_id,undefined);
 const search=await registry.call(names[1],{query:"ASTRONOMÍA",limit:2,traceId:"fixture-trace"});assert.equal(search.data.total,1);assert.equal(search.data.notes[0].title,"Astronomía");
 assert.equal((await registry.call(names[2],{id:2})).data.note.body,"Voz original");
 assert.equal((await registry.call(names[3],{id:1})).data.neighbors[0].id,2);
 const outline=await registry.call(names[4],{});assert.equal(outline.data.total_seconds,6);assert.equal(outline.data.items[0].voice,"Voz aprobada");
 for(const input of [{workspace:"other.json"},{toolName:"apply_changes"},{allowWrite:true},{arguments:{}}])await assert.rejects(()=>registry.call(names[0],input),/Invalid ContentNotes/);
 await assert.rejects(()=>registry.call(names[1],{query:"a",limit:101}),/Invalid ContentNotes/);
 await assert.rejects(()=>registry.call(names[2],{id:99}),/rejected/);
 await assert.rejects(()=>registry.call(names[2],{id:0}),/Invalid ContentNotes/);
 const concurrent=await Promise.allSettled([registry.call(names[0],{}),registry.call(names[0],{}),registry.call(names[0],{})]);assert.equal(concurrent.filter(x=>x.status==="fulfilled").length,2);assert.match(concurrent.find(x=>x.status==="rejected").reason.message,/capacity/);
 const bad=createToolRegistry([createContentNotesToolModule({executable:workspace,workspace,timeoutMs:1000})]);await assert.rejects(()=>bad.call(names[0],{}),/launch failed|input failed|ended/);
 const timed=createToolRegistry([createContentNotesToolModule({executable,workspace,timeoutMs:1})]);await assert.rejects(()=>timed.call(names[0],{}),/timed out/);
 assert.deepEqual(await fs.readFile(workspace),before);assert.deepEqual((await fs.readdir(dir)).sort(),[".contentnotes-editor.lock","workspace.json"]);assert.equal(await fs.readFile(lease,"utf8"),"fixture-editor");
 console.log(JSON.stringify({catalogCount:catalog.length,contentnotesTools:5,readOnly:5,realStdioQueries:5,invalidArgumentsRejected:true,writeToolsAbsent:true,concurrencyBound:true,timeoutAndLaunchFailure:true,workspaceAndLeaseUnchanged:true}));
}finally{await fs.rm(dir,{recursive:true,force:true});}
