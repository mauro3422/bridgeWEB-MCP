import assert from "node:assert/strict";
import https from "node:https";
import {EventEmitter} from "node:events";
import {isPublicWebhookIp,resolvePublicWebhookDestination,validatedWebhookPost} from "../dist/validated-webhook-transport.js";

for(const ip of ["1.1.1.1","8.8.8.8","9.9.9.9","2606:4700:4700::1111","2001:4860:4860::8888"])
  assert.equal(isPublicWebhookIp(ip),true,ip);
for(const ip of ["0.0.0.0","10.2.3.4","100.64.1.1","127.0.0.1","169.254.2.2",
  "172.16.1.1","192.0.0.9","192.0.2.3","192.168.1.1","198.18.0.1",
  "198.51.100.7","203.0.113.1","224.0.0.2","255.255.255.255",
  "::1","fe80::1","fc00::1","::ffff:8.8.8.8","2001:db8::1","2001::1","2002::1","3fff::1"])
  assert.equal(isPublicWebhookIp(ip),false,ip);

const address="https://receiver.bridge-example.org/callback";
const publicResolver=async()=>[{address:"8.8.8.8",family:4}];
const mixedResolver=async()=>[{address:"8.8.8.8",family:4},{address:"127.0.0.1",family:4}];
const resolved=await resolvePublicWebhookDestination(address,publicResolver);
assert.equal(resolved.address.address,"8.8.8.8");
for(const unsafe of [
  "http://receiver.bridge-example.org/callback","https://localhost/cb",
  "https://127.0.0.1/cb","https://receiver.bridge-example.org:444/cb",
  "https://user:pass@receiver.bridge-example.org/cb",
  "https://receiver.bridge-example.org/cb#frag",
  "https://receiver.local/cb"
]) await assert.rejects(resolvePublicWebhookDestination(unsafe,publicResolver));
await assert.rejects(resolvePublicWebhookDestination(address,mixedResolver),/not public/);
await assert.rejects(resolvePublicWebhookDestination(address,async()=>[{address:"2606:4700::1111",family:4}]),/not public/);
await assert.rejects(validatedWebhookPost(address,"x".repeat(270000),{},publicResolver),/body too large/);
await assert.rejects(validatedWebhookPost(address,"{}",{"X-a":"bad\r\nheader"},publicResolver),/header/);

const original=https.request;
let calls=0,requestOptions;
https.request=(url,options,onResponse)=>{
  calls++;
  requestOptions=options;
  assert.equal(url.hostname,"receiver.bridge-example.org");
  assert.equal(options.servername,url.hostname);
  assert.equal(options.agent,false);
  assert.equal(options.rejectUnauthorized,true);
  assert.equal(options.method,"POST");
  options.lookup(url.hostname,{},(err,ip,family)=>{
    assert.equal(err,null);assert.equal(ip,"8.8.8.8");assert.equal(family,4);
  });
  const req=new EventEmitter();
  req.end=body=>{
    assert.equal(body,"{}");
    const res=new EventEmitter();
    res.statusCode=calls===1?200:302;
    onResponse(res);
    queueMicrotask(()=>{res.emit("data",Buffer.from('{"challenge":"opaque"}'));res.emit("end");});
  };
  req.destroy=error=>req.emit("error",error);
  return req;
};
try {
  const a=await validatedWebhookPost(address,"{}",{"content-type":"application/json"},publicResolver);
  assert.deepEqual(a,{status:200,challenge:"opaque"});
  const b=await validatedWebhookPost(address,"{}",{"content-type":"application/json"},publicResolver);
  assert.equal(b.status,302);
  assert.equal(calls,2);
} finally {https.request=original;}
console.log("PASS IP/host SSRF rejection, public DNS pinning, preserved TLS hostname, no redirect or proxy, bounded body");
