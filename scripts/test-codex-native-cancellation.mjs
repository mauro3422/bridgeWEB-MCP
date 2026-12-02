import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"native-cancel-")));
const launcher=fileURLToPath(new URL("./codex-scoped-launch.mjs",import.meta.url));
const fake=path.join(root,"fake.mjs");
const manifest=path.join(root,"manifest.json");
const taskKey="owned-cancel";
fs.writeFileSync(manifest,JSON.stringify({schema:"codex-native-same-task-v1",owner:root,profile:"mssr",tasks:[{taskKey,query:"cancel-fixture-a",limit:1},{taskKey,query:"cancel-fixture-b",limit:1}]}));
fs.writeFileSync(fake,[
'import readline from "node:readline";',
'import fs from "node:fs";',
'import path from "node:path";',
'import {spawn} from "node:child_process";',
'const mode=process.env.FIXTURE_MODE,threadId="11111111-1111-4111-8111-111111111111",turnId="22222222-2222-4222-8222-222222222222";',
'if(process.argv.includes("--version"))console.log("codex-cli 0.171.0");',
'else if(process.argv.includes("list"))console.log(JSON.stringify([{name:"MSSR",enabled:true}]));',
'else{',
' const rl=readline.createInterface({input:process.stdin}),emit=x=>console.log(JSON.stringify(x)),reply=(id,result)=>emit({id,result});',
' let hold=null;',
' rl.on("line",line=>{const x=JSON.parse(line),p=x.params;',
'  if(x.method==="initialize")reply(x.id,{});',
'  else if(x.method==="thread/start")reply(x.id,{thread:{id:threadId},model:"gpt-6-luna",approvalPolicy:"on-request",approvalsReviewer:"auto_review",sandbox:{type:"workspaceWrite"},cwd:p.cwd});',
'  else if(x.method==="mcpServerStatus/list")reply(x.id,{data:[{name:"MSSR",runtimeStatus:"connected",tools:{mssr_capability_search:{name:"mssr_capability_search"}},toolsError:null}],nextCursor:null});',
'  else if(x.method==="turn/start"){',
'   if(mode==="crash"){process.exit(17)}',
'   reply(x.id,{turn:{id:turnId}});emit({method:"turn/started",params:{threadId,turn:{id:turnId}}});',
'   let descendant=null;if(mode==="hung"){hold=setTimeout(()=>{},25000);descendant=spawn(process.execPath,["-e","setTimeout(()=>{},25000)"],{stdio:"ignore",windowsHide:true}).pid}',
'   fs.writeFileSync(path.join(process.cwd(),mode+".ready"),JSON.stringify({server:process.pid,descendant}));',
'  }else if(x.method==="turn/interrupt"&&mode!=="hung"){reply(x.id,{});emit({method:"turn/completed",params:{threadId,turn:{id:turnId,status:"interrupted"}}})}',
' });',
'}'
].join("\n"));
const base=["--profile","mssr","--cwd",root,"--codex-entry",fake,"--summary-only","--native-reuse-manifest",manifest];
const alive=pid=>{try{process.kill(pid,0);return true}catch(e){if(e.code==="ESRCH")return false;throw e}};
async function waitFor(fn,ms=15000){const deadline=Date.now()+ms;while(Date.now()<deadline){try{const v=fn();if(v)return v}catch(e){if(e.code!=="ENOENT"&&!(e instanceof SyntaxError))throw e}await delay(50)}throw Error("fixture-timeout")}
function args(mode){return [...base,"--native-reuse-phase","prepare","--native-reuse-checkpoint",path.join(root,mode+"-checkpoint.json"),"--native-reuse-receipt",path.join(root,mode+"-receipt.json"),"--native-reuse-cancel-file",path.join(root,mode+"-control.json")]}
function spawnFixture(mode){const child=spawn(process.execPath,[launcher,...args(mode)],{env:{...process.env,FIXTURE_MODE:mode},stdio:["ignore","pipe","pipe"],windowsHide:true});let out="",err="";child.stdout.on("data",b=>out+=b);child.stderr.on("data",b=>err+=b);const done=new Promise((resolve,reject)=>{child.once("error",reject);child.once("close",(code,signal)=>resolve({code,signal,out,err}))});return {child,done}}
try{
 for(const mode of ["cooperative",...(process.platform==="win32"?["hung"]:[])]){
  const control=path.join(root,mode+"-control.json"),checkpoint=path.join(root,mode+"-checkpoint.json");
  const {child,done}=spawnFixture(mode);
  try{
   const c=await waitFor(()=>JSON.parse(fs.readFileSync(control,"utf8")));
   const pids=await waitFor(()=>JSON.parse(fs.readFileSync(path.join(root,mode+".ready"),"utf8")));
   // Invalid run ID must never cancel another execution.
   fs.writeFileSync(control+".request",JSON.stringify({schema:"codex-native-cancel-request-v1",runId:"wrong"}));
   await delay(350);assert.equal(child.exitCode,null);
   fs.writeFileSync(control+".request",JSON.stringify({schema:"codex-native-cancel-request-v1",runId:c.runId}));
   let timer;const result=await Promise.race([done,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("cancel-timeout")),20000))]).finally(()=>clearTimeout(timer));
   assert.equal(result.code,130,result.out+" "+result.err);
   const r=JSON.parse(fs.readFileSync(path.join(root,mode+"-receipt.json"),"utf8"));
   assert.equal(r.status,"cancelled");assert.equal(r.cancellationSignal,"control-file");assert.equal(r.turnStarts,1);assert.equal(r.tasks.length,0);assert.equal(r.cleanup.processExited,true);assert.equal(r.cleanup.stdioClosed,true);
   assert.equal(r.cleanup.forced,mode==="hung");assert.equal(r.cleanup.interrupt,mode==="hung"?"unconfirmed":"acknowledged");
   assert(!fs.existsSync(checkpoint));assert(fs.existsSync(checkpoint+".prepare-claim"));
   await waitFor(()=>!alive(pids.server)&&(!pids.descendant||!alive(pids.descendant)),5000);
   console.log("OWNED_CANCEL_"+mode.toUpperCase()+"_PASS");
  }finally{if(child.exitCode===null&&child.signalCode===null){if(process.platform==="win32")spawnSync("taskkill.exe",["/pid",String(child.pid),"/t","/f"],{windowsHide:true});else child.kill("SIGKILL");await done}}
 }
 const crash=spawnSync(process.execPath,[launcher,...args("crash")],{env:{...process.env,FIXTURE_MODE:"crash"},encoding:"utf8",timeout:25000});
 assert.equal(crash.status,2,crash.stdout+" "+crash.stderr);
 const cr=JSON.parse(fs.readFileSync(path.join(root,"crash-receipt.json"),"utf8"));
 assert.equal(cr.status,"unavailable");assert.equal(cr.turnStarts,1);assert.equal(cr.cleanup.exitCode,17);
 const cp=path.join(root,"crash-checkpoint.json");
 assert(fs.existsSync(cp+".prepare-claim"));assert(!fs.existsSync(cp));
 const retry=spawnSync(process.execPath,[launcher,...base,"--native-reuse-phase","prepare","--native-reuse-checkpoint",cp,"--dry-run"],{env:{...process.env,FIXTURE_MODE:"crash"},encoding:"utf8",timeout:10000});
 assert.equal(retry.status,1);assert.match(retry.stderr,/already exists/);
 console.log("OWNED_CRASH_CLAIM_PASS");
 console.log("CODEX_NATIVE_CANCELLATION_PASS");
}finally{fs.rmSync(root,{recursive:true,force:true})}
