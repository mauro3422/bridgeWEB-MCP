import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {eventRequest} from '../dist/mcp-events.js';
const key=randomBytes(32);
const delivery={mode:'webhook',url:'https://receiver.example.org/test'};
const base={name:'bridge.job.completed',arguments:{job_id:'term_1797891103805_20'},delivery};
const params={...base,delivery:{...delivery,secret:'whsec_'+key.toString('base64')}};
const saved=new Map();
let authorized=true, echo=false, revoked=false, calls=0;
const host={
  owns:async(owner,job)=>authorized && owner==='me' && job===base.arguments.job_id,
  acceptsOrigin:o=>o==='https://receiver.example.org',
  locked:(_,fn)=>fn(),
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
assert.equal((await eventRequest(host,'me','events/list',{})).events[0].name,base.name);
await assert.rejects(add('other'),/denied/);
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
await eventRequest(host,'other','events/unsubscribe',base);
assert.equal(saved.size,1);
await eventRequest(host,'me','events/unsubscribe',base);
assert.equal(saved.size,0);
console.log('PASS subscription, signed challenge, ownership, revocation, renewal and cancellation');

import {subscriptionStore} from '../dist/mcp-subscription-store.js';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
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
  await eventRequest({...host,...store},'me','events/unsubscribe',base);
  assert.equal(store.read(result.id),null);
  console.log('PASS encrypted SQLite reopen, expiry and removal');
} finally {store.close();rmSync(root,{recursive:true,force:true});}
