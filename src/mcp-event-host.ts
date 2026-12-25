import {createHash} from "node:crypto";
import {eventDefinition,signedHeaders,type EventHost} from "./mcp-events.js";
import {subscriptionStore} from "./mcp-subscription-store.js";
import {completionForSubscription,verifyWorkFollowGrant} from "./work-event-grants.js";
import {validatedWebhookPost,type AddressResolver} from "./validated-webhook-transport.js";

// Private single-operator mode: the random follow capability is a bearer
// principal scoped to exactly one work receipt. Neither openai/session nor
// the unprotected local MCP connection supplies a human identity.
export function createPersonalEventHost(options:{
  subscriptionDbPath:string;
  storeKey:Buffer;
  allowedOrigins:string[];
  resolver?:AddressResolver;
  // Tests may inject a receiver. Production uses the validated HTTPS transport.
  transport?:typeof validatedWebhookPost;
}):EventHost&{close():void;dispatch():Promise<number>} {
  if(options.allowedOrigins.length===0)throw Error("Missing callback allowlist");
  const origins=new Set(options.allowedOrigins);
  let cursor="";
  const post=options.transport??validatedWebhookPost;
  const store=subscriptionStore(options.subscriptionDbPath,options.storeKey);
  return {
    ...store,
    async dispatch(){
      const ids=store.scan(cursor);
      cursor=ids.length===64 ? ids[63]! : "";
      for(const id of ids) await store.locked(id,async()=>{
        const sub=store.read(id);
        if(!sub) return store.remove(id);
        if(await completionForSubscription(sub.job,sub.owner)) store.enqueue(id);
      });
      let sent=0;
      for(let count=0;count<16;count++){
        const item=store.claim();
        if(!item) break;
        await store.locked(item.id,async()=>{
          if(!item.current()) return;
          const sub=store.read(item.id);
          if(!sub || !origins.has(new URL(sub.url).origin)) return item.finish(403);
          const payload=await completionForSubscription(sub.job,sub.owner);
          if(!item.current() || !payload || Date.parse(sub.refreshBefore)<=Date.now()) return item.finish(403);
          const body=JSON.stringify({eventId:item.eventId,name:eventDefinition.name,...payload,cursor:null});
          let status=0;
          try {
            const headers=signedHeaders(sub,item.eventId,body);
            status=(await post(sub.url,body,headers,options.resolver)).status;
          } catch { /* Retry without logging callback data. */ }
          if(item.finish(status) && status>=200 && status<300) sent++;
          if(status===410) await store.remove(item.id);
        });
      }
      return sent;
    },
    owns:async(owner,job,grant)=>{
      if(!grant || owner!=="follow-"+createHash("sha256").update(grant).digest("hex"))return false;
      return verifyWorkFollowGrant(job,grant);
    },
    acceptsOrigin:origin=>origins.has(origin),
    verify:(url,body,headers)=>(options.transport??validatedWebhookPost)(url,body,headers,options.resolver),
  };
}
