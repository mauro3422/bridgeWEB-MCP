import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {z} from "zod/v4";
import {createPersonalEventHost} from "./mcp-event-host.js";
import {verifyWorkFollowGrant} from "./work-event-grants.js";
import {eventDefinition,eventRequest} from "./mcp-events.js";

export type EventHandler=(method:string,input:unknown)=>Promise<unknown>;
export function httpEvents(){
  // Local operator opt-in, scoped to this working directory. Never infer
  // approval from a discovery request or accept a path from the caller.
  const local=process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,"MauroPrime","bridge-events");
  const useLocal=process.env.BRIDGE_MCP_EVENTS_ENABLED===undefined && local &&
    existsSync(path.join(local,"root.txt")) &&
    readFileSync(path.join(local,"root.txt"),"utf8").trim()===process.cwd();
  if(!useLocal && process.env.BRIDGE_MCP_EVENTS_ENABLED===undefined &&
     existsSync(path.resolve(".runtime","events-discovery.enabled"))){
    let lists=0, attempts=0;
    let pendingOrigin:string|undefined;
    const host:EventHandler=async(method,input)=>{
      if(method==="events/list"){lists++;return {events:[eventDefinition]};}
      if(method==="events/subscribe"){
        attempts++;
        const request=z.object({name:z.literal(eventDefinition.name),
          arguments:z.object({job_id:z.string(),follow_grant:z.string()}),
          delivery:z.object({mode:z.literal("webhook"),url:z.string().max(4096)})}).safeParse(input);
        if(request.success && await verifyWorkFollowGrant(request.data.arguments.job_id,request.data.arguments.follow_grant)){
          const url=new URL(request.data.delivery.url);
          if(url.protocol==="https:" && !url.username && !url.password && !url.port) pendingOrigin=url.origin;
        }
      }
      throw Error("Discovery only: delivery is disabled");
    };
    return {host,start(){},async close(){},status:()=>({enabled:false,discovery:true,lists,attempts,pendingOrigin})};
  }
  if(!useLocal && process.env.BRIDGE_MCP_EVENTS_ENABLED!=="1") return;
  const keyFile=useLocal && local ? path.join(local,"store.key") : process.env.BRIDGE_MCP_EVENTS_KEY_FILE;
  const origins=useLocal ? ["https://connectors.api.openai.com"] : (process.env.BRIDGE_MCP_EVENTS_ORIGINS??"").split(",").map(x=>x.trim());
  if(!keyFile || !path.isAbsolute(keyFile) || origins.some(x=>!x.startsWith("https://") || new URL(x).origin!==x))
    throw Error("Expected absolute events key file and exact HTTPS origins");
  const host=createPersonalEventHost({
    subscriptionDbPath:path.resolve(process.env.BRIDGE_MCP_METRICS_DIR||"data","subscriptions.sqlite"),
    storeKey:readFileSync(keyFile),allowedOrigins:origins,
  });
  let running:Promise<void>|undefined;
  let timer:NodeJS.Timeout|undefined;
  let failures=0, delivered=0, subscribed=0, attempts=0;
  let lastError:string|undefined;
  function tick(){
    if(running) return;
    running=host.dispatch().then(n=>{delivered+=n;},()=>{failures++}).finally(()=>{running=undefined});
  }
  return {
    host:async(method:string,input:unknown)=>{
      if(method==="events/subscribe") attempts++;
      try {
        const result=await eventRequest(host,"personal",method,input);
        if(method==="events/subscribe"){subscribed++;lastError=undefined;}
        return result;
      } catch(error){
        if(method==="events/subscribe"){
          const reason=error instanceof Error?error.message:"";
          lastError=["Invalid subscription","Follow capability denied","Invalid callback","Invalid signing key","CallbackEndpointError","Access revoked"].includes(reason)?reason:"other";
        }
        throw error;
      }
    },
    status:()=>({enabled:true,failures,attempts,subscribed,delivered,lastError}),
    start(){ if(!timer){timer=setInterval(tick,5000);timer.unref();tick();} },
    async close(){clearInterval(timer);await running;host.close();}
  };
}

export function registerEvents(server:{setRequestHandler:(...args:any[])=>void},modern:boolean,host:EventHandler){
  const params=z.object({}).passthrough();
  for(const method of ["events/list","events/subscribe","events/unsubscribe"]){
    const handle=(input:unknown)=>host(method,input);
    if(modern) server.setRequestHandler(method,{params,result:params},handle);
    else server.setRequestHandler(z.object({method:z.literal(method),params:params.optional()}),
      (request:{params?:unknown})=>handle(request.params));
  }
}
