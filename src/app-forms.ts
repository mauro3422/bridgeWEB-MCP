import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {mkdirSync} from "node:fs";
import path from "node:path";
import {z} from "zod";
import {FORM_DEFINITION} from "./app-forms-resource.js";
export const FORM_OPEN="app_forms_open",FORM_RECEIVE="app_forms_receive";
const id=z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/),revision=z.string().regex(/^[a-f0-9]{64}$/);
const form=JSON.parse(FORM_DEFINITION) as {schema:string,appId:string,formId:string,revision:string,title:string,submitLabel:string,fields:Array<{id:string,kind:string,initial:unknown,maxLength?:number,required?:boolean,min?:number,max?:number,step?:number,options?:Array<{value:string,label:string}>}>};
const envelope=z.object({schema:z.literal("mauroprime-form-proposal-v1"),proposalId:id,appId:z.string().max(40),formId:z.string().max(40),revision,values:z.record(z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),z.union([z.string().max(1200),z.number().finite(),z.boolean()])),intent:z.literal("review-proposal"),writes:z.literal(false)}).strict();
export const formReceiveSchema={type:"object",additionalProperties:false,required:["schema","proposalId","appId","formId","revision","values","intent","writes"],properties:{traceId:{type:"string",minLength:6,maxLength:128},schema:{const:"mauroprime-form-proposal-v1"},proposalId:{type:"string",pattern:"^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$"},appId:{const:form.appId},formId:{const:form.formId},revision:{type:"string",pattern:"^[a-f0-9]{64}$"},values:{type:"object",additionalProperties:false,required:form.fields.map(f=>f.id),properties:Object.fromEntries(form.fields.map(f=>[f.id,f.kind==="text"?{type:"string",maxLength:f.maxLength}:f.kind==="checkbox"?{type:"boolean"}:f.kind==="select"?{type:"string",enum:f.options!.map(o=>o.value)}:{type:"number",minimum:f.min,maximum:f.max}]))},intent:{const:"review-proposal"},writes:{const:false}}};
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
export function formOpen(args:unknown){z.object({}).strict().parse(args);return {schema:"mauroprime-form-open-v1",source:"builtin",writes:false,form:structuredClone(form)}}
export function canonicalProposal(raw:unknown){
 const p=envelope.parse(raw);
 if(p.appId!==form.appId||p.formId!==form.formId||p.revision!==form.revision)throw Error("Stale or mismatched form revision");
 if(Object.keys(p.values).length!==form.fields.length)throw Error("Invalid values shape");
 const values:Record<string,string|number|boolean>={};
 for(const f of form.fields){
  if(!Object.hasOwn(p.values,f.id))throw Error("Missing field");
  const v=p.values[f.id];
  if(f.kind==="text"){if(typeof v!=="string"||v.length>f.maxLength!||(f.required&&!v.trim()))throw Error("Invalid text")}
  else if(f.kind==="checkbox"){if(typeof v!=="boolean")throw Error("Invalid checkbox")}
  else if(f.kind==="select"){if(typeof v!=="string"||!f.options!.some(o=>o.value===v))throw Error("Invalid option")}
  else if(f.kind==="number"||f.kind==="slider"){if(typeof v!=="number"||!Number.isFinite(v)||v<f.min!||v>f.max!||Math.abs((v-f.min!)/f.step!-Math.round((v-f.min!)/f.step!))>1e-7)throw Error("Invalid numeric value")}
  else throw Error("Unsupported form field");
  values[f.id]=v;
 }
 const canonical={schema:p.schema,proposalId:p.proposalId,appId:p.appId,formId:p.formId,revision:p.revision,values,intent:p.intent,writes:p.writes};
 if(Buffer.byteLength(JSON.stringify(canonical))>32768||Buffer.byteLength(JSON.stringify(values))>24576)throw Error("Proposal limit");
 return canonical;
}
type Statement={run(...args:(string|number)[]):unknown;get(...args:(string|number)[]):unknown};
type Database={exec(sql:string):void;prepare(sql:string):Statement;close():void};
const require=createRequire(import.meta.url),MAX_RECEIPTS=10000;
// No automatic eviction: removing dedup evidence would make old IDs acceptable again.
export function createFormReceiver(filename:string,quota=MAX_RECEIPTS){
 if(!Number.isInteger(quota)||quota<1||quota>MAX_RECEIPTS)throw Error("Invalid receipt quota");
 return (raw:unknown)=>{
  const p=canonicalProposal(raw),fingerprint=sha(JSON.stringify(p));
  mkdirSync(path.dirname(filename),{recursive:true});
  const sqlite=require("node:sqlite") as {DatabaseSync:new(file:string)=>Database};
  const db=new sqlite.DatabaseSync(filename);
  try{
   db.exec("PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS form_receipts (proposal_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, revision TEXT NOT NULL, received_at INTEGER NOT NULL);");
   db.exec("BEGIN IMMEDIATE");
   try{
    const row=db.prepare("SELECT fingerprint,revision,received_at FROM form_receipts WHERE proposal_id=?").get(p.proposalId) as {fingerprint:string,revision:string,received_at:number}|undefined;
    if(row&&(row.fingerprint!==fingerprint||row.revision!==p.revision))throw Error("Proposal ID conflict");
    const receivedAt=row?.received_at??Date.now();
    if(!row){
     const count=db.prepare("SELECT count(*) AS n FROM form_receipts").get() as {n:number};
     if(count.n>=quota)throw Error("Receipt quota reached; explicit operator review required");
     db.prepare("INSERT INTO form_receipts VALUES (?,?,?,?)").run(p.proposalId,fingerprint,p.revision,receivedAt);
    }
    db.exec("COMMIT");
    return {schema:"mauroprime-form-receipt-v1",proposalId:p.proposalId,revision:p.revision,fingerprint,receivedAt:new Date(receivedAt).toISOString(),duplicate:!!row,executionAuthorized:false,executed:false,receiptStored:true};
   }catch(e){db.exec("ROLLBACK");throw e}
  }finally{db.close()}
 }
}
export const formReceive=(raw:unknown)=>{const {traceId,...proposal}=z.object({traceId:z.string().min(6).max(128).optional()}).passthrough().parse(raw);return createFormReceiver(path.resolve(process.env.BRIDGE_FORM_RECEIPT_DB||path.join(process.cwd(),".mssr","runtime","app-form-receipts.sqlite")))(proposal)};
