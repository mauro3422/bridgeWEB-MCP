// Preloaded only in the isolated HTTP test child. No network fallback.
import dns from "node:dns/promises";
import https from "node:https";
import {syncBuiltinESMExports} from "node:module";
import {EventEmitter} from "node:events";
import {appendFileSync} from "node:fs";
import {createHmac} from "node:crypto";
import assert from "node:assert/strict";
const fixture="receiver.example.org";
dns.lookup=async host=>{
  assert.equal(host,fixture);
  return [{address:"8.8.8.8",family:4}];
};
https.request=(url,options,receive)=>{
  assert.equal(url.hostname,fixture);
  const request=new EventEmitter();
  request.end=body=>{
    const h=options.headers;
    const mac=createHmac("sha256",Buffer.alloc(32,7))
      .update([h["webhook-id"],h["webhook-timestamp"],body].join(".")).digest("base64");
    assert.equal(h["webhook-signature"],"v1,"+mac);
    const message=JSON.parse(body);
    if(!message.challenge) appendFileSync(process.env.TEST_CAPTURE,body+"\n");
    const response=new EventEmitter();
    response.statusCode=200;
    receive(response);
    response.emit("data",Buffer.from(JSON.stringify({challenge:message.challenge})));
    response.emit("end");
  };
  return request;
};
syncBuiltinESMExports();
