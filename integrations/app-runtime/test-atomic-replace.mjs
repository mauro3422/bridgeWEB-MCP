import assert from "node:assert/strict";
import {replaceAtomic,RETRY_DELAYS} from "./atomic-replace.mjs";
const error=code=>Object.assign(Error(code),{code});
const delays=[],attempts=[];let checks=0;
const result=await replaceAtomic("tmp","active",{platform:"win32",beforeReplace:async()=>{checks++},rename:async(a,b)=>{assert.equal(a,"tmp");assert.equal(b,"active");attempts.push(1);if(attempts.length<3)throw error("EPERM")},sleep:async n=>delays.push(n)});
assert.equal(result.attempts,3);assert.equal(checks,3);assert.deepEqual(delays,[10,20]);
let tried=0;await assert.rejects(replaceAtomic("tmp","active",{platform:"win32",rename:async()=>{tried++;throw error("EACCES")},sleep:async()=>{}}),{code:"EACCES"});assert.equal(tried,RETRY_DELAYS.length+1);
for(const [platform,code] of [["linux","EPERM"],["win32","ENOENT"],["win32","ENOSPC"]]){let n=0;await assert.rejects(replaceAtomic("tmp","active",{platform,rename:async()=>{n++;throw error(code)},sleep:async()=>{throw Error("Unexpected retry")}}),{code});assert.equal(n,1)}
let guard=0,renames=0;await assert.rejects(replaceAtomic("tmp","active",{platform:"win32",beforeReplace:async()=>{if(++guard===2)throw Error("CAS conflict")},rename:async()=>{renames++;throw error("EPERM")},sleep:async()=>{}}),/CAS conflict/);assert.equal(renames,1);
console.log("PASS bounded Windows sharing retries, CAS before every attempt, permanent/non-Windows failure and exhaustion");
