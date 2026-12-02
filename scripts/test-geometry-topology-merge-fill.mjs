import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.argv[2]),folder=await fs.mkdtemp(path.resolve(".mssr/runtime/bridge-merge-fill-"));
process.env.BRIDGE_MCP_METRICS_DIR=path.join(folder,"data");
const load=p=>import(pathToFileURL(p).href),hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const {workspaceImport,workspaceOpen}=await load(path.join(dist,"geometry-lab/workspace.js"));
const {workspaceTopologyPropose,workspaceTopologyOpen}=await load(path.join(dist,"geometry-lab/topology.js"));
const {createTopologyWorkflow}=await load(path.join(dist,"geometry-lab/topology-workflow.js"));
const ownerRoot="D:/Dev/blender-mcp",ownerDist=ownerRoot+"/.mssr/runtime/geometry-merge-fill-candidate/dist/src/tools",fixtures=ownerRoot+"/.mssr/runtime/geometry-lab-b9-FieyjQ",receiptsDir=ownerRoot+"/.mssr/runtime/topology-merge-fill-2VXZud";
const {blenderMeshTopologyCandidateTool:ct}=await load(path.join(ownerDist,"mesh-topology-candidate.js")),{blenderMeshRegionSnapshotTool:st}=await load(path.join(ownerDist,"mesh-region-snapshot.js"));
async function importMesh(n){const snapshotPath=path.join(fixtures,n+".json"),a=await workspaceImport({snapshotPath,expectedSha256:hash(await fs.readFile(snapshotPath))});return workspaceOpen({snapshotId:a.snapshotId})}
const cube=await importMesh("CubeGrid"),hole=await importMesh("CubeGrid-delete-face"),merge=cube.edges.find(e=>e.id==="e:65").vertices,boundary=hole.edges.filter(e=>e.locked).map(e=>e.id),m={snapshotId:cube.snapshotId,revision:cube.revision,operation:"merge-vertices",elementIds:merge},f={snapshotId:hole.snapshotId,revision:hole.revision,operation:"fill-boundary",elementIds:boundary};
const a=await workspaceTopologyPropose(m),b=await workspaceTopologyPropose(f);
for(const [p,raw] of [[a,m],[b,f]]){assert.equal((await workspaceTopologyPropose({...raw,elementIds:[...raw.elementIds].reverse()})).proposalId,p.proposalId);assert.equal((await workspaceTopologyOpen({proposalId:p.proposalId})).state,"PROPOSED");assert.equal(p.proposalId,hash(await fs.readFile(path.join(receiptsDir,p.operation+".json"))));}
await assert.rejects(workspaceTopologyPropose({...m,elementIds:[merge[0],merge[0]]}),/Duplicate/);
await assert.rejects(workspaceTopologyPropose({...m,elementIds:["v:0","v:55"]}),/adjacent/);
await assert.rejects(workspaceTopologyPropose({...m,snapshotId:hole.snapshotId,revision:hole.revision}),/Protected/);
await assert.rejects(workspaceTopologyPropose({...f,elementIds:boundary.slice(0,3)}),/Exact whole boundary/);
await assert.rejects(workspaceTopologyPropose({...f,elementIds:[...boundary.slice(0,3),"e:0"]}),/Exact whole boundary/);
await assert.rejects(workspaceTopologyPropose({...f,snapshotId:cube.snapshotId,revision:cube.revision}),/Exact whole boundary/);
await assert.rejects(workspaceTopologyPropose({...f,revision:"0".repeat(64)}),/Stale/);
console.log(JSON.stringify({proposalParity:2,negativeCases:7,folder}));
const owner={candidate:async args=>ct.handler(args),snapshot:async args=>st.handler(args)},workflow=createTopologyWorkflow(owner);
for(const [p,counts] of [[a,[55,107,54]],[b,[56,108,54]]]){
 const r=await workflow.prepare({proposalId:p.proposalId});assert.equal(r.state,"PREVIEW_READY");assert.equal(r.ownerReceipt.boundaryEdges,0);assert.deepEqual([r.ownerReceipt.vertices,r.ownerReceipt.edges,r.ownerReceipt.faces],counts);
 const v=await workflow.review({proposalId:p.proposalId});assert.deepEqual([v.vertices.length,v.edges.length,v.faces.length],counts);assert.ok(v.vertices.every(x=>x.locked));assert.equal(v.promoted,false);
 const approve={proposalId:p.proposalId,preparedSha256:r.preparedSha256,candidateSha256:r.candidateSha256,candidateSnapshotId:r.candidateSnapshotId,sourceRevision:r.sourceRevision,confirmed:true};await assert.rejects(workflow.approve({...approve,sourceRevision:"0".repeat(64)}),/mismatch/);assert.equal((await workflow.approve(approve)).state,"APPROVED_FOR_REVIEW");assert.equal((await workflow.prepare({proposalId:p.proposalId})).replayed,true);
 console.log(JSON.stringify({operation:p.operation,counts,candidateSnapshotId:r.candidateSnapshotId,ownerColdReopen:true,preview:true,approval:true,promoted:false}));
}
console.log(JSON.stringify({ok:true,folder,operations:2,sourceUnchanged:true}));
