import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"media-evidence-"));
const originalEnv={...process.env};
process.env.BRIDGE_MEDIA_RECEIPT_DB=path.join(temp,"receipts.sqlite");
process.env.BRIDGE_MCP_ALLOWED_ROOTS=temp;
const dist=path.resolve(process.argv[2]||"dist");
const {registerMediaReceipts,recoverMediaEvidence}=await import(pathToFileURL(path.join(dist,"media-evidence.js")));
const {attachLocalImages}=await import(pathToFileURL(path.join(dist,"tools/image-tools.js")));
const py=process.env.BRIDGE_PYTHON_EXE||"python";
const python=(script,args=[])=>{const r=spawnSync(py,["-c",script,...args],{encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout.trim()};
try{
 const source=path.join(temp,"source.png");
 python("from PIL import Image; import sys; im=Image.new('RGBA',(128,96)); im.putdata([(x,y,(x+y)%256,255) for y in range(96) for x in range(128)]); im.save(sys.argv[1])",[source]);
 const inspected=await attachLocalImages({items:[{path:source}]});
 const item=inspected.attached[0], r=registerMediaReceipts([item])[0];
 const args={receipt:r.receipt,sha256:item.sha256,width:128,height:96,marks:[{id:1,kind:"rect",points:[[.25,.25],[.75,.75]]},{id:2,kind:"arrow",points:[[.2,.3],[.5,.5]]},{id:3,kind:"point",points:[[.5,.5]]},{id:4,kind:"pen",points:[[.1,.1],[.2,.3],[.8,.7]]}]};
 const data=await recoverMediaEvidence(args);
 assert.deepEqual(data.crops[0].pixelBounds,{x:32,y:24,width:64,height:48});assert.equal(data.__bridgeImages.length,4);assert.equal(data.originalModified,false);
 for(let i=0;i<4;i++){const m=data.crops[i], bytes=Buffer.from(data.__bridgeImages[i].data,"base64"),p=path.join(temp,"crop"+i+".png");assert.equal(m.sha256,createHash("sha256").update(bytes).digest("hex"));await fs.writeFile(p,bytes);assert.equal(python("from PIL import Image; import sys; im=Image.open(sys.argv[1]); print(','.join(map(str,im.getpixel((0,0)))))",[p]),[m.pixelBounds.x,m.pixelBounds.y,(m.pixelBounds.x+m.pixelBounds.y)%256,255].join(","))}
 // Same receipt usable in another process, without an in-memory registry.
 const child=spawnSync(process.execPath,["--input-type=module","-e","import {recoverMediaEvidence} from "+JSON.stringify(pathToFileURL(path.join(dist,"media-evidence.js")).href)+"; const r=await recoverMediaEvidence(JSON.parse(process.argv[1]));console.log(r.crops.length)",JSON.stringify(args)],{encoding:"utf8",env:process.env});assert.equal(child.status,0,child.stderr);assert.equal(child.stdout.trim(),"4");
 await assert.rejects(()=>recoverMediaEvidence({...args,receipt:"0".repeat(32)}),/receipt/i);
 await assert.rejects(()=>recoverMediaEvidence({...args,sha256:"0".repeat(64)}),/receipt/i);
 await assert.rejects(()=>recoverMediaEvidence({...args,width:127}),/dimensions/i);
 await assert.rejects(()=>recoverMediaEvidence({...args,marks:[args.marks[0],args.marks[0]]}),/Duplicate/);
 await assert.rejects(()=>recoverMediaEvidence({...args,marks:[{id:1,kind:"rect",points:[[-.1,0],[.4,.5]]}]}));
 const expired=registerMediaReceipts([item],Date.now()-25*3600000)[0];await assert.rejects(()=>recoverMediaEvidence({...args,receipt:expired.receipt}),/receipt/i);
 const deniedDir=path.join(temp,"only");await fs.mkdir(deniedDir);process.env.BRIDGE_MCP_ALLOWED_ROOTS=deniedDir;await assert.rejects(()=>recoverMediaEvidence(args),/allowed roots/);process.env.BRIDGE_MCP_ALLOWED_ROOTS=temp;
 const original=await fs.readFile(source);assert.equal(createHash("sha256").update(original).digest("hex"),item.sha256);
 python("from PIL import Image; import sys; Image.new('RGBA',(128,96),(9,8,7,255)).save(sys.argv[1])",[source]);await assert.rejects(()=>recoverMediaEvidence(args),/SHA-256 mismatch/);await fs.writeFile(source,original);
 for(let i=0;i<33;i++)registerMediaReceipts(Array(8).fill(item),Date.now()+i+1);
 await assert.rejects(()=>recoverMediaEvidence(args),/receipt/i);
 console.log("PASS: four annotation kinds, native pixel parity, cross-process persistence, SHA/receipt rejection, dimension validation, bounds, expiry, path policy recheck, changed original rejection, quota eviction");
}finally{for(const k of ["BRIDGE_MEDIA_RECEIPT_DB","BRIDGE_MCP_ALLOWED_ROOTS"]){if(originalEnv[k]===undefined)delete process.env[k];else process.env[k]=originalEnv[k]}await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100})}
