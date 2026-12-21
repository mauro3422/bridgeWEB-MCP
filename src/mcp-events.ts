import {createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {z} from "zod/v4";

const name = "bridge.job.completed";
const args = z.strictObject({job_id:z.string().regex(/^term_[0-9]{10,16}_[0-9]{1,12}$/)});
const destination = z.strictObject({mode:z.literal("webhook"),url:z.string().max(4096)});
const identity = z.object({name:z.literal(name),arguments:args,delivery:destination});
const request = identity.extend({cursor:z.null().optional(),delivery:destination.extend({
  secret:z.string().regex(/^whsec_[A-Za-z0-9+/]{32,86}={0,2}$/)
})});
export const eventDefinition = {
  name,description:"A monitored Bridge job exited.",delivery:["webhook"],
  inputSchema:z.toJSONSchema(args),
  payloadSchema:z.toJSONSchema(args.extend({exit_code:z.number().int()}))
};
export type Subscription = {
  id:string; owner:string; job:string; url:string; secret:string; refreshBefore:string;
};
export interface EventHost {
  // Owner comes exclusively from verified transport credentials, never JSON-RPC metadata.
  owns(owner:string,job:string):Promise<boolean>;
  acceptsOrigin(origin:string):boolean;
  // Must pin a public address at connect time, enforce TLS and reject redirects.
  verify(url:string,body:string,headers:Record<string,string>):Promise<{status:number;challenge?:string}>;
  // Serialize operations by id, including unsubscribe during callback verification.
  locked<T>(id:string,operation:()=>Promise<T>):Promise<T>;
  save(sub:Subscription):Promise<void>;
  remove(id:string):Promise<void>;
}

export function signedHeaders(sub:Subscription,id:string,body:string) {
  const ts = String(Math.floor(Date.now()/1000));
  const key = Buffer.from(sub.secret.slice(6),"base64");
  const signature = createHmac("sha256",key).update([id,ts,body].join(".")).digest("base64");
  return {"content-type":"application/json","webhook-id":id,"webhook-timestamp":ts,
    "webhook-signature":"v1,"+signature,"X-MCP-Subscription-Id":sub.id};
}

export async function eventRequest(host:EventHost,owner:string,method:string,params:unknown) {
  if (!owner?.trim()) throw Error("Unauthenticated");
  if (method==="events/list") return {events:[eventDefinition]};
  const add = method==="events/subscribe";
  if (!add && method!=="events/unsubscribe") throw Error("Method not found");
  const parsed = (add ? request : identity).safeParse(params);
  if (!parsed.success) throw Error("Invalid subscription");
  const {delivery,arguments:{job_id:job}} = parsed.data;
  const url = delivery.url;
  const id = createHash("sha256").update(JSON.stringify([owner,url,name,job])).digest("hex");
  return host.locked(id,async()=>{
    if (!add) { await host.remove(id); return {}; }
    if (!await host.owns(owner,job)) throw Error("Access denied");
    if (!URL.canParse(url)) throw Error("Invalid callback");
    const target = new URL(url);
    if (target.protocol!=="https:" || target.username || target.password || target.hash ||
        !host.acceptsOrigin(target.origin)) throw Error("Invalid callback");
    if (!("secret" in delivery) || typeof delivery.secret!=="string") throw Error("Missing secret");
    const secret = delivery.secret;
    const key = Buffer.from(secret.slice(6),"base64");
    if (key.length<24 || key.length>64 || "whsec_"+key.toString("base64")!==secret)
      throw Error("Invalid signing key");
    const refreshBefore = new Date(Date.now()+3600000).toISOString();
    const sub = {id,owner,url,job,secret,refreshBefore};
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
    if (!await host.owns(owner,job)) throw Error("Access revoked");
    await host.save(sub);
    return {id,refreshBefore,cursor:null,truncated:false};
  });
}
