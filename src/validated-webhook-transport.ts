import https from "node:https";
import {lookup} from "node:dns/promises";
import {isIP} from "node:net";

export type PublicAddress={address:string;family:4|6};
export type AddressResolver=(hostname:string)=>Promise<PublicAddress[]>;

function v4(address:string):number|null {
  if(!/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(address)) return null;
  const parts=address.split(".").map(Number);
  if(parts.some(n=>n>255 || n<0)) return null;
  return parts.reduce((acc,n)=>(((acc<<8)|n)>>>0),0);
}
function within(ip:number,base:string,bits:number){
  const b=v4(base);
  if(b===null) return false;
  const mask=bits===0?0:(0xffffffff << (32-bits))>>>0;
  return (ip&mask)===(b&mask);
}
function v6(address:string):number[]|null {
  if(isIP(address)!==6 || address.includes("%") || address.includes(".")) return null;
  const pieces=address.toLowerCase().split("::");
  if(pieces.length>2) return null;
  const left=pieces[0]?pieces[0].split(":"):[];
  const right=pieces[1]?pieces[1].split(":"):[];
  const missing=8-left.length-right.length;
  if((pieces.length===1 && missing!==0)||(pieces.length===2 && missing<1))return null;
  return [...left,...Array(missing).fill("0"),...right].map(x=>parseInt(x,16));
}
// Fail closed on all special-purpose, local, documentation, multicast and
// IPv4-mapped addresses. The allowlist is narrower than 'global unicast'.
export function isPublicWebhookIp(address:string):boolean {
  if(isIP(address)===4){
    const ip=v4(address);
    if(ip===null)return false;
    const deny:[string,number][]=[
      ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],
      ["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],
      ["192.0.2.0",24],["192.88.99.0",24],["192.168.0.0",16],
      ["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],
      ["224.0.0.0",4],["240.0.0.0",4],
    ];
    return !deny.some(([base,bits])=>within(ip,base,bits));
  }
  if(isIP(address)===6) {
    const p=v6(address);
    if(!p || p[0]<0x2000 || p[0]>0x3fff)return false;
    if(p[0]===0x2001 && (p[1]<=0x01ff || p[1]===0x0db8))return false;
    if(p[0]===0x2002)return false;
    if(p[0]===0x3fff && p[1]<0x1000)return false;
    return true;
  }
  return false;
}
function safeUrl(raw:string):URL {
  if(raw.length>4096)throw Error("Invalid webhook destination");
  let u:URL;
  try {u=new URL(raw);} catch {throw Error("Invalid webhook destination");}
  if(u.protocol!=="https:"||u.username||u.password||u.hash|| (u.port && u.port!=="443"))
    throw Error("Invalid webhook destination");
  const host=u.hostname.replace(/\.$/,"").toLowerCase();
  if(!host.includes(".")||isIP(host)!==0 ||
    /(?:^|\.)(?:localhost|local|internal|test|invalid|onion|arpa)$/.test(host))
    throw Error("Invalid webhook destination");
  return u;
}
export async function resolvePublicWebhookDestination(
  raw:string,
  resolver:AddressResolver=async host=>(await lookup(host,{all:true})).map(a=>({address:a.address,family:a.family as 4|6})),
) {
  const url=safeUrl(raw);
  const addresses=await resolver(url.hostname);
  if(!addresses.length || addresses.length>32 ||
     addresses.some(a=>(a.family!==4&&a.family!==6)||isIP(a.address)!==a.family||!isPublicWebhookIp(a.address)))
    throw Error("Webhook destination is not public");
  // Returned exact address must be used by the socket. Never resolve DNS again
  // inside the HTTPS connector (DNS-rebinding protection).
  return {url,address:addresses[0]};
}
export async function validatedWebhookPost(
  url:string,body:string,headers:Record<string,string>,
  resolver?:AddressResolver,
):Promise<{status:number;challenge?:string}> {
  if(Buffer.byteLength(body,"utf8")>256*1024)throw Error("Webhook body too large");
  for(const [key,value] of Object.entries(headers)) {
    if(!/^[A-Za-z0-9-]+$/.test(key) || /[\r\n]/.test(value))throw Error("Invalid webhook header");
  }
  const pinned=await resolvePublicWebhookDestination(url,resolver);
  return await new Promise((resolve,reject)=>{
    const req=https.request(pinned.url,{
      method:"POST",headers,
      agent:false,
      family:pinned.address.family,
      rejectUnauthorized:true,
      servername:pinned.url.hostname,
      lookup:((_host:string,_opts:unknown,cb:(err:Error|null,address:string,family:number)=>void)=>cb(null,pinned.address.address,pinned.address.family)) as unknown as typeof import("node:dns").lookup,
      signal:AbortSignal.timeout(10000),
    },res=>{
      const chunks:Buffer[]=[];
      let total=0;
      res.on("data",(data:Buffer)=>{
        total+=data.length;
        if(total>4096)req.destroy(Error("Webhook response too large"));
        else chunks.push(data);
      });
      res.on("end",()=>{
        let challenge:string|undefined;
        if(total<=4096){
          try {const response=JSON.parse(Buffer.concat(chunks).toString("utf8")) as {challenge?:unknown};
            if(typeof response.challenge==="string")challenge=response.challenge;
          }catch{ /* Non-JSON response is not a valid verification challenge. */ }
        }
        resolve({status:res.statusCode??0,challenge});
      });
      res.on("error",()=>reject(Error("Webhook response failed")));
    });
    req.on("error",()=>reject(Error("Webhook request failed")));
    req.end(body);
  });
}
