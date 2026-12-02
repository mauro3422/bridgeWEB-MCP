import fs from "node:fs";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
// Paths and epoch are supplied by the existing host store; no second authority.
const id=v=>typeof v==="string"&&/^[A-Za-z0-9._:-]{6,100}$/.test(v);
const sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
export const digest=b=>createHash("sha256").update(b).digest("hex");
export function fixtureDigest(file){
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size<1||stat.size>32*1024*1024)throw Error("Cohort fixture must be 1..32 MiB");
  return digest(fs.readFileSync(file));
}
export function validateCohort(c){
  if(!c||!id(c.id)||!["scoped","expanded"].includes(c.variant)||!sha(c.promptSha256)||!sha(c.fixtureSha256)||!sha(c.specSha256)||!sha(c.cwdSha256)||typeof c.cliVersion!=="string"||!/^codex-cli \d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(c.cliVersion)||typeof c.fullAccess!=="boolean"||typeof c.fixtureUnchanged!=="boolean"||!Array.isArray(c.providers)||c.providers.length<1||c.providers.length>32||c.providers.some(x=>typeof x!=="string"||! /^[A-Za-z0-9_-]{1,100}$/.test(x))||new Set(c.providers).size!==c.providers.length)throw Error("Invalid cohort metadata");
  return {id:c.id,variant:c.variant,promptSha256:c.promptSha256,fixtureSha256:c.fixtureSha256,specSha256:c.specSha256,cwdSha256:c.cwdSha256,cliVersion:c.cliVersion,fullAccess:c.fullAccess,fixtureUnchanged:c.fixtureUnchanged,providers:[...c.providers].sort()};
}
export function compareCohortRows(rows){
  const base={schema:"codex-cohort-comparison-v1",learningInfluence:false,causalClaim:false,runs:rows.length};
  if(rows.length!==2)return {...base,status:rows.length<2?"incomplete":"ambiguous"};
  const a=rows.find(r=>r.cohort?.variant==="scoped"),b=rows.find(r=>r.cohort?.variant==="expanded");
  if(!a||!b)return {...base,status:"ambiguous"};
  const x=validateCohort(a.cohort),y=validateCohort(b.cohort);
  const match=["id","promptSha256","fixtureSha256","specSha256","cwdSha256","cliVersion","fullAccess"].every(k=>x[k]===y[k])&&a.epoch===b.epoch&&a.profile===b.profile&&a.requiredTool===b.requiredTool&&a.modelRequested===b.modelRequested&&x.providers.every(p=>y.providers.includes(p))&&x.providers.length<y.providers.length;
  if(!match)return {...base,status:"not-matched"};
  const projection=r=>({runId:r.runId,gatePassed:r.gatePassed,assertionGate:r.assertionGate,usageCoverage:r.usageCoverage,failure:r.failure,inputTokens:r.inputTokens,cachedInputTokens:r.cachedInputTokens,uncachedInputTokens:r.uncachedInputTokens,outputTokens:r.outputTokens,mcpResultBytes:r.mcpResultBytes,providerCount:r.cohort.providers.length});
  const scoped=projection(a),expanded=projection(b);
  if(!x.fixtureUnchanged||!y.fixtureUnchanged||!a.gatePassed||!b.gatePassed||a.assertionGate!==true||b.assertionGate!==true||!a.usageCoverage||!b.usageCoverage)return {...base,status:"quality-or-coverage-gate-failed",scoped,expanded};
  const delta=Object.fromEntries(["inputTokens","cachedInputTokens","uncachedInputTokens","outputTokens","mcpResultBytes"].map(k=>[k,scoped[k]-expanded[k]]));
  const order=a.endedAt<=b.startedAt?"scoped-first":b.endedAt<=a.startedAt?"expanded-first":"overlap-or-unknown";
  return {...base,status:"matched-descriptive",order,scoped,expanded,deltaScopedMinusExpanded:delta,limitations:["Requested model, not confirmed backend identity; effort and internal request/cache history unobserved.","One pair; cache, order and ambient context may differ. No causal or billing inference."]};
}
export function queryCohort(idValue,{paths}){
  if(!id(idValue))throw Error("Invalid cohort id");
  if(!fs.existsSync(paths.db))return {schema:"codex-cohort-comparison-v1",status:"no-store",runs:0};
  const db=new DatabaseSync(paths.db,{readOnly:true});
  try{
    db.exec("PRAGMA busy_timeout=1000");
    const rows=db.prepare("SELECT payload FROM codex_runs WHERE json_valid(payload) AND json_extract(payload,'$.cohort.id')=? LIMIT 3").all(idValue).map(r=>JSON.parse(r.payload));
    return {...compareCohortRows(rows),cohortId:idValue,runCountLowerBound:rows.length};
  }finally{db.close()}
}
export function retentionReview({paths,epoch=null,days=180,softBytes=64*1024*1024,now=new Date().toISOString()}){
  if(!Number.isSafeInteger(days)||days<30||days>3650||!Number.isSafeInteger(softBytes)||softBytes<1024*1024||!Number.isFinite(Date.parse(now)))throw Error("Invalid retention review bounds");
  const cutoff=new Date(Date.parse(now)-days*86400000).toISOString();
  const bytes=["","-wal","-shm"].reduce((n,s)=>n+(fs.existsSync(paths.db+s)?fs.statSync(paths.db+s).size:0),0);
  const base={schema:"codex-retention-review-v1",policy:"review-only",days,softBytes,cutoff,physicalBytes:bytes,overSoftBudget:bytes>=softBytes,activeEpoch:epoch?.epoch??null,deletedRows:0};
  if(!fs.existsSync(paths.db))return {...base,status:"no-store"};
  const db=new DatabaseSync(paths.db,{readOnly:true});
  try{
    db.exec("PRAGMA busy_timeout=1000; BEGIN");
    const stats=db.prepare("SELECT COUNT(*) AS rows,MIN(ended_at) AS oldest,MAX(ended_at) AS newest,COALESCE(SUM(CASE WHEN ended_at<? THEN 1 ELSE 0 END),0) AS olderRows,COALESCE(SUM(CASE WHEN ended_at<? AND epoch<>? THEN 1 ELSE 0 END),0) AS olderInactiveRows,COALESCE(SUM(LENGTH(CAST(payload AS BLOB))),0) AS payloadBytes FROM codex_runs").get(cutoff,cutoff,epoch?.epoch??"");
    db.exec("COMMIT");
    return {...base,status:epoch?"ready":"epoch-unavailable",...stats,olderInactiveRows:epoch?stats.olderInactiveRows:null,requiresReview:bytes>=softBytes||stats.olderRows>0,retentionAction:"No automatic deletion. Review trace/cohort evidence, verify backup before any separate approved archival."};
  }finally{db.close()}
}
