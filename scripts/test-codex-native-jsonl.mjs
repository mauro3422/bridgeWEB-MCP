import assert from "node:assert/strict";
import {createNativeJsonl} from "./codex-native-jsonl.mjs";
const make=(opts={})=>{const messages=[],faults=[];const p=createNativeJsonl({onMessage:x=>messages.push(x),onFault:x=>faults.push(x),...opts});return {p,messages,faults}};
const a=make(),line=Buffer.from(JSON.stringify({jsonrpc:"2.0",id:1,result:"ñ😀"})+"\r\n");
for(const byte of line)a.p.push(Buffer.from([byte]));a.p.end();assert.equal(a.messages[0].result,"ñ😀");assert.equal(a.faults.length,0);
const b=make({maxLineBytes:32,maxTotalBytes:64});b.p.push(Buffer.alloc(33,97));assert.deepEqual(b.faults,["line-limit"]);b.p.push(line);assert.equal(b.messages.length,0);
const c=make({maxLineBytes:32,maxTotalBytes:32});c.p.push(Buffer.alloc(33));assert.deepEqual(c.faults,["stdout-limit"]);
const d=make();d.p.push(Buffer.from('{"jsonrpc":"2.0"}'));d.p.end();assert.deepEqual(d.faults,["truncated-frame"]);
for(const data of [Buffer.from("bad\n"),Buffer.from("[]\n"),Buffer.from("{}\n"),Buffer.from([0xff,10]),Buffer.from("\n")]){const x=make();x.p.push(data);assert.equal(x.faults.length,1);assert.equal(x.messages.length,0)}
const e=make();e.p.push(Buffer.concat([line,line]));e.p.end();assert.equal(e.messages.length,2);
const f=make({onMessage:()=>{throw Error("private")}});f.p.push(line);assert.deepEqual(f.faults,["message-handler-failed"]);
const native=make();native.p.push(Buffer.from('{"id":1,"result":{}}\n{"method":"turn/completed","params":{}}\n'));native.p.end();assert.equal(native.messages.length,2);assert.equal(native.faults.length,0);
for(const x of [{jsonrpc:"1.0",id:1,result:{}},{id:1,result:{},error:{}},{method:"event",result:{}},{id:null,result:{}}]){const v=make();v.p.push(Buffer.from(JSON.stringify(x)+"\n"));assert.deepEqual(v.faults,["invalid-jsonrpc"])}
console.log("CODEX_NATIVE_JSONL_PASS");
