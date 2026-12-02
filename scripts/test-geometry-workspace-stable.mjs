// B8 stability gate: isolated build, immutable baseline and real browser/MCP regressions.
// Run from repository root: node scripts/test-geometry-workspace-stable.mjs
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const baseline="docs/geometry-lab/B8";
const manifestBytes=await fs.readFile(path.join(baseline,"manifest.json"));
assert.equal(hash(manifestBytes),"a5271db1be2277f363e494b9b691aeedcac18b8138ddba892e08bc818deb84a3");
const manifest=JSON.parse(manifestBytes);
for(const f of manifest.files){const bytes=await fs.readFile(path.join(baseline,f.name));assert.equal(bytes.length,f.bytes);assert.equal(hash(bytes),f.sha256,f.name)}
const stage=await fs.mkdtemp(path.resolve(".mssr/runtime/b8-stability-"));
function run(args,env={}){const r=spawnSync(process.execPath,args,{encoding:"utf8",env:{...process.env,...env},timeout:120000,maxBuffer:8*1024*1024,windowsHide:true});process.stdout.write(r.stdout||"");process.stderr.write(r.stderr||"");if(r.error)throw r.error;assert.equal(r.status,0,args.join(" "));return r.stdout}
const compiled=path.join(stage,"compiled"),dist=path.join(stage,"dist");
run(["node_modules/typescript/bin/tsc","--noEmit"]);
run(["node_modules/typescript/bin/tsc","--outDir",compiled]);
await fs.cp("dist",dist,{recursive:true,errorOnExist:true,force:false});
for(const n of ["viewer.js","viewer-styles.js","viewer-selection.js","viewer-transform.js","viewer-pointer-menu.js"])await fs.copyFile(path.join(compiled,"geometry-lab",n),path.join(dist,"geometry-lab",n));
const get=async n=>import(pathToFileURL(path.join(dist,"geometry-lab",n)).href);
const {WORKSPACE_HTML,WORKSPACE_URI,WORKSPACE_LEGACY_URI}=await get("viewer.js");
assert.equal(WORKSPACE_HTML,await fs.readFile(path.join(baseline,"workspace.mcp.html"),"utf8"),"B8 HTML must remain byte-identical");
assert.equal(WORKSPACE_URI,manifest.primaryUri);assert.equal(WORKSPACE_LEGACY_URI,manifest.legacyUri);
new vm.Script(WORKSPACE_HTML.match(/<script>([\s\S]*)<\/script>/)[1]);
const {WORKSPACE_TRANSFORM_SCRIPT}=await get("viewer-transform.js");
const {WORKSPACE_SELECTION_SCRIPT}=await get("viewer-selection.js");
const ctx=vm.createContext({window:{addEventListener(){}},yaw:0,pitch:0,scale:1,draw(){},closeMenu(){},status(){},copy:x=>JSON.parse(JSON.stringify(x)),delta:(x,y)=>[x,y,0],rotate:x=>x});
const v=code=>JSON.parse(vm.runInContext("JSON.stringify("+code+")",ctx));
vm.runInContext(WORKSPACE_SELECTION_SCRIPT+WORKSPACE_TRANSFORM_SCRIPT,ctx);
assert.deepEqual(v('transformedPoint([1,2,3],[0,0,0],"g",0,2,[2,0,0])'),[3,2,3]);
assert.deepEqual(v('transformedPoint([2,3,4],[1,1,1],"s",0,2,[0,0,0])'),[3,3,4]);
assert.deepEqual(v('transformedPoint([2,3,4],[1,1,1],"s",null,2,[0,0,0])'),[3,5,7]);
for(const [axis,point,expected] of [[0,[0,1,0],[0,0,1]],[1,[0,0,1],[1,0,0]],[2,[1,0,0],[0,1,0]]]){const q=v('transformedPoint('+JSON.stringify(point)+',[0,0,0],"r",'+axis+',90,[0,0,0])');assert.ok(q.every((n,i)=>Math.abs(n-expected[i])<1e-12))}
assert.deepEqual(v('transformedPoint([1,2,3],[4,5,6],"r",null,0,[0,0,0])'),[1,2,3]);
vm.runInContext('var vertices=[{id:"a",xyz:[0,0,0],locked:true},{id:"b",xyz:[1,0,0]},{id:"c",xyz:[1,1,0]},{id:"d",xyz:[0,1,0]}],base={faces:[{id:"f",vertices:["a","b","c","d"]}],edges:[{id:"e",vertices:["a","b"]}]},selection=new Set(),elementSelection=new Set(),selectMode="vertex",selected=null,draft=null,composer=false,edit=true,modal=null,busy=false,drag=null,lastPointer=null,history=[],showVertices=true,showEdges=true,showFaces=true,hits=[[0,0,0],[30,0,0],[30,30,0],[0,30,0]],cv={width:100,clientWidth:100};function changed(){return []}',ctx);
vm.runInContext('applySelection(["a","b","c"],false)',ctx);assert.deepEqual(v("selectedFaces()"),[]);
vm.runInContext('applySelection(["d"],true)',ctx);assert.deepEqual(v("selectedFaces()"),["f"]);vm.runInContext('beginMove("g")',ctx);assert.equal(v("modal"),null);
vm.runInContext('applySelection(["b"],false);beginMove("g");modal.axis="x";modal.numeric=".25";previewMove()',ctx);assert.deepEqual(v("vertices[1].xyz"),[1.25,0,0]);vm.runInContext("finishMove(false)",ctx);assert.deepEqual(v("vertices[1].xyz"),[1,0,0]);assert.equal(v("history.length"),0);
vm.runInContext('applySelection(["b"],false);beginMove("g");modal.axis="x";modal.numeric=".25";previewMove();finishMove(true)',ctx);assert.equal(v("history.length"),1);assert.deepEqual(v("vertices[0].xyz"),[0,0,0]);
vm.runInContext('setSelectionMode("face");applySelection(["f"],false)',ctx);assert.deepEqual(v("selectedFaces()"),["f"]);assert.deepEqual(v("selectedIds()"),["a","b","c","d"]);assert.deepEqual(v('pickBox({x:-1,y:-1},{x:31,y:31})'),["f"]);assert.deepEqual(v('pickBox({x:1,y:1},{x:31,y:31})'),[]);
console.log(JSON.stringify({baseline:"B8",htmlByteIdentical:true,mathAndSelection:true,stage}));
const output=run(["scripts/test-geometry-workspace.mjs",dist]);
const receipt=output.trim().split(/\r?\n/).map(l=>{try{return JSON.parse(l)}catch{return null}}).find(x=>x?.ok&&x.fixture);
assert.ok(receipt?.fixture,"missing owner fixture receipt");
run(["scripts/test-geometry-workspace-browser.mjs",dist,path.join(receipt.fixture,"region.json")],{BRIDGE_TEST_WORKSPACE_B3:"1",BRIDGE_TEST_WORKSPACE_B4:"1",BRIDGE_TEST_WORKSPACE_B8:"1"});
run(["scripts/test-mcp-apps-isolated.mjs",dist],{BRIDGE_TEST_WORKSPACE_FIXTURE:receipt.fixture});
console.log(JSON.stringify({ok:true,stable:"B8",stage,htmlSHA256:hash(WORKSPACE_HTML),fixture:receipt.fixture,baselineVerified:true,mathAndSelection:true,blenderSnapshotDraft:true,browser:true,mcpDualEra:true,liveDistWritten:false}));
