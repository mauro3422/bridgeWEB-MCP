import {watch, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHmac, randomUUID} from 'node:crypto';

// Local integration harness. No user-provided destination or command text.
export function openQueue(dir, file, job, trace, port, key) {
  if (!/^term_\d{10,16}_\d{1,12}$/.test(job) || !trace || !Number.isInteger(port)) throw Error('scope');
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS jobs(
    job TEXT, trace TEXT, id TEXT UNIQUE, expires INTEGER, state TEXT,
    body TEXT, PRIMARY KEY(job,trace))`);
  const row = () => db.prepare('SELECT * FROM jobs WHERE job=? AND trace=?').get(job,trace);
  const change = (from,to) => db.prepare('UPDATE jobs SET state=? WHERE job=? AND trace=? AND state=?')
    .run(to,job,trace,from).changes;
  let running = false;
  async function scan() {
    if (running) return;
    const sub = row();
    if (!sub || !['active','pending'].includes(sub.state)) return;
    if (Date.now() >= sub.expires) return change(sub.state,'expired');
    if (sub.state === 'active') {
      const r = JSON.parse(readFileSync(join(dir,job+'.json'),'utf8'));
      if (r.schema !== 'bridge-work-receipt-v1' || r.id !== job || r.traceId !== trace ||
          r.state !== 'completed' || !Number.isInteger(r.exitCode) || !r.completedAt) return;
      const body = JSON.stringify({eventId:sub.id,name:'bridge.job.completed',
        timestamp:new Date(r.completedAt).toISOString(),data:{job_id:job,exit_code:r.exitCode},cursor:null});
      db.prepare("UPDATE jobs SET body=?,state='pending' WHERE id=? AND state='active'").run(body,sub.id);
    }
    if (!change('pending','sending')) return;
    running = true;
    try {
      const {id,body} = row();
      const ts = String(Math.floor(Date.now()/1000));
      const signature = createHmac('sha256',key).update([id,ts,body].join('.')).digest('base64');
      const res = await fetch('http://127.0.0.1:'+port+'/event',{method:'POST',body,
        redirect:'error',signal:AbortSignal.timeout(4000),headers:{'Content-Type':'application/json',
          'webhook-id':id,'webhook-timestamp':ts,'webhook-signature':'v1,'+signature,
          'X-MCP-Subscription-Id':job}});
      await res.body?.cancel();
      change('sending',res.ok?'sent':[410,413].includes(res.status)?'rejected':'pending');
    } finally {
      change('sending','pending');
      running = false;
    }
  }
  const watcher = watch(dir,(_,file)=> {
    if (!file || file===job+'.json') scan().catch(e=>console.error(e.name));
  });
  return {row,scan,subscribe(){
    db.prepare("INSERT OR IGNORE INTO jobs VALUES(?,?,?,?,'active',NULL)").run(job,trace,randomUUID(),Date.now()+300000);
    return scan();
  },cancel(){change('active','cancelled');change('pending','cancelled');},
  close(){if(running) throw Error('busy');watcher.close();db.close();}};
}
