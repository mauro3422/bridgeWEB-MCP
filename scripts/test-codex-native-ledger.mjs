import assert from "node:assert/strict";
import {nativeItemSignature,reconcileNativeLedger} from "./codex-native-ledger.mjs";
const threadId="01a20ebe-e6fb-79c2-af79-de2777bf578e",turnId="01a20ebe-f0e1-7443-9525-24b778f76d22",serverName="MSSR",toolName="mssr_capability_search";
const user={id:"u",type:"userMessage"},answer={id:"a",type:"agentMessage"},call={id:"m",type:"mcpToolCall",server:serverName,tool:toolName,status:"completed",arguments:{query:"fixture",limit:1},result:{content:[{type:"text",text:"synthetic"}]}};
const observed=[user,call,answer].map(nativeItemSignature),args={threadId,turnId,serverName,toolName,observed};
const ledger=(items=[user,call,answer],extra={})=>({thread:{id:threadId,turns:[{id:turnId,status:"completed",itemsView:"full",items,...extra}]}});
const check=(readback,overrides={})=>reconcileNativeLedger({...args,readback,...overrides});
assert.equal(check(ledger()).coverage,"full-ledger-reconciled");
assert.equal(check(ledger([user,{...call,arguments:{limit:1,query:"fixture"}},answer])).coverage,"full-ledger-reconciled");
for(const [readback,reason] of [
 [ledger([], {itemsView:"summary"}),"incomplete-final-ledger"],
 [ledger([], {status:"interrupted"}),"incomplete-final-ledger"],
 [ledger([user,answer]),"observed-item-missing"],
 [ledger([user,call,call,answer]),"duplicate-item"],
 [ledger([user,call,answer,{id:"c",type:"commandExecution"}]),"unexpected-action-count"],
 [ledger([user,call,answer,{id:"x",type:"unknownFutureAction"}]),"unexpected-action-count"],
 [ledger([user,{...call,status:"failed"},answer]),"unexpected-final-action"],
 [ledger([user,{...call,result:{content:[]}},answer]),"action-evidence-mismatch"],
 [ledger([user,{...call,arguments:{query:"other",limit:1}},answer]),"action-evidence-mismatch"],
 [{thread:{id:threadId,turns:[]}},"thread-turn-mismatch"]
]){const r=check(readback);assert.equal(r.coverage,"unverified");assert.equal(r.reason,reason)}
assert.equal(check(ledger(),{observed:[nativeItemSignature(user),nativeItemSignature(answer)]}).reason,"action-evidence-mismatch");
assert.equal(check(ledger(),{observed:[...observed,observed[0]]}).reason,"duplicate-item");
assert.equal(check(ledger(),{threadId:turnId}).reason,"thread-turn-mismatch");
assert(!JSON.stringify(observed).includes("synthetic"));assert(!JSON.stringify(observed).includes("fixture"));
console.log("CODEX_NATIVE_LEDGER_PASS");
