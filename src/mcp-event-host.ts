import {createHash} from "node:crypto";
import type {EventHost} from "./mcp-events.js";
import {subscriptionStore} from "./mcp-subscription-store.js";
import {verifyWorkFollowGrant} from "./work-event-grants.js";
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
}):EventHost&{close():void} {
  if(options.allowedOrigins.length===0)throw Error("Missing callback allowlist");
  const origins=new Set(options.allowedOrigins);
  const store=subscriptionStore(options.subscriptionDbPath,options.storeKey);
  return {
    ...store,
    owns:async(owner,job,grant)=>{
      if(!grant || owner!=="follow-"+createHash("sha256").update(grant).digest("hex"))return false;
      return verifyWorkFollowGrant(job,grant);
    },
    acceptsOrigin:origin=>origins.has(origin),
    verify:(url,body,headers)=>(options.transport??validatedWebhookPost)(url,body,headers,options.resolver),
  };
}
