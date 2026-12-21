import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveToolPath, assertPathAllowed } from "./tools/shared/path.js";

const exec = promisify(execFile);
const manifestPath = ".mssr/regression-contracts.json";
const maxBytes = 512 * 1024;
const refPattern = /^[A-Za-z0-9._/][A-Za-z0-9._/@{}~^:+-]{0,159}$/;
const contractSchema = z.object({
  schemaVersion: z.literal(1),
  contracts: z.array(z.object({
    id: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/),
    baseline: z.string().regex(/^[0-9a-fA-F]{7,64}$/),
    paths: z.array(z.string().min(1).max(240)).max(64),
    required: z.array(z.object({path:z.string().min(1).max(240),text:z.string().min(1).max(500)})).max(64).default([]),
  }).passthrough()).max(128)
}).passthrough();
const idHash = (s:string) => createHash("sha256").update(s).digest("hex").slice(0,16);
type Snapshot = {state:"present";text:string} | {state:"absent"} | {state:"unavailable";reason:string};
type Marker = {path:string;text:string};
type Contract = z.infer<typeof contractSchema>["contracts"][number];
export type RegressionAuditOptions = {cwd:string;base?:string;target?:string;maxFiles?:number;historyLimit?:number};

function safeRef(ref:string):string {
  if(!refPattern.test(ref)) throw new Error("Invalid regression audit ref");
  return ref;
}
async function git(root:string,args:string[]):Promise<string> {
  const r=await exec("git",["--no-optional-locks","-c","core.quotepath=false",...args],{
    cwd:root,encoding:"utf8",windowsHide:true,timeout:10000,maxBuffer:maxBytes,
    env:{...process.env,GIT_OPTIONAL_LOCKS:"0",GIT_TERMINAL_PROMPT:"0"}
  });
  return r.stdout;
}
function safePath(root:string,ref:string):string {
  if(!ref || ref.includes("\\") || ref.includes("\0") || ref.includes(":") || path.isAbsolute(ref) ||
      ref.split("/").some(part=>part===".." || part==="." || !part || part.toLowerCase()===".git"))
    throw new Error("Unsafe repository-relative path");
  const abs=path.resolve(root,ref);
  const relative=path.relative(root,abs);
  if(relative.startsWith("..")||path.isAbsolute(relative)) throw new Error("Path outside repository");
  assertPathAllowed(abs,"read");
  return abs;
}
async function blob(root:string,rev:string|null,ref:string):Promise<Snapshot> {
  try {
    const abs=safePath(root,ref);
    if(rev===null){
      let stat;
      try { stat=await fs.lstat(abs); } catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return {state:"absent"};throw e;}
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size>maxBytes)return {state:"unavailable",reason:"non-regular-or-large"};
      const real=await fs.realpath(abs);
      if(path.relative(root,real).startsWith(".."))return {state:"unavailable",reason:"outside-repository"};
      assertPathAllowed(real,"read");
      const text=await fs.readFile(real,"utf8");
      return text.includes("\0")?{state:"unavailable",reason:"binary"}:{state:"present",text};
    }
    // Inspect tree metadata first; never follow symlinks or fetch large objects.
    const tree=await git(root,["ls-tree","-z",rev,"--",":(literal)"+ref]);
    if(!tree)return {state:"absent"};
    const match=/^(100644|100755) blob ([0-9a-f]+)\t/.exec(tree);
    if(!match)return {state:"unavailable",reason:"non-regular-git-object"};
    const size=Number((await git(root,["cat-file","-s",match[2]])).trim());
    if(!Number.isFinite(size)||size>maxBytes)return {state:"unavailable",reason:"large-git-object"};
    const text=await git(root,["cat-file","blob",match[2]]);
    return text.includes("\0")?{state:"unavailable",reason:"binary"}:{state:"present",text};
  } catch {return {state:"unavailable",reason:"read-or-policy-failed"};}
}
function declarations(text:string):Set<string> {
  const out=new Set<string>();
  const re=/^\s*(?:(?:export|default|async|static|pub|unsafe|private|public|protected|override)\s+)*(?:func|function|fn|def|class|interface|type)\s+([A-Za-z_$][\w$]*)\b/gm;
  for(const m of text.matchAll(re))out.add(m[1]);
  return out;
}
function checks(text:string):Set<string> {
  const out=new Set<string>();
  // Hash labels instead of returning arbitrary source text or test descriptions.
  for(const m of text.matchAll(/\b(?:host\.)?check\s*\([^\n]*?,\s*"([^"\n]+)"\s*\)|\b(?:test|it|describe)\s*\(\s*["']([^"'\n]+)["']/g))
    out.add(idHash(m[1]??m[2]));
  return out;
}
export function compareRegressionText(before:string,after:string){
  const a=declarations(before),b=declarations(after),c=checks(before),d=checks(after);
  return {removedSymbols:[...a].filter(x=>!b.has(x)).sort(),addedSymbols:[...b].filter(x=>!a.has(x)).sort(),
    removedCheckIds:[...c].filter(x=>!d.has(x)).sort(),addedCheckIds:[...d].filter(x=>!c.has(x)).sort()};
}
function parsedManifest(s:Snapshot){
  if(s.state!=="present")return null;
  const m=contractSchema.parse(JSON.parse(s.text.replace(/^\uFEFF/,"")));
  if(new Set(m.contracts.map(x=>x.id)).size!==m.contracts.length)throw new Error("Duplicate contract id");
  return m;
}
function markerKey(m:Marker){return m.path+"\0"+idHash(m.text);}
export async function auditGitRegression(options:RegressionAuditOptions){
  const cwd=resolveToolPath(options.cwd,{access:"cwd"});
  const root=await fs.realpath((await git(cwd,["rev-parse","--show-toplevel"])).trim());
  // The resolved root must itself be within host policy; never infer authorization from Git.
  resolveToolPath(root,{access:"cwd"});
  const resolve=async(ref:string)=>(await git(root,["rev-parse","--verify","--end-of-options",safeRef(ref)+"^{commit}"])).trim();
  const head=await resolve("HEAD"),base=await resolve(options.base??"HEAD");
  const target=options.target?await resolve(options.target):null;
  const bound=Math.max(1,Math.min(options.maxFiles??40,100));
  const discovered=await git(root,["diff","--no-ext-diff","--no-textconv","--no-renames","--name-only","-z",base,...(target?[target]:[]),"--"]);
  const files=[...new Set(discovered.split("\0").filter(Boolean))].sort();
  const untracked=target?[]:(await git(root,["ls-files","--others","--exclude-standard","-z"])).split("\0").filter(Boolean).sort();
  const selected=[...new Set([...files,...untracked])].slice(0,bound);
  const findings:Array<Record<string,unknown>>=[];
  const omitted:Array<{path:string;reason:string}>=[];
  const oldManifest=await blob(root,base,manifestPath),newManifest=await blob(root,target,manifestPath);
  const requiredPaths=new Set<string>();
  let prior:ReturnType<typeof parsedManifest>=null,current:ReturnType<typeof parsedManifest>=null;
  let manifestState="not-configured";
  try {
    prior=parsedManifest(oldManifest);current=parsedManifest(newManifest);
    if(oldManifest.state==="unavailable"||newManifest.state==="unavailable")manifestState="unavailable";
    else if(prior||current)manifestState="configured";
  }catch {manifestState="invalid";findings.push({kind:"manifest-invalid",severity:"review"});}
  if(manifestState==="unavailable")findings.push({kind:"manifest-unavailable",severity:"review"});
  // A modified/deleted manifest never silently erases the older contract.
  const all=new Map<string,Contract>();
  for(const item of prior?.contracts??[])all.set(item.id,item);
  for(const item of current?.contracts??[]){
    const old=all.get(item.id);
    if(old){
      if(old.baseline!==item.baseline)findings.push({kind:"baseline-changed",contract:item.id,severity:"review"});
      const next=new Set(item.required.map(markerKey));
      for(const m of old.required)if(!next.has(markerKey(m)))findings.push({kind:"protected-marker-removed",contract:item.id,path:m.path,marker:idHash(m.text),severity:"review"});
      for(const p of old.paths)if(!item.paths.includes(p))findings.push({kind:"protected-path-removed",contract:item.id,path:p,severity:"review"});
      all.set(item.id,{...item,paths:[...new Set([...old.paths,...item.paths])],required:[...new Map([...old.required,...item.required].map(m=>[markerKey(m),m])).values()]});
    }else all.set(item.id,item);
  }
  for(const item of prior?.contracts??[])if(!current?.contracts.some(x=>x.id===item.id))findings.push({kind:"contract-removed",contract:item.id,severity:"review"});
  for(const item of all.values())for(const m of item.required)requiredPaths.add(m.path);
  const cache=new Map<string,Promise<Snapshot>>();
  const get=(rev:string|null,ref:string)=>{const key=(rev??"WORKTREE")+"\0"+ref;if(!cache.has(key))cache.set(key,blob(root,rev,ref));return cache.get(key)!;};
  const deltas:Array<{path:string;removedSymbols:string[];addedSymbols:string[];removedCheckIds:string[];addedCheckIds:string[];deleted:boolean}>=[];
  for(const ref of selected){
    const [a,b]=await Promise.all([get(base,ref),get(target,ref)]);
    if(a.state==="unavailable"||b.state==="unavailable"){omitted.push({path:ref,reason:"unavailable-or-policy"});continue;}
    const d=compareRegressionText(a.state==="present"?a.text:"",b.state==="present"?b.text:"");
    if(a.state==="present"&&b.state==="absent"||d.removedSymbols.length||d.removedCheckIds.length||d.addedSymbols.length||d.addedCheckIds.length)
      deltas.push({path:ref,...d,deleted:a.state==="present"&&b.state==="absent"});
  }
  const additions=new Set(deltas.flatMap(d=>d.addedSymbols));
  const addChecks=new Set(deltas.flatMap(d=>d.addedCheckIds));
  for(const d of deltas){
    const owners=[...all.values()].filter(x=>x.paths.includes(d.path)).map(x=>x.id);
    if(d.deleted)findings.push({kind:"file-deleted",path:d.path,contracts:owners,severity:"review"});
    for(const symbol of d.removedSymbols)findings.push({kind:"symbol-removed",path:d.path,symbol,possibleRelocation:additions.has(symbol),contracts:owners,severity:"review"});
    for(const check of d.removedCheckIds)findings.push({kind:"check-removed",path:d.path,check,possibleRelocation:addChecks.has(check),contracts:owners,severity:"review"});
  }
  // Explicit marker checks compare the accepted Git baseline and current bytes.
  // Limit total paths to avoid unbounded work even with a malicious manifest.
  const markerPaths=[...requiredPaths].sort().slice(0,bound);
  let markersInspected=0, markerUnavailable=0;
  for(const item of all.values()){
    let revision:string;
    try{revision=await resolve(item.baseline);}catch{findings.push({kind:"contract-baseline-unavailable",contract:item.id,severity:"review"});continue;}
    for(const m of item.required){
      if(!markerPaths.includes(m.path)){markerUnavailable++;continue;}
      const [a,b]=await Promise.all([get(revision,m.path),get(target,m.path)]);
      if(a.state!=="present"||!a.text.includes(m.text)){markerUnavailable++;findings.push({kind:"marker-baseline-unproven",contract:item.id,path:m.path,marker:idHash(m.text),severity:"review"});continue;}
      if(b.state==="unavailable"){markerUnavailable++;continue;}
      markersInspected++;
      if(b.state==="absent"||!b.text.includes(m.text))findings.push({kind:"protected-marker-missing",contract:item.id,path:m.path,marker:idHash(m.text),severity:"review"});
    }
  }
  const commits=options.historyLimit? (await git(root,["log","--no-merges","--format=%H","-"+Math.min(20,Math.max(1,options.historyLimit)),target??head])).trim().split(/\r?\n/).filter(Boolean):[];
  const history:Array<{commit:string;paths:string[];coverage:string}>=[];
  for(const commit of commits){
    try{
      const changed=(await git(root,["diff-tree","--root","--no-commit-id","-r","--no-renames","--name-only","-z",commit])).split("\0").filter(Boolean);
      // Historical entries are candidates for a dedicated base=parent,target=commit audit.
      history.push({commit,paths:changed.filter(p=>{try{safePath(root,p);return true;}catch{return false;}}).slice(0,bound),coverage:changed.length>bound?"bounded":"candidate-only"});
    }catch{history.push({commit,paths:[],coverage:"unavailable"});}
  }
  const omittedCount=Math.max(0,new Set([...files,...untracked]).size-selected.length)+omitted.length+markerUnavailable;
  const headAfter=await resolve("HEAD");
  return {schemaVersion:1,root,head,base,target:target??"working-tree",manifestState,contracts:all.size,markersInspected,
    coverage:{selected:selected.length,changed:files.length,untracked:untracked.length,omittedCount,omitted:omitted.slice(0,30),headChanged:head!==headAfter},
    status:findings.length?"review-required":omittedCount||head!==headAfter?"incomplete":"no-structural-signals",
    findings:findings.slice(0,200),findingsTotal:findings.length,history,
    limitations:["Advisory structural evidence only; semantic, visual, runtime and same-symbol changes require actual tests.","Untracked and changed paths are bounded; no claim of complete historical coverage.","No automatic restore, authorization, promotion or contract mutation."]};
}
