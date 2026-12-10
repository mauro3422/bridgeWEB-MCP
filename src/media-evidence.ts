import crypto from "node:crypto";
import fs from "node:fs/promises";
import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { z } from "zod";
import { attachLocalImages } from "./tools/image-tools.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MEDIA_EVIDENCE_DECODER } from "./media-evidence-decoder.js";
const execInternal = promisify(execFile);

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RECEIPTS = 256, MAX_CROP_BYTES = 224 * 1024;
const sha = (bytes: Uint8Array | string) => crypto.createHash("sha256").update(bytes).digest("hex");
const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const tokenSchema = z.string().regex(/^[a-f0-9]{32}$/);
const pointSchema = z.tuple([z.number().finite().min(0).max(1), z.number().finite().min(0).max(1)]);
const markSchema = z.object({ id: z.number().int().positive().max(1000000), kind: z.enum(["rect","arrow","pen","point"]), points: z.array(pointSchema).min(1).max(64) }).strict().superRefine((m,c) => {
  if ((m.kind === "point" && m.points.length !== 1) || ((m.kind === "rect" || m.kind === "arrow") && m.points.length !== 2) || (m.kind === "pen" && m.points.length < 2)) c.addIssue({code:z.ZodIssueCode.custom,message:"Invalid point count for annotation kind"});
});
const recoverySchema = z.object({ receipt: tokenSchema, sha256: digestSchema, width: z.number().int().positive().max(32768), height: z.number().int().positive().max(32768), marks: z.array(markSchema).min(1).max(8) }).strict().superRefine((a,c) => {
  if(new Set(a.marks.map(m=>m.id)).size !== a.marks.length) c.addIssue({code:z.ZodIssueCode.custom,message:"Duplicate annotation IDs"});
  if(a.width*a.height>16_000_000)c.addIssue({code:z.ZodIssueCode.custom,message:"Source pixel limit exceeded"});
});
export const mediaEvidenceInputSchema = {
  type:"object", additionalProperties:false, required:["receipt","sha256","width","height","marks"],
  properties:{
    receipt:{type:"string",pattern:"^[a-f0-9]{32}$"},
    sha256:{type:"string",pattern:"^[a-f0-9]{64}$"},
    width:{type:"integer",minimum:1,maximum:32768},
    height:{type:"integer",minimum:1,maximum:32768},
    marks:{type:"array",minItems:1,maxItems:8,items:{
      type:"object",additionalProperties:false,required:["id","kind","points"],
      properties:{
        id:{type:"integer",minimum:1,maximum:1000000},
        kind:{type:"string",enum:["rect","arrow","pen","point"]},
        points:{type:"array",minItems:1,maxItems:64,items:{type:"array",minItems:2,maxItems:2,items:{type:"number",minimum:0,maximum:1}}}
      }
    }}
  }
};
type Stmt = {run(...args: (string|number)[]): unknown; get(...args: (string|number)[]): unknown};
type Db = {exec(s:string):void;prepare(s:string):Stmt;close():void};
const require=createRequire(import.meta.url);
function dbOpen():Db {
  const filename=path.resolve(process.env.BRIDGE_MEDIA_RECEIPT_DB || path.join(process.cwd(),".mssr","runtime","media-present-receipts.sqlite"));
  mkdirSync(path.dirname(filename),{recursive:true});
  const sqlite=require("node:sqlite") as {DatabaseSync:new(filename:string)=>Db};
  const db=new sqlite.DatabaseSync(filename);
  try{db.exec("PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS presentations (token_hash TEXT PRIMARY KEY, source_sha TEXT NOT NULL, source_path TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS presentation_expiry ON presentations(expires);");return db;}catch(e){db.close();throw e}
}
type Attached = Awaited<ReturnType<typeof attachLocalImages>>["attached"][number];
export function registerMediaReceipts(items:Attached[], now=Date.now()) {
  const db=dbOpen();
  try{
    db.exec("BEGIN IMMEDIATE");
    try{
      db.prepare("DELETE FROM presentations WHERE expires <= ?").run(now);
      const insert=db.prepare("INSERT INTO presentations(token_hash,source_sha,source_path,created,expires) VALUES(?,?,?,?,?)");
      const out=items.map(item=>{
        if(item.path.length>4096 || !digestSchema.safeParse(item.sha256).success)throw Error("Invalid inspected image receipt");
        const receipt=crypto.randomBytes(16).toString("hex");
        insert.run(sha(receipt),item.sha256,item.path,now,now+TTL_MS);
        return {receipt,receiptExpiresAt:new Date(now+TTL_MS).toISOString()};
      });
      db.prepare("DELETE FROM presentations WHERE token_hash IN (SELECT token_hash FROM presentations ORDER BY created DESC, rowid DESC LIMIT -1 OFFSET ?)").run(MAX_RECEIPTS);
      db.exec("COMMIT");return out;
    }catch(e){db.exec("ROLLBACK");throw e}
  }finally{db.close()}
}
function resolveReceipt(token:string,digest:string,now=Date.now()):string {
  const db=dbOpen();
  try{
    db.prepare("DELETE FROM presentations WHERE expires <= ?").run(now);
    const row=db.prepare("SELECT source_path, source_sha FROM presentations WHERE token_hash=? AND expires>?").get(sha(token),now) as {source_path:string,source_sha:string}|undefined;
    if(!row || row.source_sha!==digest)throw Error("Media presentation receipt expired, unknown or does not match source SHA. Present the original again.");
    return row.source_path;
  }finally{db.close()}
}
const cropSchema=z.object({markId:z.number().int(),kind:z.enum(["rect","arrow","pen","point"]),pixelBounds:z.object({x:z.number().int().nonnegative(),y:z.number().int().nonnegative(),width:z.number().int().positive(),height:z.number().int().positive()}).strict(),width:z.number().int().positive().max(768),height:z.number().int().positive().max(768),resized:z.boolean(),bytes:z.number().int().positive().max(MAX_CROP_BYTES),sha256:digestSchema}).strict();
export async function recoverMediaEvidence(raw:unknown){
  const args=recoverySchema.parse(raw);
  const source=resolveReceipt(args.receipt,args.sha256);
  // Reapply the existing path policy, byte cap, signature and exact source SHA.
  const inspected=await attachLocalImages({items:[{path:source,expectedSha256:args.sha256}]},{perImage:2*1024*1024,total:2*1024*1024});
  const bytes=Buffer.from(inspected.__bridgeImages[0].data,"base64");
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mauroprime-media-evidence-"));
  try{
    await fs.writeFile(path.join(temp,"source.bin"),bytes,{flag:"wx",mode:0o600});
    await fs.writeFile(path.join(temp,"request.json"),JSON.stringify({sha256:args.sha256,width:args.width,height:args.height,marks:args.marks}),{flag:"wx",mode:0o600});
    // Fixed internal decoder, not a caller-supplied executable, path or cwd.
    try { await execInternal(process.env.BRIDGE_PYTHON_EXE || "python",["-I","-c",MEDIA_EVIDENCE_DECODER,temp],{cwd:process.cwd(),timeout:20000,maxBuffer:64*1024,windowsHide:true}); }
    catch(error) { const e=error as {stderr?:string;message?:string};throw Error("Media evidence recovery failed: "+String(e.stderr||e.message||"decoder failure").slice(-800)); }
    const metadata=z.array(cropSchema).length(args.marks.length).parse(JSON.parse(await fs.readFile(path.join(temp,"result.json"),"utf8")));
    let total=0;
    const images=[];
    for(let i=0;i<metadata.length;i++){
      const m=metadata[i],expected=args.marks[i],b=m.pixelBounds;
      if(m.markId!==expected.id||m.kind!==expected.kind||b.x+b.width>args.width||b.y+b.height>args.height||m.width>b.width||m.height>b.height||m.resized!==(m.width!==b.width||m.height!==b.height))throw Error("Crop metadata mismatch");
      const p=path.join(temp,"crop-"+i+".png"),stat=await fs.stat(p);
      if(!stat.isFile()||stat.size!==m.bytes||stat.size>MAX_CROP_BYTES)throw Error("Crop size mismatch");
      const png=await fs.readFile(p);
      if(png.length!==m.bytes||sha(png)!==m.sha256||png.length<24||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||png.readUInt32BE(16)!==m.width||png.readUInt32BE(20)!==m.height)throw Error("Crop integrity mismatch");
      total+=png.length;if(total>8*MAX_CROP_BYTES)throw Error("Crop batch limit exceeded");
      images.push({type:"image",mimeType:"image/png",data:png.toString("base64")});
    }
    return {schema:"mauroprime-media-evidence-v1",sourceSha256:args.sha256,sourceWidth:args.width,sourceHeight:args.height,crops:metadata,totalBytes:total,originalModified:false,__bridgeImages:images};
  }finally{await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100})}
}
