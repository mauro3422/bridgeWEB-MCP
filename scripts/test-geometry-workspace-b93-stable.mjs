// B9.3 accepted baseline gate. No writes to live dist or original Blender models.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import vm from "node:vm";
import {spawnSync} from "node:child_process";
import {pathToFileURL} from "node:url";
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const baseline="docs/geometry-lab/B93",raw=await fs.readFile(path.join(baseline,"manifest.json"));
assert.equal(hash(raw),"338a272899d59fd2e5359094af63e308c059e8cfa1858a383c17f36368e900a0");
const m=JSON.parse(raw);for(const f of m.files){const b=await fs.readFile(path.join(baseline,f.name));assert.equal(b.length,f.bytes);assert.equal(hash(b),f.sha256,f.name)}
const b8=await fs.readFile("docs/geometry-lab/B8/manifest.json");assert.equal(hash(b8),"a5271db1be2277f363e494b9b691aeedcac18b8138ddba892e08bc818deb84a3");
for(const f of JSON.parse(b8).files)assert.equal(hash(await fs.readFile(path.join("docs/geometry-lab/B8",f.name))),f.sha256);
const stage=await fs.mkdtemp(path.resolve(".mssr/runtime/b93-stability-")),compiled=path.join(stage,"compiled"),dist=path.join(stage,"dist");
function run(args,env={}){const r=spawnSync(process.execPath,args,{encoding:"utf8",env:{...process.env,...env},timeout:180000,maxBuffer:8*1024*1024,windowsHide:true});process.stdout.write(r.stdout||"");process.stderr.write(r.stderr||"");if(r.error)throw r.error;assert.equal(r.status,0,args.join(" "));return r.stdout}
const names=["viewer","viewer-depth","viewer-transform","viewer-pointer-menu","viewer-selection","viewer-styles","workspace"];
const liveBefore=await Promise.all(names.map(async n=>hash(await fs.readFile("dist/geometry-lab/"+n+".js"))));
const archiveOnly=process.argv.includes("--archive-only");
if(!archiveOnly){run(["node_modules/typescript/bin/tsc","--noEmit"]);run(["node_modules/typescript/bin/tsc","--outDir",compiled]);}
await fs.cp("dist",dist,{recursive:true,errorOnExist:true,force:false});
for(const n of names){const ref=await fs.readFile(path.join(baseline,n+".js.snapshot"));if(!archiveOnly){const current=await fs.readFile(path.join(compiled,"geometry-lab",n+".js"));assert.equal(hash(current),hash(ref),"Accepted compiled "+n+" changed; create a new version instead");}await fs.writeFile(path.join(dist,"geometry-lab",n+".js"),ref);}
const {WORKSPACE_HTML,WORKSPACE_URI,WORKSPACE_LEGACY_URI}=await import(pathToFileURL(path.join(dist,"geometry-lab/viewer.js")).href);
assert.equal(WORKSPACE_HTML,await fs.readFile(path.join(baseline,"workspace.mcp.html"),"utf8"));assert.equal(WORKSPACE_URI,m.primaryUri);assert.equal(WORKSPACE_LEGACY_URI,m.legacyUri);new vm.Script(WORKSPACE_HTML.match(/<script>([\s\S]*)<\/script>/)[1]);
console.log(JSON.stringify({baseline:"B9.3",archiveOnly,htmlByteIdentical:true,stage}));
const cube=path.join(baseline,"CubeGrid.json");
run(["scripts/test-geometry-workspace-occlusion.mjs",dist,cube]);
run(["scripts/test-geometry-workspace-perspective.mjs",dist,cube]);
const replay=process.argv.includes("--replay-owner-fixture");
let receipt;
if(replay){
 const original=path.resolve(".mssr/runtime/workspace-fixture-i7F1LB"),fixture=path.join(stage,"owner-replay");await fs.mkdir(fixture);
 const bytes=await fs.readFile(path.join(original,"region.json")),mesh=JSON.parse(bytes);assert.equal(hash(bytes),"9961c1e9823e3b188a9140187c8ead3edea68977c6035d67845d35bfe636cf7c");assert.equal(hash(await fs.readFile(path.join(original,"fixture.blend"))),mesh.sourceSha256);
 await fs.writeFile(path.join(fixture,"region.json"),bytes,{flag:"wx"});process.env.BRIDGE_MCP_METRICS_DIR=path.join(fixture,"data");
 const {workspaceImport,workspaceOpen,workspaceDraft}=await import(pathToFileURL(path.join(dist,"geometry-lab/workspace.js")).href);
 const a=await workspaceImport({snapshotPath:path.join(fixture,"region.json"),expectedSha256:hash(bytes)}),m=await workspaceOpen({snapshotId:a.snapshotId});assert.deepEqual([m.vertices.length,m.edges.length,m.faces.length],[9,12,4]);assert.equal(m.vertices.filter(v=>v.locked).length,8);
 const v=m.vertices.find(v=>!v.locked),move={id:v.id,xyz:[v.xyz[0],v.xyz[1],.35]},args={snapshotId:a.snapshotId,revision:a.revision,moves:[move]},draft=await workspaceDraft(args);assert.equal(draft.state,"DRAFT");assert.equal((await workspaceDraft(args)).draftId,draft.draftId);
 await assert.rejects(workspaceDraft({...args,revision:"0".repeat(64)}));await assert.rejects(workspaceDraft({...args,moves:[{id:m.vertices.find(v=>v.locked).id,xyz:[2,2,2]}]}));await assert.rejects(workspaceDraft({...args,moves:[move,move]}));await assert.rejects(workspaceOpen({snapshotId:"../private"}));await assert.rejects(workspaceImport({snapshotPath:path.join(fixture,"region.json"),expectedSha256:"0".repeat(64)}));
 assert.equal(hash(await fs.readFile(path.join(original,"fixture.blend"))),mesh.sourceSha256);const {bridgeMcpAppResources}=await import(pathToFileURL(path.join(dist,"mcp-app-resources.js")).href);const b1=JSON.parse(await fs.readFile("docs/geometry-lab/B1/manifest.json","utf8"));for(const f of b1.files)assert.equal(hash(await fs.readFile(path.join("docs/geometry-lab/B1",f.name))),f.sha256);assert.equal(hash(bridgeMcpAppResources.read(b1.resourceUri).text),b1.files.find(f=>f.name==="viewport.mcp.html").sha256);
 receipt={fixture};console.log(JSON.stringify({ownerReplay:true,freshOwnerExtraction:false,sourceUnchanged:true,negativeCases:5,B1Unchanged:true}));
}else{
 const output=run(["scripts/test-geometry-workspace.mjs",dist]);
 receipt=output.trim().split(/\r?\n/).map(l=>{try{return JSON.parse(l)}catch{return null}}).find(x=>x?.ok&&x.fixture);assert.ok(receipt?.fixture);
}
run(["scripts/test-geometry-workspace-browser.mjs",dist,cube],{BRIDGE_TEST_WORKSPACE_DEPTH:"1",BRIDGE_TEST_WORKSPACE_ORBIT:"1",BRIDGE_TEST_WORKSPACE_PERSPECTIVE:"1",BRIDGE_TEST_EVIDENCE_DIR:path.join(stage,"ab")});
run(["scripts/test-geometry-workspace-browser.mjs",dist,path.join(receipt.fixture,"region.json")],{BRIDGE_TEST_WORKSPACE_DEPTH:"",BRIDGE_TEST_WORKSPACE_ORBIT:"",BRIDGE_TEST_WORKSPACE_PERSPECTIVE:"1",BRIDGE_TEST_WORKSPACE_B3:"1",BRIDGE_TEST_WORKSPACE_B4:"1",BRIDGE_TEST_WORKSPACE_B8:"1"});
run(["scripts/test-mcp-apps-isolated.mjs",dist],{BRIDGE_TEST_WORKSPACE_FIXTURE:receipt.fixture,BRIDGE_TEST_WORKSPACE_DEPTH:"1",BRIDGE_TEST_WORKSPACE_PERSPECTIVE:"1"});
assert.deepEqual(await Promise.all(names.map(async n=>hash(await fs.readFile("dist/geometry-lab/"+n+".js")))),liveBefore,"Live viewer changed during gate; investigate concurrency");
console.log(JSON.stringify({ok:!replay,replayPassed:replay,stable:"B9.3",archiveOnly,stage,htmlSha256:hash(WORKSPACE_HTML),fixture:receipt.fixture,baselineVerified:true,orthoOracle:true,perspectiveOracle:true,blenderSnapshotDraft:true,freshOwnerExtraction:!replay,browser:true,mcpDualEra:true,liveDistUnchanged:true}));
