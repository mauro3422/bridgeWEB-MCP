import assert from "node:assert/strict";
import {createNativeReuseEvidence} from "./codex-native-reuse-evidence.mjs";
const serverName="MSSR",toolName="mssr_capability_search";
const thread=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0"),turn=n=>"22222222-2222-4222-8222-"+String(n).padStart(12,"0");
const response={data:[{name:serverName,runtimeStatus:"connected",tools:{[toolName]:{name:toolName}},toolsError:null}],nextCursor:null};
const cleanup={processExited:true,forced:false,exitCode:0,signal:null,stdioClosed:true};
const make=()=>createNativeReuseEvidence({serverName,toolName});
const fixture=n=>{
 const query="synthetic-isolation-"+n,taskKey="task-"+n,threadId=thread(n),turnId=turn(n);
 const expectedCall={arguments:{query,limit:1},resultEquals:{"/query":query}};
 const item={id:"call-"+n,type:"mcpToolCall",server:serverName,tool:toolName,status:"completed",arguments:expectedCall.arguments,result:{structuredContent:{query}},error:null};
 const readback={thread:{id:threadId,turns:[{id:turnId,status:"completed",itemsView:"full",items:[item],error:null}]}};
 return {query,taskKey,threadId,turnId,expectedCall,item,readback};
};
function start(s,f,override={}){
 s.acquire({taskKey:f.taskKey,threadId:f.threadId,expectedCall:f.expectedCall,response,elapsedMs:10,...override});s.begin(f);s.bindTurn(f);
}
function events(s,f){
 s.observe({method:"item/started",params:{threadId:f.threadId,turnId:f.turnId,item:f.item}});
 s.observe({method:"item/completed",params:{threadId:f.threadId,turnId:f.turnId,item:f.item}});
 s.observe({method:"thread/tokenUsage/updated",params:{threadId:f.threadId,turnId:f.turnId,tokenUsage:{total:{inputTokens:20,cachedInputTokens:8,outputTokens:2}}}});
 s.observe({method:"turn/completed",params:{threadId:f.threadId,turn:{id:f.turnId,status:"completed",error:null}}});
}
function complete(s,f){start(s,f);events(s,f);return s.verify(f)}
const a=fixture(1),b=fixture(2);
{
 const s=make();assert.equal(complete(s,a).receipt.argumentsMatched,1);assert.equal(complete(s,b).receipt.resultMatched,1);
 const r=s.finish({cleanup});assert.equal(r.taskCount,2);assert.equal(r.distinctThreads,2);assert.equal(r.distinctTurns,2);
 assert(!JSON.stringify(r).includes(a.query));assert(!JSON.stringify(r).includes(b.query));
 assert.throws(()=>s.finish({cleanup}),/finished/);
}
{
 const s=make();complete(s,a);assert.throws(()=>start(s,{...b,threadId:a.threadId}),/identity-conflict/);
 assert.throws(()=>start(s,b),/identity-conflict/);
}
{
 const s=make();complete(s,a);assert.throws(()=>start(s,{...b,taskKey:a.taskKey}),/identity-conflict/);
}
{
 const s=make();complete(s,a);s.acquire({...b,response,elapsedMs:10});s.begin(b);
 assert.throws(()=>s.bindTurn({...b,turnId:a.turnId}),/turn-response-identity-conflict/);
}
{
 const s=make();complete(s,a);start(s,b);
 assert.throws(()=>s.observe({method:"item/completed",params:{threadId:a.threadId,turnId:a.turnId,item:a.item}}),/foreign-thread-event/);
}
{
 const s=make();start(s,a);events(s,a);assert.throws(()=>s.verify({...a,readback:b.readback}),/ledger-thread-turn-mismatch/);
}
{
 const s=make();start(s,a);events(s,{...a,item:{...a.item,arguments:b.expectedCall.arguments}});
 const bad={...a,readback:{thread:{...a.readback.thread,turns:[{...a.readback.thread.turns[0],items:[{...a.item,arguments:b.expectedCall.arguments}]}]}}};
 assert.throws(()=>s.verify(bad),/strict-evidence-gate/);
}
{
 const s=make();assert.throws(()=>start(s,a,{response:{data:[],nextCursor:null}}),/readiness-unverified/);
}
{
 const s=make();complete(s,a);complete(s,b);assert.throws(()=>s.finish({cleanup:{...cleanup,exitCode:1}}),/cleanup/);
}
{
 const s=make();complete(s,a);assert.throws(()=>s.finish({cleanup}),/coverage/);
}
{
 const s=make();start(s,a);assert.throws(()=>s.observe({method:"item/completed",params:{threadId:a.threadId,turnId:a.turnId,item:null}}),/invalid-native-item/);
 assert.throws(()=>s.verify(a),/invalid-native-item/);
}
{
 const s=make();assert.throws(()=>start(s,a,{expectedCall:{arguments:{},resultEquals:{}}}),/invalid-strict-call/);
 assert.throws(()=>start(s,b),/invalid-strict-call/);
}
{
 const s=make();assert.throws(()=>start(s,{...a,threadId:"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"}),/identity-conflict/);
}
console.log("CODEX_NATIVE_REUSE_EVIDENCE_PASS");
