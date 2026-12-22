import {createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {z} from "zod/v4";
import {verifyWorkFollowGrant} from "./work-event-grants.js";

const name = "bridge.job.completed";
const jobId=z.string().regex(/^term_[0-9]{10,16}_[0-9]{1,12}$/);
const args = z.strictObject({job_id:jobId,follow_grant:z.string().regex(/^[A-Za-z0-9_-]{43}$/)});
const destination = z.strictObject({mode:z.literal("webhook"),url:z.string().max(4096)});
const identity = z.object({name:z.literal(name),arguments:args,delivery:destination});
const request = identity.extend({ttlMs:z.number().int().nonnegative().nullable().optional(),cursor:z.null().optional(),delivery:destination.extend({
  secret:z.string().regex(/^whsec_[A-Za-z0-9+/]{32,86}={0,2}$/)
})});
export const eventDefinition = {
  name,description:"A monitored Bridge job exited.",delivery:["webhook"],
  inputSchema:z.toJSONSchema(args),
  payloadSchema:z.toJSONSchema(z.strictObject({job_id:jobId,exit_code:z.number().int()}))
};
export type Subscription = {
  id:string; owner:string; job:string; url:string; secret:string; refreshBefore:string;
  previous?:{secret:string;until:number};
};
export interface EventHost {
  // Owner comes exclusively from verified transport credentials, never JSON-RPC metadata.
  owns(owner:string,job:string,followGrant:string):Promise<boolean>;
  acceptsOrigin(origin:string):boolean;
  // Must pin a public address at connect time, enforce TLS and reject redirects.
  verify(url:string,body:string,headers:Record<string,string>):Promise<{status:number;challenge?:string}>;
  // Serialize operations by id, including unsubscribe during callback verification.
  locked<T>(id:string,operation:()=>Promise<T>):Promise<T>;
  read(id:string):Subscription|null;
  save(sub:Subscription):Promise<void>;
  remove(id:string):Promise<void>;
}

export function signedHeaders(sub:Subscription,id:string,body:string,now=Date.now()) {
  const ts = String(Math.floor(now/1000));
  const secrets = [sub.secret];
  if (sub.previous && now < sub.previous.until) secrets.push(sub.previous.secret);
  const signature = secrets.map(secret => {
    const key = Buffer.from(secret.slice(6),"base64");
    return "v1,"+createHmac("sha256",key).update([id,ts,body].join(".")).digest("base64");
  }).join(" ");
  return {"content-type":"application/json","webhook-id":id,"webhook-timestamp":ts,
    "webhook-signature":signature,"X-MCP-Subscription-Id":sub.id};
}

export async function eventRequest(host:EventHost,owner:string,method:string,params:unknown) {
  if (!owner?.trim()) throw Error("Unauthenticated");
  if (method==="events/list") return {events:[eventDefinition]};
  const add = method==="events/subscribe";
  if (!add && method!=="events/unsubscribe") throw Error("Method not found");
  const parsed = (add ? request : identity).safeParse(params);
  if (!parsed.success) throw Error("Invalid subscription");
  const {delivery,arguments:{job_id:job,follow_grant:grant}} = parsed.data;
  // The unauthenticated local tunnel has no per-user principal. Authorization
  // comes from a proof minted ONLY when this exact work item was launched.
  // openai/session and owner labels must never bypass this proof.
  if(!await verifyWorkFollowGrant(job,grant)) throw Error("Follow capability denied");
  // A private tunnel has no verified human principal. In personal mode the
  // follow capability itself is the scope authority, not an arbitrary label.
  const scopedOwner="follow-"+createHash("sha256").update(grant).digest("hex");
  const url = delivery.url;
  const id = createHash("sha256").update(JSON.stringify([scopedOwner,url,name,job])).digest("hex");
  return host.locked(id,async()=>{
    if (!add) { await host.remove(id); return {}; }
    if (!await host.owns(scopedOwner,job,grant)) throw Error("Access denied");
    if (!URL.canParse(url)) throw Error("Invalid callback");
    const target = new URL(url);
    if (target.protocol!=="https:" || target.username || target.password || target.hash ||
        !host.acceptsOrigin(target.origin)) throw Error("Invalid callback");
    if (!("secret" in delivery) || typeof delivery.secret!=="string") throw Error("Missing secret");
    const secret = delivery.secret;
    const key = Buffer.from(secret.slice(6),"base64");
    if (key.length<24 || key.length>64 || "whsec_"+key.toString("base64")!==secret)
      throw Error("Invalid signing key");
    // Finite grants only. Omitted and null requests use our one-hour ceiling.
    const requested = "ttlMs" in parsed.data ? parsed.data.ttlMs : null;
    const ttl = typeof requested === "number" ? Math.min(3600000,requested) : 3600000;
    const sub:Subscription = {id,owner:scopedOwner,url,job,secret,refreshBefore:""};
    const challenge = randomBytes(32).toString("hex");
    const body = JSON.stringify({type:"verification",challenge});
    try {
      const reply = await host.verify(url,body,signedHeaders(sub,randomUUID(),body));
      const echo = Buffer.from(reply.challenge ?? "");
      if (!(reply.status>=200 && reply.status<300) || echo.length!==challenge.length ||
          !timingSafeEqual(echo,Buffer.from(challenge))) throw Error();
    } catch {
      throw Object.assign(Error("CallbackEndpointError"),{code:-32015,data:{reason:"challenge_failed"}});
    }
    if (!await verifyWorkFollowGrant(job,grant) || !await host.owns(scopedOwner,job,grant)) throw Error("Access revoked");
    const now = Date.now();
    const refreshBefore = sub.refreshBefore = new Date(now+ttl).toISOString();
    const old = host.read(id);
    if (old && Date.parse(old.refreshBefore)>now) {
      if (old.secret !== secret) {
        sub.previous = {secret:old.secret,until:now+60000};
      } else if (old.previous && old.previous.until>now) {
        sub.previous = old.previous;
      }
    }
    await host.save(sub);
    return {id,refreshBefore,cursor:null,truncated:false};
  });
}
