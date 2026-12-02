import assert from "node:assert/strict";
import {bindNativeReadiness,assertNativeTurnReady} from "./codex-native-readiness.mjs";
const threadId="01a20ebe-e6fb-79c2-af79-de2777bf578e",serverName="MSSR",toolName="mssr_capability_search";
const server={name:serverName,runtimeStatus:"connected",toolsError:null,tools:{[toolName]:{name:toolName,inputSchema:{type:"object"}}}};
const args={threadId,serverName,toolName,elapsedMs:5};
const check=(data,nextCursor=null)=>bindNativeReadiness({...args,response:{data,nextCursor}});
const good=check([server]);assert(good.ready);assert.doesNotThrow(()=>assertNativeTurnReady({...args,readiness:good}));
for(const [data,cursor,reason] of [
 [[],null,"server-missing"],
 [[server,server],null,"ambiguous-server"],
 [[server,{...server,name:"other"}],null,"ambiguous-server"],
 [[server],"next","incomplete-catalog"],
 [[{...server,toolsError:"unavailable"}],null,"tools-error"],
 [[{...server,runtimeStatus:"starting"}],null,"not-connected"],
 [[{...server,runtimeStatus:null}],null,"not-connected"],
 [[{...server,tools:[]}],null,"invalid-catalog"],
 [[{...server,tools:{}}],null,"required-tool-missing"],
 [[{...server,tools:{[toolName]:null}}],null,"required-tool-missing"]
]){const s=check(data,cursor);assert.equal(s.ready,false);assert.equal(s.reason,reason);assert.throws(()=>assertNativeTurnReady({...args,readiness:s}));}
assert.equal(bindNativeReadiness({...args,response:null}).reason,"invalid-status");
assert.throws(()=>assertNativeTurnReady({...args,threadId:"01a20ebf-429c-73d1-84dd-487a4f0133b5",readiness:good}));
assert.throws(()=>assertNativeTurnReady({...args,toolName:"different",readiness:good}));
assert.throws(()=>assertNativeTurnReady({...args,serverName:"different",readiness:good}));
assert.throws(()=>bindNativeReadiness({...args,threadId:"invalid",response:{data:[server]}}));
assert(!JSON.stringify(good).includes("inputSchema"));
console.log("CODEX_NATIVE_READINESS_PASS");
