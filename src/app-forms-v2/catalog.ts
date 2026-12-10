// Generated from tested D6.2/D6.4 JavaScript; runtime validation is canonical. Do not edit.
// @ts-nocheck
// D6.4 candidate. Pure catalog/identity contract, shared with future host adapter.
import {createHash} from "node:crypto";
import {validateForm,validateProposal} from "./contract.js";
export const CATALOG_SCHEMA="mauroprime-form-catalog-v1",SNAPSHOT_SCHEMA="mauroprime-form-registry-snapshot-v1";
export const MAX_BYTES=128*1024,MAX_FORMS=16,MAX_VERSIONS=128,MAX_RECEIPTS=10000;
const ID=/^[a-z][a-z0-9-]{0,39}$/,REV=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const exact=(x,keys)=>{if(!object(x)||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error("Invalid object shape")};
const check=(ok,message)=>{if(!ok)throw Error(message)};
export const canonical=x=>JSON.stringify(x,(_k,v)=>object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const sha=s=>createHash("sha256").update(s).digest("hex");
export const key=(appId,formId)=>appId+"/"+formId;
const rev=x=>typeof x==="string"&&REV.test(x);
const identity=x=>typeof x==="string"&&ID.test(x);
export function parseBytes(bytes,max=MAX_BYTES){
 check(bytes instanceof Uint8Array&&bytes.byteLength>0&&bytes.byteLength<=max,"Byte limit");
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
function normalizeDraft(raw){
 check(object(raw)&&!Object.hasOwn(raw,"revision"),"Draft must not supply a revision");
 const validated=validateForm({...raw,revision:"0".repeat(64)});
 const {revision,...draft}=validated;return JSON.parse(canonical(draft));
}
export function parseCatalog(bytes){
 const raw=parseBytes(bytes);exact(raw,["schema","forms"]);
 check(raw.schema===CATALOG_SCHEMA&&Array.isArray(raw.forms)&&raw.forms.length>0&&raw.forms.length<=MAX_FORMS,"Invalid catalog bounds");
 const forms=raw.forms.map(normalizeDraft),seen=new Set();
 for(const f of forms){const k=key(f.appId,f.formId);check(!seen.has(k),"Duplicate form identity");seen.add(k)}
 forms.sort((a,b)=>key(a.appId,a.formId)<key(b.appId,b.formId)?-1:key(a.appId,a.formId)>key(b.appId,b.formId)?1:0);
 const result={schema:CATALOG_SCHEMA,forms};check(Buffer.byteLength(canonical(result))<=MAX_BYTES,"Canonical catalog byte limit");return result;
}
export function draftOf(form){const {revision,...draft}=validateForm(form);return normalizeDraft(draft)}
function makeForm(draft,generation,registryId){return validateForm({...draft,revision:sha(canonical({schema:"mauroprime-form-generation-v1",registryId,generation,draft}))})}
export function buildSnapshot(catalog,previous=null,registryId=previous?.registryId){
 check(typeof registryId==="string"&&UUID.test(registryId)&&(!previous||registryId===previous.registryId),"Invalid registry identity");
 const normalized=parseCatalog(Buffer.from(canonical(catalog)));
 const sequence=previous?previous.sequence+1:1;
 check(Number.isSafeInteger(sequence)&&sequence>=1,"Invalid sequence");
 const existing=new Map((previous?.forms??[]).map(e=>[key(e.form.appId,e.form.formId),e]));
 const forms=normalized.forms.map(draft=>{const old=existing.get(key(draft.appId,draft.formId));if(old&&canonical(draftOf(old.form))===canonical(draft))return structuredClone(old);return {generation:sequence,form:makeForm(draft,sequence,registryId)}});
 const snapshot={schema:SNAPSHOT_SCHEMA,registryId,sequence,previousRevision:previous?sha(canonical(previous)):null,forms};
 check(Buffer.byteLength(canonical(snapshot))<=MAX_BYTES,"Snapshot byte limit");
 return snapshot;
}
export function verifySnapshot(bytes,expectedRevision){
 check(rev(expectedRevision),"Invalid expected revision");
 const s=parseBytes(bytes);exact(s,["schema","registryId","sequence","previousRevision","forms"]);
 check(s.schema===SNAPSHOT_SCHEMA&&typeof s.registryId==="string"&&UUID.test(s.registryId)&&Number.isSafeInteger(s.sequence)&&s.sequence>=1&&(s.sequence===1?s.previousRevision===null:rev(s.previousRevision))&&Array.isArray(s.forms)&&s.forms.length>0&&s.forms.length<=MAX_FORMS,"Invalid snapshot");
 const seen=new Set();let prior="";
 for(const entry of s.forms){exact(entry,["generation","form"]);check(Number.isSafeInteger(entry.generation)&&entry.generation>=1&&entry.generation<=s.sequence,"Invalid form generation");
  const form=validateForm(entry.form),k=key(form.appId,form.formId);check(!seen.has(k)&&k>prior,"Duplicate or unordered form");seen.add(k);prior=k;
  check(form.revision===makeForm(draftOf(form),entry.generation,s.registryId).revision,"Form revision mismatch");
 }
 const encoded=canonical(s);check(Buffer.byteLength(encoded)<=MAX_BYTES&&sha(encoded)===expectedRevision,"Snapshot integrity mismatch");return s;
}
export function exportCatalog(snapshot){return {schema:CATALOG_SCHEMA,forms:snapshot.forms.map(e=>draftOf(e.form))}}
export function selectForm(snapshot,appId,formId){check(identity(appId)&&identity(formId),"Invalid form identity");const entry=snapshot.forms.find(e=>e.form.appId===appId&&e.form.formId===formId);check(entry,"Unknown form identity");return structuredClone(entry.form)}
export function proposalForSnapshot(raw,snapshot){
 check(object(raw)&&identity(raw.appId)&&identity(raw.formId),"Invalid proposal identity");
 return validateProposal(raw,selectForm(snapshot,raw.appId,raw.formId));
}
