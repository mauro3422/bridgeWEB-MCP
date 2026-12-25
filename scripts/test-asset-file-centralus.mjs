// Run in an isolated candidate with Node 22+:
// node --experimental-test-module-mocks --test scripts/test-asset-file-centralus.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";

test("Central US fileParams ingress preserves exact bytes and blocks disallowed inputs", async t => {
  const sandbox=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-centralus-candidate-"));
  const originalEnv={...process.env};
  const host="sdmntprcentralus.oaiusercontent.com";
  const sample=process.env.BRIDGE_CENTRALUS_FIXTURE_ZIP;
  // For QA we can supply the owner's independently verified file as a test fixture.
  // This fallback is a valid empty ZIP EOCD, never an OpenAI credential.
  const bytes=sample ? await fs.readFile(sample) : Buffer.from("504b0506000000000000000000000000000000000000","hex");
  const digest=createHash("sha256").update(bytes).digest("hex");
  const expires=encodeURIComponent(new Date(Date.now()+180000).toISOString());
  const syntheticSig="UNIT_TEST_FIXTURE_NO_CREDENTIAL";
  const signed="https://"+host+"/fixture/archive.zip?se="+expires+"&sp=r&sig="+syntheticSig;
  let answer=[{address:"93.184.216.34",family:4}];
  let resolverCalls=0;
  let requests=0;
  let httpStatus=200;
  let readbackUrl="";
  let requestBudget=0;
  const sensitiveUrlRegex=/UNIT_TEST_FIXTURE_NO_CREDENTIAL|\/fixture\/archive\.zip|redirect\.invalid/;
  t.mock.module("node:dns/promises",{namedExports:{lookup:async name=>{assert.equal(name,host);resolverCalls++;return answer;}}});
  t.mock.module("node:https",{defaultExport:{request:(url,options,received)=>{
    requests++;
    readbackUrl=url.href;
    assert.equal(options.method,"GET");
    assert.equal(options.headers["accept-encoding"],"identity");
    assert.equal(options.rejectUnauthorized,undefined,"use the normal TLS default, never disable verification");
    assert(url.protocol==="https:" && url.hostname===host);
    options.lookup(host,{all:true},(err,addresses)=>{assert.ifError(err);assert.deepEqual(addresses,answer);});
    const req=new EventEmitter();
    req.end=()=>{
      const response=Readable.from(httpStatus===200?[bytes]:[]);
      response.statusCode=httpStatus;
      response.headers=httpStatus===302?{location:"https://redirect.invalid/canary"}:{"content-length":String(requestBudget||bytes.length)};
      queueMicrotask(()=>received(response));
    };
    return req;
  }}});
  try{
    process.env.BRIDGE_MCP_ALLOWED_ROOTS=sandbox;
    delete process.env.BRIDGE_ASSET_FILE_HOSTS;
    delete process.env.BRIDGE_MCP_TEST_ASSET_LOCALHOST;
    const {assetFileToolModule,assetFileDownloadHosts}=await import("../dist/tools/asset-file-tools.js");
    assert.deepEqual(assetFileDownloadHosts(""),["files.oaiusercontent.com","sdmntprbrazilsouth.oaiusercontent.com",host,"sdmntpreastus3.oaiusercontent.com","sdmntpritalynorth.oaiusercontent.com"]);
    assert.deepEqual(assetFileDownloadHosts("files.oaiusercontent.com"),["files.oaiusercontent.com"]);
    const schema=assetFileToolModule.tools[0];
    assert.deepEqual(schema._meta["openai/fileParams"],["files"]);
    assert.equal(schema.annotations.destructiveHint,true);
    const invoke=assetFileToolModule.handlers.asset_import_files;
    const target={outputPath:path.join(sandbox,"candidate.zip"),expectedSha256:digest,expectedBytes:bytes.length};
    const file={file_id:"fixture-owner-approved-file",download_url:signed,mime_type:"application/octet-stream",file_name:"candidate.zip"};
    const call=(x={})=>invoke({files:[file],targets:[target],...x});
    const reject=(args,re)=>assert.rejects(call(args),err=>re.test(err.message)&&!sensitiveUrlRegex.test(err.message));

    const preflight=await call({preflightOnly:true});
    assert.equal(preflight.policyPassed,true);
    assert.equal(preflight.integrityVerified,false);
    assert.equal(preflight.downloadChecked,false);
    assert.equal(preflight.sources[0].hostname,host);
    assert(!sensitiveUrlRegex.test(JSON.stringify(preflight)));
    assert.equal(requests,0);

    const beforeBadUrl=resolverCalls;
    const badTarget=(n,extra={})=>({outputPath:path.join(sandbox,n),expectedSha256:digest,expectedBytes:bytes.length,...extra});
    await reject({targets:[badTarget("missing-sha.zip",{expectedSha256:undefined})]},/integrity-required/);
    await reject({targets:[badTarget("missing-size.zip",{expectedBytes:undefined})]},/integrity-required/);
    for(const value of [
      signed.replace("https:","http:"),
      signed.replace(host,host+".unrelated.invalid"),
      signed.replace(host,"other.oaiusercontent.com"),
      signed.replace(host,"192.168.0.1"),
      signed.replace(host,"[::1]"),
      signed.replace(host,"user@"+host),
      signed.replace(host,host+":4443"),
      signed.replace(host,host+"."),
      signed+"#fragment",
      signed.replace("&sp=r","&sp=rw"),
      signed.replace("&sig="+syntheticSig,""),
      signed+"&sig=second",
    ]){await reject({files:[{...file,download_url:value}]},/unsafe-url/);}
    await reject({files:[{...file,download_url:signed.replace(expires,encodeURIComponent("2000-01-01T00:00:00Z"))}]},/capability-expired/);
    process.env.BRIDGE_ASSET_FILE_HOSTS="files.oaiusercontent.com";
    await reject({},/hostname not allowlisted/);
    delete process.env.BRIDGE_ASSET_FILE_HOSTS;
    await reject({targets:[{...target,outputPath:path.join(sandbox,"..","bridge-centralus-outside.zip")}]},/outside bridge-mcp allowed roots/);
    assert.equal(resolverCalls,beforeBadUrl);
    assert.equal(requests,0);

    for(const addr of ["127.0.0.1","10.0.0.8","169.254.169.254","::1","fc00::1"]){
      answer=[{address:"93.184.216.34",family:4},{address:addr,family:addr.includes(":")?6:4}];
      await reject({},/Private \/ invalid DNS answer/);
    }
    assert.equal(requests,0);
    answer=[{address:"93.184.216.34",family:4}];
    httpStatus=302;
    await reject({targets:[badTarget("redirect.zip")]},/Download rejected: 302/);
    assert.equal(requests,1,"redirect must not make a second request");
    httpStatus=200;
    await reject({targets:[badTarget("wrong-sha.zip",{expectedSha256:"a".repeat(64)})]},/SHA-256 differs/);
    await reject({targets:[badTarget("wrong-size.zip",{expectedBytes:bytes.length+1})]},/File length differs/);
    requestBudget=512*1024*1024+1;
    await reject({targets:[badTarget("oversized.zip")]},/exceeds/);
    requestBudget=0;
    assert.deepEqual(await fs.readdir(sandbox),[]);
    const manifestPath=path.join(sandbox,"receipt.json");
    const result=await call({manifestPath});
    assert.equal(readbackUrl,signed,"signed query must reach first-party origin unchanged");
    assert.equal(result.saved[0].sha256,digest);
    assert.equal(result.saved[0].bytes,bytes.length);
    assert.deepEqual(await fs.readFile(target.outputPath),bytes);
    assert(!sensitiveUrlRegex.test(await fs.readFile(manifestPath,"utf8")));
    await reject({},/Existing destination/);
    console.log("CENTRALUS_REPLAY_PASS bytes="+bytes.length+" sha256="+digest+" requests="+requests+" signed-material=fixture-only");
  } finally {
    for(const key of ["BRIDGE_MCP_ALLOWED_ROOTS","BRIDGE_ASSET_FILE_HOSTS","BRIDGE_MCP_TEST_ASSET_LOCALHOST"]){
      if(Object.prototype.hasOwnProperty.call(originalEnv,key))process.env[key]=originalEnv[key];
      else delete process.env[key];
    }
    await fs.rm(sandbox,{force:true,recursive:true});
  }
});
