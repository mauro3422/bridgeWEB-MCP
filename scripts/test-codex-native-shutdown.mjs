import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {shutdownNativeClient,waitNativeExit} from "./codex-native-shutdown.mjs";
const threadId="01a20ebe-e6fb-79c2-af79-de2777bf578e",turnId="01a20ebe-f0e1-7443-9525-24b778f76d22";
async function fixture(stubborn=false){
 const child=spawn(process.execPath,["-e",stubborn?"process.stdin.resume();setInterval(()=>{},1000);console.log('ready')":"process.stdin.resume();process.stdin.on('end',()=>process.exit(0));console.log('ready')"],{stdio:["pipe","pipe","ignore"],windowsHide:true});
 await once(child.stdout,"data");return child;
}
const force=child=>{assert(child.pid>0);assert(child.kill())};
let c=await fixture();let requests=0;
let r=await shutdownNativeClient({child:c,threadId,turnId,turnStarted:true,turnCompleted:true,requestInterrupt:()=>{requests++},forceOwnedProcess:force});
assert.equal(requests,0);assert(r.processExited);assert.equal(r.forced,false);assert.equal(r.exitCode,0);
c=await fixture();r=await shutdownNativeClient({child:c,threadId,turnId,turnStarted:true,requestInterrupt:ids=>{requests++;assert.deepEqual(ids,{threadId,turnId})},forceOwnedProcess:force});assert.equal(r.interrupt,"acknowledged");assert(r.processExited);assert.equal(requests,1);
c=await fixture(true);r=await shutdownNativeClient({child:c,threadId,turnId,turnStarted:true,requestInterrupt:()=>new Promise(()=>{}),forceOwnedProcess:force,interruptMs:30,exitMs:100,forceMs:1000});assert.equal(r.interrupt,"unconfirmed");assert(r.forced);assert(r.processExited);
c=await fixture();r=await shutdownNativeClient({child:c,threadId,turnId:null,turnStarted:true,requestInterrupt:()=>{throw Error("must not call")},forceOwnedProcess:force});assert.equal(r.interrupt,"unavailable");assert(r.processExited);
assert(await waitNativeExit(c,50));
console.log("CODEX_NATIVE_SHUTDOWN_PASS");
