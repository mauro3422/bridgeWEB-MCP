import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.argv[2]),folder=await fs.mkdtemp(path.resolve(".mssr/runtime/delete-confirm-"));
process.env.BRIDGE_MCP_METRICS_DIR=path.join(folder,"data");
const load=p=>import(pathToFileURL(p).href),hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const {workspaceImport,workspaceOpen}=await load(path.join(dist,"geometry-lab/workspace.js"));
const {workspaceTopologyPropose}=await load(path.join(dist,"geometry-lab/topology.js"));
const {createTopologyWorkflow}=await load(path.join(dist,"geometry-lab/topology-workflow.js"));
const ownerRoot="D:/Dev/blender-mcp",ownerDist=ownerRoot+"/.mssr/runtime/geometry-delete-confirm-owner/dist/src/tools",fixtures=ownerRoot+"/.mssr/runtime/geometry-lab-b9-FieyjQ";
const {blenderMeshTopologyCandidateTool:ct}=await load(path.join(ownerDist,"mesh-topology-candidate.js")),{blenderMeshRegionSnapshotTool:st}=await load(path.join(ownerDist,"mesh-region-snapshot.js"));
async function importMesh(n){const snapshotPath=path.join(fixtures,n+".json"),a=await workspaceImport({snapshotPath,expectedSha256:hash(await fs.readFile(snapshotPath))});return workspaceOpen({snapshotId:a.snapshotId})}
const cube=await importMesh("CubeGrid"),hole=await importMesh("CubeGrid-delete-face"),base={snapshotId:cube.snapshotId,revision:cube.revision},v={...base,operation:"delete-vertex",elementIds:["v:42"]},e={...base,operation:"delete-edge",elementIds:["e:65"]};
const edge=cube.edges.find(x=>x.id==="e:65"),faceHasEdge=f=>f.vertices.some((a,i)=>[a,f.vertices[(i+1)%f.vertices.length]].slice().sort().join("|")===edge.vertices.slice().sort().join("|"));
await assert.rejects(workspaceTopologyPropose({...v,elementIds:["v:99999"]}),/Unknown vertex/);
await assert.rejects(workspaceTopologyPropose({...e,elementIds:["e:99999"]}),/Unknown edge/);
await assert.rejects(workspaceTopologyPropose({...v,elementIds:["v:42","v:43"]}));
await assert.rejects(workspaceTopologyPropose({...e,elementIds:["f:0"]}));
await assert.rejects(workspaceTopologyPropose({...v,snapshotId:hole.snapshotId,revision:hole.revision}),/Protected/);
await assert.rejects(workspaceTopologyPropose({...v,revision:"0".repeat(64)}),/Stale/);
const workflow=createTopologyWorkflow({candidate:a=>ct.handler(a),snapshot:a=>st.handler(a)});
for(const [raw,expected] of [[v,{vertices:55,edges:cube.edges.filter(x=>!x.vertices.includes("v:42")).length,faces:cube.faces.filter(f=>!f.vertices.includes("v:42")).length}],[e,{vertices:56,edges:107,faces:cube.faces.filter(f=>!faceHasEdge(f)).length}]]){
 const p=await workspaceTopologyPropose(raw),r=await workflow.prepare({proposalId:p.proposalId});assert.equal(r.state,"PREVIEW_READY");assert.equal(r.ownerReceipt.coldReopenVerified,true);assert.equal(r.promoted,false);assert.deepEqual([r.ownerReceipt.vertices,r.ownerReceipt.edges,r.ownerReceipt.faces],[expected.vertices,expected.edges,expected.faces]);
 const m=await workspaceOpen({snapshotId:r.candidateSnapshotId}),review=await workflow.review({proposalId:p.proposalId});assert.ok(review.vertices.every(x=>x.locked));assert.ok(m.edges.filter(x=>x.sourceFaceCount===1).length>=3);
 const key=xyz=>JSON.stringify(xyz),coord=new Map(cube.vertices.map(x=>[x.id,key(x.xyz)]));const loops=(f,map)=>{const l=f.vertices.map(x=>map.get(x));return l.map((_,i)=>l.slice(i).concat(l.slice(0,i)).join("|")).sort()[0]};
 const expectedFaces=cube.faces.filter(f=>raw.operation==="delete-vertex"?!f.vertices.includes("v:42"):!faceHasEdge(f)).map(f=>loops(f,coord)).sort(),newCoord=new Map(m.vertices.map(x=>[x.id,key(x.xyz)]));assert.deepEqual(m.faces.map(f=>loops(f,newCoord)).sort(),expectedFaces);
 assert.deepEqual(m.vertices.map(x=>key(x.xyz)).sort(),cube.vertices.filter(x=>raw.operation!=="delete-vertex"||x.id!=="v:42").map(x=>key(x.xyz)).sort());
 assert.equal((await workflow.prepare({proposalId:p.proposalId})).replayed,true);
 console.log(JSON.stringify({operation:raw.operation,counts:[expected.vertices,expected.edges,expected.faces],boundary:r.ownerReceipt.boundaryEdges,coldReopen:true,sourceUnchanged:r.originalSceneModified===false,promoted:false}));
}
assert.equal(hash(await fs.readFile(path.join(fixtures,"CubeGrid.blend"))),cube.sourceSha256);
console.log(JSON.stringify({ok:true,folder,negativeCases:6,sourceUnchanged:true}));
