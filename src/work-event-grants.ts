import fs from "node:fs";
import path from "node:path";
import {createHash,randomBytes,timingSafeEqual} from "node:crypto";
import {createRequire} from "node:module";
import {recoverWorkReceipt} from "./tools/work-receipt.js";

type Database = {
  exec(sql:string):void;
  close():void;
  prepare(sql:string):{
    run(...params:unknown[]):unknown;
    get(...params:unknown[]):Record<string,unknown>|undefined;
  };
};
const {DatabaseSync}=createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync:new(file:string)=>Database
};
const JOB=/^term_[0-9]{10,16}_[0-9]{1,12}$/;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const MAX_LIFETIME_MS=60*60*1000;

// The capability only authorizes a completion notification. It grants no
// terminal control, command replay, file read or other Bridge permissions.
// Never persist or log the bearer token: SQLite stores its SHA-256 digest.
export type WorkFollowCapability={jobId:string;followGrant:string;expiresAt:string};
function databasePath(){
  const root=path.resolve(process.env.BRIDGE_MCP_METRICS_DIR || "data");
  fs.mkdirSync(root,{recursive:true});
  return path.join(root,"work-follow-grants.sqlite");
}
function withDb<T>(fn:(db:Database)=>T):T{
  const db=new DatabaseSync(databasePath());
  try {
    db.exec("PRAGMA busy_timeout=2500");
    db.exec("CREATE TABLE IF NOT EXISTS grants(job_id TEXT PRIMARY KEY, token_sha256 TEXT NOT NULL, trace_id TEXT, started_at TEXT NOT NULL, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)");
    return fn(db);
  } finally {db.close();}
}
function digest(token:string){return createHash("sha256").update(token).digest("hex");}
function isBound(row:Record<string,unknown>,receipt:{
  id:string; traceId:string|null;startedAt:string;state:string;
}){
  return row.job_id===receipt.id && row.trace_id===receipt.traceId &&
    row.started_at===receipt.startedAt && receipt.state!=="launch-intent";
}
function validProof(row:Record<string,unknown>,token:string,now:number) {
  if(row.revoked!==0 || Number(row.expires_at)<=now) return false;
  const saved=String(row.token_sha256);
  if(!/^[0-9a-f]{64}$/.test(saved)) return false;
  return timingSafeEqual(Buffer.from(saved,"hex"),Buffer.from(digest(token),"hex"));
}
export async function issueWorkFollowGrant(
  jobId:string,traceId:string|null,startedAt:string,ttlMs=MAX_LIFETIME_MS,
):Promise<WorkFollowCapability> {
  if(!JOB.test(jobId) || !Number.isSafeInteger(ttlMs) || ttlMs<1000 || ttlMs>MAX_LIFETIME_MS)
    throw Error("Invalid work follow request");
  const observed=await recoverWorkReceipt(jobId);
  if(!observed || !isBound({
    job_id:jobId,trace_id:traceId,started_at:startedAt,
  },observed.receipt)) throw Error("Work receipt not verified");
  const token=randomBytes(32).toString("base64url");
  const expiresAt=Date.now()+ttlMs;
  withDb(db=>{
    // A job has exactly one grant. INSERT prevents cancelled/expired capabilities
    // from being resurrected by an accidental second issuance.
    db.prepare("INSERT INTO grants(job_id,token_sha256,trace_id,started_at,expires_at,revoked) VALUES(?,?,?,?,?,0)")
      .run(jobId,digest(token),traceId,startedAt,expiresAt);
  });
  return {jobId,followGrant:token,expiresAt:new Date(expiresAt).toISOString()};
}
export async function verifyWorkFollowGrant(
  jobId:string,token:string,now=Date.now(),
):Promise<boolean> {
  if(!JOB.test(jobId) || !TOKEN.test(token)) return false;
  const row=withDb(db=>db.prepare("SELECT * FROM grants WHERE job_id=?").get(jobId));
  if(!row || !validProof(row,token,now)) return false;
  const observed=await recoverWorkReceipt(jobId);
  return !!observed && isBound(row,observed.receipt);
}
export async function revokeWorkFollowGrant(jobId:string,token:string):Promise<boolean>{
  if(!JOB.test(jobId) || !TOKEN.test(token)) return false;
  // Token-bound revocation is atomic across processes. Do not use an unauthenticated
  // job_id or the untrusted openai/session metadata as the revocation credential.
  return withDb(db=>{
    const row=db.prepare("SELECT * FROM grants WHERE job_id=?").get(jobId);
    if(!row || !validProof(row,token,Date.now())) return false;
    db.prepare("UPDATE grants SET revoked=1 WHERE job_id=? AND token_sha256=?")
      .run(jobId,digest(token));
    return true;
  });
}

// Internal only. Owner is read from an authenticated encrypted subscription.
// Never accept this digest as a proof in an RPC.
export async function completionForSubscription(job:string,owner:string) {
  if (!JOB.test(job)) return null;
  const observed=await recoverWorkReceipt(job);
  const receipt=observed?.receipt;
  if (!receipt || receipt.state!=="completed" || !receipt.completedAt ||
      !Number.isFinite(Date.parse(receipt.completedAt)) || !Number.isInteger(receipt.exitCode)) return null;
  const row=withDb(db=>db.prepare("SELECT * FROM grants WHERE job_id=?").get(job));
  if (!row || row.revoked!==0 || !(Number(row.expires_at)>Date.now()) ||
      owner!=="follow-"+row.token_sha256 || !isBound(row,receipt)) return null;
  return {timestamp:receipt.completedAt,data:{job_id:job,exit_code:receipt.exitCode}};
}
