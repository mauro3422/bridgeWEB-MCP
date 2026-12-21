// Isolated contract fixture. No network transport or production registration.
import {createHash, createHmac, randomUUID, timingSafeEqual} from 'node:crypto';
import {z} from 'zod/v4';

const name = 'bridge.job.completed';
const filter = z.strictObject({job_id:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/)});
const data = filter.extend({exit_code:z.number().int()});
const target = z.strictObject({mode:z.literal('webhook'),url:z.literal('https://receiver.example.com/test')});
const identity = z.strictObject({name:z.literal(name),arguments:filter,delivery:target});
const subscribe = identity.extend({cursor:z.null(),delivery:target.extend({secret:z.string().regex(/^whsec_[A-Za-z0-9+/]{32,86}={0,2}$/)})});
const schema = value => z.toJSONSchema(value);
export function fixture(owner, job, receive, now = Date.now) {
  const active = new Map();
  function post(sub, id, payload) {
    const body = JSON.stringify(payload);
    const ts = String(Math.floor(now()/1000));
    const mac = createHmac('sha256',sub.key).update([id,ts,body].join('.')).digest('base64');
    return receive(body,{'webhook-id':id,'webhook-timestamp':ts,'webhook-signature':'v1,'+mac,
      'X-MCP-Subscription-Id':sub.id,'Content-Type':'application/json'});
  }
  return {
    rpc(user, method, params) {
      if (!owner || user !== owner) throw Error('denied');
      if (method === 'events/list') return {events:[{name,description:'A monitored job exited.',
        delivery:['webhook'],inputSchema:schema(filter),payloadSchema:schema(data)}]};
      const add = method === 'events/subscribe';
      if (!add && method !== 'events/unsubscribe') throw Error('unknown method');
      const p = (add ? subscribe : identity).parse(params);
      if (p.arguments.job_id !== job) throw Error('denied');
      const id = createHash('sha256').update(JSON.stringify([owner,p.delivery.url,name,job])).digest('hex');
      if (!add) { active.delete(id); return {}; }
      const encoded = p.delivery.secret.slice(6);
      const key = Buffer.from(encoded,'base64');
      if (key.length < 24 || key.length > 64 || key.toString('base64') !== encoded) throw Error('invalid secret');
      const sub = {id,key,until:now()+60000,done:active.get(id)?.done ?? false};
      const challenge = randomUUID();
      const reply = post(sub,randomUUID(),{type:'verification',challenge});
      const echo = Buffer.from(reply?.challenge ?? '');
      if (!(reply?.status >= 200 && reply.status < 300) || echo.length !== challenge.length ||
          !timingSafeEqual(echo,Buffer.from(challenge))) throw Error('challenge failed');
      active.set(id,sub);
      return {id,refreshBefore:new Date(sub.until).toISOString(),cursor:null,truncated:false};
    },
    finish(user, jobId, code) {
      if (user !== owner || jobId !== job) return;
      for (const sub of active.values()) {
        if (sub.done || now() >= sub.until) continue;
        const payload = data.parse({job_id:job,exit_code:code});
        const eventId = randomUUID();
        sub.done = true;
        post(sub,eventId,{eventId,name,timestamp:new Date(now()).toISOString(),data:payload,cursor:null});
      }
    }
  };
}
