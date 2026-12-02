import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
const dist=path.resolve(process.argv[2]||"dist");
const moduleUri=pathToFileURL(path.join(dist,"tools/work-receipt.js")).href;
const processUri=pathToFileURL(path.join(dist,"tools/process-tools.js")).href;
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-work-receipt-"));
const env={...process.env,BRIDGE_MCP_METRICS_DIR:temp,BRIDGE_MCP_LOG_DIR:temp,BRIDGE_MCP_NOTICE_PERSISTENCE_ENABLED:"0"};
function child(code){
 const r=spawnSync(process.execPath,["--input-type=module","-e",code],{cwd:process.cwd(),env,encoding:"utf8",timeout:90000,windowsHide:true});
 assert.equal(r.status,0,r.stderr||String(r.error));
 return JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
}
try{
 const id="term_1796160000000_1",id2="term_1796160000000_2";
 const seed=child(`import {createWorkReceipt,updateWorkReceipt} from ${JSON.stringify(moduleUri)};
 const a=await createWorkReceipt({id:${JSON.stringify(id)},traceId:"test-trace",cwd:process.cwd(),startedAt:new Date().toISOString()});
 await updateWorkReceipt({...a,state:"spawned",pid:12345});
 const b=await createWorkReceipt({id:${JSON.stringify(id2)},traceId:null,cwd:process.cwd(),startedAt:new Date().toISOString()});
 await updateWorkReceipt({...b,state:"completed",pid:12345,completedAt:new Date().toISOString(),exitCode:0,command:"DO_NOT_PERSIST"});
 console.log(JSON.stringify({boot:a.runtimeBootId}));`);
 const recovered=child(`import {recoverWorkReceipt} from ${JSON.stringify(moduleUri)};
 console.log(JSON.stringify({pending:await recoverWorkReceipt(${JSON.stringify(id)}),done:await recoverWorkReceipt(${JSON.stringify(id2)}),bad:await recoverWorkReceipt("../private")}));`);
 assert.equal(recovered.pending.state,"recovery-required");
 assert.equal(recovered.pending.previousRuntime,true);
 assert.equal(recovered.pending.running,null);
 assert.equal(recovered.pending.canStop,false);
 assert.equal(recovered.pending.canSendInput,false);
 assert.equal(recovered.pending.receipt.runtimeBootId,seed.boot);
 assert.equal(recovered.done.state,"completed-receipt");
 assert.equal(recovered.done.receipt.exitCode,0);
 assert.equal(recovered.bad,null);
 assert.ok(!(await fs.readFile(path.join(temp,"work-receipts",id2+".json"),"utf8")).includes("DO_NOT_PERSIST"));
 const launched=child(`import {processToolModule} from ${JSON.stringify(processUri)};
 const r=await processToolModule.handlers.work_begin({command:"node -e \\"console.log('fixture')\\"",cwd:process.cwd(),timeoutMs:10000,traceId:"test-trace"});
 await new Promise(resolve=>setTimeout(resolve,1500));
 console.log(JSON.stringify(r));`);
 assert.equal(launched.receiptPersisted,true);
 const later=child(`import {processToolModule} from ${JSON.stringify(processUri)};
 const r=await processToolModule.handlers.work_peek({sessionId:${JSON.stringify(launched.id)}});
 let rejected=false;try{await processToolModule.handlers.work_feed({sessionId:${JSON.stringify(launched.id)},input:"unsafe"})}catch{rejected=true}
 console.log(JSON.stringify({r,rejected}));`);
 assert.equal(later.r.state,"completed-receipt");
 assert.equal(later.r.previousRuntime,true);
 assert.equal(later.r.receipt.exitCode,0);
 assert.equal(later.rejected,true);
 console.log(JSON.stringify({ok:true,priorBootReceipt:true,completedReceipt:true,realWorkBegin:true,readOnlyRecovery:true,replayNotPerformed:true}));
}finally{await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
