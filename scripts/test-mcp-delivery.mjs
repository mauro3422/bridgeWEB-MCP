import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {subscriptionStore} from '../dist/mcp-subscription-store.js';

const dir=mkdtempSync(join(tmpdir(),'delivery-'));
const key=randomBytes(32);
const open=()=>subscriptionStore(join(dir,'queue.sqlite'),key);
let db=open();
const sub={id:'a',owner:'test',job:'job',url:'https://example.invalid',secret:'fake',refreshBefore:new Date(500000).toISOString()};
try {
  assert.equal(db.enqueue('a',0),false);
  await db.save(sub);
  assert.ok(db.enqueue('a',0));
  const first=db.claim(0);
  db.close();
  db=open();
  await db.save({...sub,secret:'rotated'});
  assert.equal(db.claim(59999),null);
  const recovered=db.claim(60000);
  assert.equal(first.eventId,recovered.eventId);
  assert.equal(recovered.attempt,2);
  const peer=open();
  try {assert.equal(peer.claim(60000),null)} finally {peer.close()}
  assert.ok(recovered.finish(503,60000));
  assert.equal(db.claim(61999),null);
  assert.ok(db.claim(62000).finish(204));
  assert.equal(db.enqueue('a',63000),false);
  for(const status of [410,413]){
    await db.remove('a');
    await db.save(sub);
    assert.ok(db.enqueue('a',0));
    assert.ok(db.claim(0).finish(status,0));
    assert.equal(db.claim(400000),null);
  }
  await db.remove('a');
  await db.save(sub);
  db.enqueue('a',0);
  for(let i=0;i<6;i++)assert.ok(db.claim(i*20000).finish(429,i*20000));
  assert.equal(db.claim(400000),null);
  await db.remove('a');
  await db.save(sub);
  db.enqueue('a',0);
  const stale=db.claim(0);
  const fresh=db.claim(60000);
  assert.equal(stale.finish(200),false);
  await db.remove('a');
  assert.equal(fresh.finish(500),false);
  await db.save(sub);
  db.enqueue('a',0);
  assert.equal(db.claim(500000),null);
  console.log('delivery queue OK');
} finally { db.close(); rmSync(dir,{recursive:true,force:true}); }
