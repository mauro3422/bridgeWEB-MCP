import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),"bridge-general-assets-"));
process.env.NODE_ENV="test";
process.env.BRIDGE_MCP_TEST_ASSET_LOCALHOST="1";
process.env.BRIDGE_MCP_ALLOWED_ROOTS=[sandbox,process.cwd()].join(path.delimiter);
const testSource=process.env.BRIDGE_ASSET_TEST_SOURCE==="1";
const {assetFileDownloadHosts}=await import(testSource?"../src/tools/asset-file-tools.ts":"../dist/tools/asset-file-tools.js");
assert.deepEqual(assetFileDownloadHosts(""),["files.oaiusercontent.com","sdmntprbrazilsouth.oaiusercontent.com","sdmntprcentralus.oaiusercontent.com","sdmntpreastus3.oaiusercontent.com","sdmntpritalynorth.oaiusercontent.com"]);
assert.deepEqual(assetFileDownloadHosts(" files.oaiusercontent.com "),["files.oaiusercontent.com"]);
const {createDefaultToolRegistry}=await import(testSource?"../src/tool-registry.ts":"../dist/tool-registry.js");
const reg=createDefaultToolRegistry();
const schema=reg.tools.find(x=>x.name==="asset_import_files");
assert(schema,"asset_import_files not registered");
assert.deepEqual(schema._meta?.["openai/fileParams"],["files"]);
assert.equal(schema.annotations?.readOnlyHint,false);
assert.equal(schema.annotations?.destructiveHint,true);
assert.equal(schema.annotations?.openWorldHint,true);
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8bQAAAABJRU5ErkJggg==","base64");
const wav=Buffer.from("RIFFabcdWAVEfmt sample wav","ascii");
const mp4=Buffer.from([0,0,0,24,...Buffer.from("ftypmp42x"),0,0,0,0,1,2,3,4,5,6]);
const gif89=Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","base64");
const gif87=Buffer.concat([Buffer.from("GIF87a"),gif89.subarray(6)]);
// Compressed .blend-shaped fixture: importer transports bytes without opening Blender.
const compressedBlend=Buffer.from([0x28,0xb5,0x2f,0xfd,1,2,3,4,5,6]);
const body={"/img":png,"/audio":wav,"/video":mp4,"/gif89":gif89,"/gif87":gif87,"/blend":compressedBlend};
let requestCount=0;
const observedHosts=[];
const observedAcceptEncodings=[];
const server=http.createServer((req,res)=>{
 requestCount+=1;
 observedHosts.push(req.headers.host ?? "");
 observedAcceptEncodings.push(req.headers["accept-encoding"] ?? "");
 if(req.url==="/redirect"){res.writeHead(302,{location:"/img"}).end();return}
 if(req.url==="/oversize"){res.writeHead(200,{"content-length":String(512*1024*1024+1)}).end();return}
 if(req.url==="/encoded"){res.writeHead(200,{"content-encoding":"gzip"}).end(png);return}
 const data=body[req.url];if(!data){res.writeHead(404).end();return}
 res.writeHead(200,{"content-type":"application/octet-stream","content-length":String(data.length)});res.end(data);
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port;
const pinnedBase="http://asset-import-test.invalid:"+server.address().port;
const descriptors=[["/img","ref.png","image/png",png],["/audio","sound.wav","audio/wav",wav],["/video","clip.mp4","video/mp4",mp4]];
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
try {
 const files=descriptors.map(([route,n,m])=>({download_url:base+route,file_id:"file_"+n,mime_type:m,file_name:n}));
 const targets=descriptors.map(([route,n,m,b])=>({outputPath:path.join(sandbox,n),expectedSha256:sha(b),expectedBytes:b.length}));
 const manifestPath=path.join(sandbox,"asset-manifest.json");
 const done=await reg.call("asset_import_files",{files,targets,manifestPath});
 assert.equal(done.count,3);assert.equal(done.transport,"chatgpt-authorized-file-parameter");
 descriptors.forEach(([,n,,b])=>assert.deepEqual(fs.readFileSync(path.join(sandbox,n)),b));
 assert.equal(JSON.parse(fs.readFileSync(manifestPath,"utf8")).items.length,3);
 for(const [route,bytes,mime] of [["/gif89",gif89,"image/gif"],["/gif87",gif87,"application/octet-stream"]]){
  const outputPath=path.join(sandbox,route.slice(1)+".gif");
  const result=await reg.call("asset_import_files",{files:[{download_url:base+route,file_id:route,mime_type:mime}],targets:[{outputPath,expectedSha256:sha(bytes),expectedBytes:bytes.length}]});
  assert.equal(result.saved[0].mime,"image/gif");assert.deepEqual(fs.readFileSync(outputPath),bytes);
 }
 await assert.rejects(reg.call("asset_import_files",{files:[{download_url:base+"/gif89",file_id:"wrong-mime",mime_type:"image/png"}],targets:[{outputPath:path.join(sandbox,"wrong.gif")}]}),/Declared MIME differs/);
 assert(!fs.existsSync(path.join(sandbox,"wrong.gif")));
 const blendTarget=path.join(sandbox,"fixture.blend");
 const blend=await reg.call("asset_import_files",{files:[{download_url:base+"/blend",file_id:"blend-fixture",mime_type:"application/octet-stream",file_name:"fixture.blend"}],targets:[{outputPath:blendTarget,expectedBytes:compressedBlend.length,expectedSha256:sha(compressedBlend)}]});
 assert.equal(blend.saved[0].sha256,sha(compressedBlend));
 assert.deepEqual(fs.readFileSync(blendTarget),compressedBlend);
 const beforePreflight=requestCount;
 const dryTarget=path.join(sandbox,"dry-run","preview.png");
 const dryManifest=path.join(sandbox,"dry-run","manifest.json");
 const preflight=await reg.call("asset_import_files",{
  files:[{...files[0],download_url:pinnedBase+"/img?token=DRY_RUN_SECRET"}],
  targets:[{outputPath:dryTarget,expectedBytes:png.length,expectedSha256:sha(png)}],
  manifestPath:dryManifest,preflightOnly:true
 });
 assert.equal(preflight.policyPassed,true);
 assert.equal(preflight.downloadChecked,false);
 assert.equal(preflight.integrityVerified,false);
 assert.equal(preflight.sources[0].hostname,"asset-import-test.invalid");
 assert.equal(preflight.sources[0].expectedSha256,sha(png));
 assert(!JSON.stringify(preflight).includes("DRY_RUN_SECRET"));
 assert.equal(requestCount,beforePreflight,"preflight must not download");
 assert(!fs.existsSync(path.dirname(dryTarget)),"preflight must not create target directories");
 const mixedTargets=[path.join(sandbox,"first.png"),path.join(sandbox,"second.png")];
 const forbidden={...files[1],download_url:"https://oaisdmntprbrazilsouth.blob.core.windows.net/file?token=BLOCKED_SECRET"};
 for(const preflightOnly of [false,true]){
  await assert.rejects(reg.call("asset_import_files",{files:[files[0],forbidden],targets:mixedTargets.map(outputPath=>({outputPath})),preflightOnly}),
    e=>e.message.includes("hostname not allowlisted")&&!e.message.includes("BLOCKED_SECRET"));
 }
 assert.equal(requestCount,beforePreflight,"mixed rejected batch must not download its first item");
 assert(mixedTargets.every(p=>!fs.existsSync(p)));
 assert.equal(schema.inputSchema.properties.preflightOnly.type,"boolean");
 const beforeUnknownHost=requestCount;
 await assert.rejects(reg.call("asset_import_files",{files:[{download_url:"https://files.oaiusercontent.com.attacker.invalid/file?token=PRIVATE_TEST",file_id:"unknown-host"}],targets:[{outputPath:path.join(sandbox,"unknown.gif")}]}),e=>e.message.includes("files.oaiusercontent.com.attacker.invalid")&&!e.message.includes("PRIVATE_TEST")&&!e.message.includes("/file?"));
 assert.equal(requestCount,beforeUnknownHost);
 const pinnedTarget=path.join(sandbox,"pinned-dns.png");
 await reg.call("asset_import_files",{files:[{...files[0],download_url:pinnedBase+"/img"}],targets:[{outputPath:pinnedTarget,expectedSha256:sha(png)}]});
 assert.deepEqual(fs.readFileSync(pinnedTarget),png,"request must use the previously validated address even when the hostname has no DNS record");
 assert.equal(observedHosts.at(-1),"asset-import-test.invalid:"+server.address().port,"DNS pinning must preserve the original Host header");
 assert.equal(observedAcceptEncodings.at(-1),"identity","binary import must request untransformed source bytes");
 const encodedTarget=path.join(sandbox,"encoded.png");
 await assert.rejects(reg.call("asset_import_files",{files:[{...files[0],download_url:pinnedBase+"/encoded"}],targets:[{outputPath:encodedTarget}]}),/Encoded transfer responses are not accepted/);
 assert(!fs.existsSync(encodedTarget),"encoded responses must not be saved as if they were original file bytes");
 await assert.rejects(reg.call("asset_import_files",{files:[files[0]],targets:[targets[0]]}),/Existing destination/);
 await assert.rejects(reg.call("asset_import_files",{files:[files[0]],targets:[{outputPath:path.join(sandbox,"bad.png"),expectedSha256:"a".repeat(64)}]}),/SHA-256 differs/);
 assert(!fs.existsSync(path.join(sandbox,"bad.png")));
 await assert.rejects(reg.call("asset_import_files",{files:[{...files[0],mime_type:"audio/wav"}],targets:[{outputPath:path.join(sandbox,"bad-mime.png")}]}),/Declared MIME differs/);
 await assert.rejects(reg.call("asset_import_files",{files:[{...files[0],download_url:base+"/redirect"}],targets:[{outputPath:path.join(sandbox,"redirect.png")}]}),/Download rejected: 302/);
 await assert.rejects(reg.call("asset_import_files",{files:[{...files[0],download_url:base+"/oversize"}],targets:[{outputPath:path.join(sandbox,"oversize.png")}]}),/File exceeds/);
 await assert.rejects(reg.call("asset_import_files",{files:[files[0],files[1]],targets:[{outputPath:path.join(sandbox,"duplicate.png")},{outputPath:path.join(sandbox,"duplicate.png")}]}),/Duplicate destination/);
 const beforeBudgetCheck=requestCount;
 await assert.rejects(reg.call("asset_import_files",{files:[files[0],files[1],files[2]],targets:[
  {outputPath:path.join(sandbox,"budget-1.png"),expectedBytes:512*1024*1024},
  {outputPath:path.join(sandbox,"budget-2.wav"),expectedBytes:512*1024*1024},
  {outputPath:path.join(sandbox,"budget-3.mp4"),expectedBytes:1},
 ]}),/Declared batch byte budget exceeded/);
 assert.equal(requestCount,beforeBudgetCheck,"declared over-budget batch must be rejected before downloads");
 const rollbackTargets=[path.join(sandbox,"rollback.png"),path.join(sandbox,"rollback.wav")];
 await assert.rejects(reg.call("asset_import_files",{files:[files[0],files[1]],targets:[{outputPath:rollbackTargets[0]},{outputPath:rollbackTargets[1],expectedSha256:"b".repeat(64)}]}),/SHA-256 differs/);
 assert(rollbackTargets.every(p=>!fs.existsSync(p)),"failed batch must leave no partial destinations");
 assert(!fs.readdirSync(sandbox).some(name=>name.includes(".incoming-")),"failed batch must clean staged files");
 await assert.rejects(reg.call("asset_import_files",{files:[{...files[0],download_url:"http://169.254.169.254/"}],targets:[{outputPath:path.join(sandbox,"ssrf.png")}]}),/unsafe-url/);
 await assert.rejects(reg.call("asset_import_files",{files:[files[0]],targets:[{outputPath:path.join(os.tmpdir(),"bridge-asset-outside-policy.png")}]}),/outside bridge-mcp allowed roots/);
 await assert.rejects(reg.call("asset_import_files",{files:[files[0]],targets:[{outputPath:path.join(sandbox,"deny.png")}],overwrite:true}),/Overwrite intentionally unsupported/);
 console.log("asset_import_files PASS: PNG/GIF87a/GIF89a/WAV/MP4 byte-exact, explicit MIME mismatch rejected, hostname-only diagnostic, DNS-pinned connection/Host header, identity transfer, manifest, no-overwrite, SHA rollback, unsafe URL blocked, tool metadata");
} finally {await new Promise(r=>server.close(r));fs.rmSync(sandbox,{force:true,recursive:true});}
