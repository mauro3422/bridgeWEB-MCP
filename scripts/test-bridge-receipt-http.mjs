import {openQueue} from './bridge-receipt-queue.mjs';
import {createServer} from 'node:http';
import {randomBytes,createHmac} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [job,trace] = process.argv.slice(2);
const root = mkdtempSync(join(tmpdir(),'bridge-event-'));
const key = randomBytes(32);
let count = 0;
const server = createServer(async(req,res)=>{
  let body='';
  for await (const chunk of req) body+=chunk;
  const h=req.headers;
  const mac=createHmac('sha256',key).update(h['webhook-id']+'.'+h['webhook-timestamp']+'.'+body).digest('base64');
  if(h['webhook-signature']!=='v1,'+mac) return res.writeHead(401).end();
  assert.equal(JSON.parse(body).eventId,h['webhook-id']);
  assert.deepEqual(JSON.parse(body).data,{job_id:job,exit_code:0});
  count++;
  res.writeHead(204).end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const open = t=>openQueue(join(process.env.BRIDGE_MCP_METRICS_DIR||'data','work-receipts'),
  join(root,'queue.db'),job,t,server.address().port,key);
let q=open(trace);
try {
  await q.subscribe();
  assert.equal(q.row().state,'active');
  q.close();
  q=open(trace);
  await q.scan();
  console.log('ARMED',job,q.row().state);
  const limit=Date.now()+90000;
  // Only observe queue status here. Receipt delivery is driven by fs.watch.
  while(q.row().state!=='sent' && Date.now()<limit) await new Promise(r=>setTimeout(r,100));
  assert.equal(q.row().state,'sent');
  q.close();
  q=open(trace);
  await q.subscribe();
  await q.scan();
  const wrong=open(trace+'-other');
  await wrong.subscribe();
  assert.equal(wrong.row().state,'active');
  wrong.cancel();
  await wrong.scan();
  assert.equal(wrong.row().state,'cancelled');
  wrong.close();
  assert.equal(count,1);
  console.log('PASS real receipt, signed HTTP 204, restart, isolation, cancellation, count',count,q.row().id);
} finally {
  server.close();
  q.close();
  rmSync(root,{recursive:true,force:true});
}
