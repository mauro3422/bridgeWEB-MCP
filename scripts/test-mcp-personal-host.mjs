import assert from "node:assert/strict";
import {randomBytes,createHmac} from "node:crypto";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createWorkReceipt,updateWorkReceipt} from "../dist/tools/work-receipt.js";
import {issueWorkFollowGrant,revokeWorkFollowGrant} from "../dist/work-event-grants.js";
import {createPersonalEventHost} from "../dist/mcp-event-host.js";
import {eventRequest} from "../dist/mcp-events.js";
const root=mkdtempSync(join(tmpdir(),"bridge-personal-events-"));
process.env.BRIDGE_MCP_METRICS_DIR=root;
const id="term_"+Date.now()+"_14";
const receipt=await createWorkReceipt({id,traceId:"event-host-test",cwd:root,startedAt:new Date().toISOString()});
await updateWorkReceipt({...receipt,state:"spawned",pid:123});
const proof=await issueWorkFollowGrant(id,receipt.traceId,receipt.startedAt);
const key=randomBytes(32);
const base={name:"bridge.job.completed",arguments:{job_id:id,follow_grant:proof.followGrant},
  delivery:{mode:"webhook",url:"https://receiver.example.org/mcp-events"}};
const params={...base,delivery:{...base.delivery,secret:"whsec_"+key.toString("base64")}};
let verified=0;
const deliveries=[];
const master=randomBytes(32);
const host=createPersonalEventHost({
  subscriptionDbPath:join(root,"subscriptions.sqlite"),storeKey:master,
  allowedOrigins:["https://receiver.example.org"],
  transport:async(url,body,headers)=>{
    verified++;
    assert.equal(url,params.delivery.url);
    assert.equal(headers["webhook-signature"],"v1,"+createHmac("sha256",key)
      .update([headers["webhook-id"],headers["webhook-timestamp"],body].join(".")).digest("base64"));
    if(!JSON.parse(body).challenge){
      deliveries.push(JSON.parse(body));
      return {status:deliveries.length===1?503:204};
    }
    return {status:200,challenge:JSON.parse(body).challenge};
  }
});
try {
  const first=await eventRequest(host,"request-label-not-auth","events/subscribe",params);
  assert.equal(verified,1);
  const second=await eventRequest(host,"different-label-same-bearer","events/subscribe",params);
  assert.equal(first.id,second.id);
  const sub=host.read(first.id);
  assert.equal(sub.job,id);
  assert.equal(sub.owner.startsWith("follow-"),true);
  assert.equal(readFileSync(join(root,"subscriptions.sqlite")).includes(params.delivery.secret),false);
  await assert.rejects(eventRequest(host,"x","events/subscribe",{
    ...params,delivery:{...params.delivery,url:"https://unauthorized.example.org/"}},
  ),/callback/);
  await eventRequest(host,"another-label","events/unsubscribe",base);
  assert.equal(host.read(first.id),null);
  const again=await eventRequest(host,"x","events/subscribe",params);
  assert.equal(again.id,first.id);
  assert.equal(await host.dispatch(),0);
  const timestamp=new Date().toISOString();
  await updateWorkReceipt({...receipt,state:"completed",pid:123,exitCode:7,completedAt:timestamp});
  assert.equal(await host.dispatch(),0);
  assert.equal(deliveries.length,1);
  await new Promise(resolve=>setTimeout(resolve,1100));
  assert.equal(await host.dispatch(),1);
  assert.deepEqual(deliveries[0],deliveries[1]);
  assert.deepEqual(deliveries[0],{eventId:deliveries[0].eventId,name:base.name,timestamp,data:{job_id:id,exit_code:7},cursor:null});
  assert.equal(await host.dispatch(),0);
  await eventRequest(host,"x","events/unsubscribe",base);
  await eventRequest(host,"x","events/subscribe",params);
  assert.equal(await revokeWorkFollowGrant(id,proof.followGrant),true);
  await assert.rejects(eventRequest(host,"x","events/subscribe",params),/Follow capability denied/);
  assert.equal(await host.dispatch(),0);
  assert.equal(deliveries.length,2);
  console.log("PASS signed retry,  personal event host, receipt proof as principal, signed challenge, encrypted persistence, revocation");
} finally {
  host.close();
  rmSync(root,{recursive:true,force:true});
}
