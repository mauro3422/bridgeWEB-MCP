import assert from 'node:assert/strict';
import {randomBytes,createHmac,createHash} from 'node:crypto';
import {eventRequest,signedHeaders} from '../dist/mcp-events.js';
import {createWorkReceipt,updateWorkReceipt} from '../dist/tools/work-receipt.js';
import {issueWorkFollowGrant,verifyWorkFollowGrant,revokeWorkFollowGrant} from '../dist/work-event-grants.js';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const grantRoot=mkdtempSync(join(tmpdir(),'bridge-follow-'));
process.env.BRIDGE_MCP_METRICS_DIR=grantRoot;
const jobId='term_'+Date.now()+'_20';
const created=await createWorkReceipt({id:jobId,traceId:'grant-test-trace',cwd:grantRoot,startedAt:new Date().toISOString()});
await updateWorkReceipt({...created,pid:123,state:'spawned'});
const capability=await issueWorkFollowGrant(jobId,created.traceId,created.startedAt);
assert.equal(await verifyWorkFollowGrant(jobId,capability.followGrant),true);
assert.equal(await verifyWorkFollowGrant(jobId,randomBytes(32).toString('base64url')),false);

const key=randomBytes(32);
const delivery={mode:'webhook',url:'https://receiver.example.org/test'};
const base={name:'bridge.job.completed',arguments:{job_id:jobId,follow_grant:capability.followGrant},delivery};
const params={...base,delivery:{...delivery,secret:'whsec_'+key.toString('base64')}};
const saved=new Map();
let authorized=true, echo=false, revoked=false, calls=0;
const host={
  owns:async(owner,job,grant)=>authorized && owner==='follow-'+createHash('sha256').update(grant).digest('hex') && job===base.arguments.job_id && grant===capability.followGrant,
  acceptsOrigin:o=>o==='https://receiver.example.org',
  locked:(_,fn)=>fn(),
  read:id=>saved.get(id) ?? null,
  save:async sub=>saved.set(sub.id,sub),
  remove:async id=>saved.delete(id),
  verify:async(url,body,h)=>{
    calls++;
    const msg=[h['webhook-id'],h['webhook-timestamp'],body].join('.');
    assert.equal(h['webhook-signature'],'v1,'+createHmac('sha256',key).update(msg).digest('base64'));
    if(revoked) authorized=false;
    return {status:200,challenge:echo?JSON.parse(body).challenge:'x'};
  }
};
const add=(owner='me',p=params)=>eventRequest(host,owner,'events/subscribe',p);
const advertised=(await eventRequest(host,'me','events/list',{})).events[0];
assert.equal(advertised.name,base.name);
assert.ok(JSON.stringify(advertised.inputSchema).includes('follow_grant'));
assert.ok(!JSON.stringify(advertised.payloadSchema).includes('follow_grant'));
const stranger={...params,arguments:{...params.arguments,follow_grant:randomBytes(32).toString('base64url')}};
await assert.rejects(add('other',stranger),/Follow capability denied/);
await assert.rejects(add('me',{...params,delivery:{...params.delivery,url:'https://127.0.0.1/'}}),/callback/);
assert.equal(calls,0);
await assert.rejects(add(),e=>e.code===-32015);
echo=true; revoked=true;
await assert.rejects(add(),/revoked/);
assert.equal(saved.size,0);
authorized=true; revoked=false;
const sub=await add();
assert.equal(sub.id,(await add()).id);
assert.equal(saved.size,1);
await assert.rejects(eventRequest(host,'other','events/unsubscribe',{...base,arguments:stranger.arguments}),/Follow capability denied/);
assert.equal(saved.size,1);
await eventRequest(host,'me','events/unsubscribe',base);
assert.equal(saved.size,0);
console.log('PASS subscription, signed challenge, ownership, revocation, renewal and cancellation');

import {subscriptionStore} from '../dist/mcp-subscription-store.js';
const root=mkdtempSync(join(tmpdir(),'bridge-sub-'));
const file=join(root,'events.sqlite');
const storeKey=randomBytes(32);
let store=subscriptionStore(file,storeKey);
try {
  const result=await eventRequest({...host,...store},'me','events/subscribe',params);
  store.close();
  store=subscriptionStore(file,storeKey);
  assert.equal(store.read(result.id).secret,params.delivery.secret);
  assert.equal(readFileSync(file).includes(params.delivery.secret),false);
  assert.equal(store.read(result.id,Date.parse(result.refreshBefore)),null);
  const nextKey=randomBytes(32);
  const rotate={...params,ttlMs:120000,delivery:{...delivery,secret:'whsec_'+nextKey.toString('base64')}};
  const renew=async p=>eventRequest({...host,...store,verify:async(_,body)=>({
    status:200,challenge:JSON.parse(body).challenge
  })},'me','events/subscribe',p);
  await assert.rejects(renew({...rotate,ttlMs:-1}));
  const before=Date.now();
  const rotated=await renew(rotate);
  assert.equal(rotated.id,result.id);
  assert.ok(Date.parse(rotated.refreshBefore)>=before+120000);
  assert.ok(Date.parse(rotated.refreshBefore)<=Date.now()+120000);
  const until=store.read(result.id).previous.until;
  await renew({...rotate,ttlMs:null});
  store.close();
  store=subscriptionStore(file,storeKey);
  const current=store.read(result.id);
  assert.equal(current.previous.until,until);
  assert.ok(Date.parse(current.refreshBefore)<=Date.now()+3600000);
  for(const now of [until-1,until]) {
    const h=signedHeaders(current,'evt','{}',now);
    const keys=now<until?[nextKey,key]:[nextKey];
    assert.equal(h['webhook-signature'],keys.map(k=>'v1,'+createHmac('sha256',k)
      .update('evt.'+h['webhook-timestamp']+'.{}').digest('base64')).join(' '));
  }
  console.log('PASS requested lifetime and key rotation across restart');
  await eventRequest({...host,...store},'me','events/unsubscribe',base);
  assert.equal(store.read(result.id),null);
  const pair=await Promise.all([renew(params),renew(params)]);
  assert.equal(pair[0].id,pair[1].id);
  const entered=Promise.withResolvers();
  const release=Promise.withResolvers();
  const pending=eventRequest({...host,...store,verify:async(_,body)=>{
    entered.resolve();
    await release.promise;
    return {status:200,challenge:JSON.parse(body).challenge};
  }},'me','events/subscribe',params);
  await entered.promise;
  const cancel=eventRequest({...host,...store},'me','events/unsubscribe',base);
  release.resolve();
  await Promise.all([pending,cancel]);
  assert.equal(store.read(result.id),null);
  console.log('PASS concurrent refresh and unsubscribe during challenge');
  console.log('PASS encrypted SQLite reopen, expiry and removal');
} finally {store.close();rmSync(root,{recursive:true,force:true});}
assert.equal(await revokeWorkFollowGrant(jobId,capability.followGrant),true);
assert.equal(await verifyWorkFollowGrant(jobId,capability.followGrant),false);
await assert.rejects(add(),/Follow capability denied/);
rmSync(grantRoot,{recursive:true,force:true});
console.log('PASS scoped follow-only capability, revocation and no subscription replay');
