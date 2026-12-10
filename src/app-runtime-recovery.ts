import {open} from "node:fs/promises";
import path from "node:path";
import {z} from "zod";
const revision=z.string().regex(/^[a-f0-9]{64}$/),id=z.string().uuid();
const stamp=z.string().datetime({offset:true});
export const publicationIntent=z.object({schema:z.literal("mauroprime-app-publication-v1"),id,previous:z.union([revision,z.literal("absent")]),revision,operation:z.enum(["publish","rollback"]),createdAt:stamp}).strict();
export const publicationReceipt=publicationIntent.extend({state:z.literal("published"),verifiedAt:stamp,reconciled:z.literal(true).optional()}).strict();
export const lastGoodPointer=z.object({schema:z.literal("mauroprime-app-last-good-v1"),revision,publicationId:id}).strict();
export async function boundedRead(filename:string,max=128*1024){
 const h=await open(filename,"r");try{const stat=await h.stat();if(!stat.isFile()||stat.size>max)throw Error("File limit");const b=Buffer.alloc(max+1);let used=0;while(used<b.length){const r=await h.read(b,used,b.length-used,used);if(!r.bytesRead)break;used+=r.bytesRead}if(used>max)throw Error("File limit");return b.subarray(0,used)}finally{await h.close()}
}
export async function readJsonBounded(filename:string,max=4096):Promise<unknown>{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await boundedRead(filename,max)))}
export async function recoverLastGood<T extends {revision:string}>(filename:string,parse:(bytes:Uint8Array)=>T):Promise<T|null>{
 const dir=path.dirname(filename);
 try{
  const p=lastGoodPointer.parse(await readJsonBounded(path.join(dir,"last-good.json")));
  const receipt=publicationReceipt.parse(await readJsonBounded(path.join(dir,"journal",p.publicationId+".receipt.json")));
  const intent=publicationIntent.parse(await readJsonBounded(path.join(dir,"journal",p.publicationId+".intent.json")));
  if(receipt.id!==p.publicationId||intent.id!==p.publicationId||receipt.revision!==p.revision||intent.revision!==p.revision||receipt.previous!==intent.previous||receipt.operation!==intent.operation||receipt.createdAt!==intent.createdAt)throw Error("Receipt mismatch");
  const snapshot=parse(await boundedRead(path.join(dir,"history",p.revision+".json")));
  if(snapshot.revision!==p.revision)throw Error("History mismatch");
  return snapshot;
 }catch{return null}
}
