// Generated from tested D6.2/D6.4 JavaScript; runtime validation is canonical. Do not edit.
// @ts-nocheck
// Independent D6.2 form contract. No network, storage, DOM, or tool dispatch.
const ID=/^[a-z][a-z0-9-]{0,39}$/,REV=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const SCHEMA="mauroprime-form-v1",PROPOSAL="mauroprime-form-proposal-v1";
const own=(o,k)=>Object.hasOwn(o,k),object=o=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
function exact(o,required,optional=[]){if(!object(o)||required.some(k=>!own(o,k))||Object.keys(o).some(k=>!required.includes(k)&&!optional.includes(k)))throw Error("Invalid object shape")}
const str=(s,min,max)=>typeof s==="string"&&s.length>=min&&s.length<=max;
const boundedNumber=n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=1e9;
const assert=(ok,message)=>{if(!ok)throw Error(message)};
const size=v=>new TextEncoder().encode(JSON.stringify(v)).byteLength;
const clone=v=>structuredClone(v);
function fieldValue(f,v){
 switch(f.kind){
 case "text":assert(str(v,0,f.maxLength)&&(!f.required||v.trim().length>0),"Invalid text: "+f.id);break;
 case "number":case "slider":{
  assert(boundedNumber(v)&&v>=f.min&&v<=f.max,"Invalid range: "+f.id);
  const n=(v-f.min)/f.step;assert(Number.isFinite(n)&&Math.abs(n-Math.round(n))<=1e-7,"Invalid step: "+f.id);break}
 case "select":assert(typeof v==="string"&&f.options.some(o=>o.value===v),"Invalid option: "+f.id);break;
 case "checkbox":assert(typeof v==="boolean","Invalid checkbox: "+f.id);break;
 default:throw Error("Unsupported field");
 }
 return v;
}
export function validateForm(raw){
 exact(raw,["schema","appId","formId","revision","title","fields","submitLabel"]);
 assert(raw.schema===SCHEMA&&ID.test(raw.appId)&&typeof raw.appId==="string"&&ID.test(raw.formId)&&typeof raw.formId==="string"&&typeof raw.revision==="string"&&REV.test(raw.revision),"Invalid form identity");
 assert(str(raw.title,1,120)&&str(raw.submitLabel,1,80)&&Array.isArray(raw.fields)&&raw.fields.length>=1&&raw.fields.length<=16,"Invalid form bounds");
 const seen=new Set();
 for(const f of raw.fields){
  assert(object(f)&&typeof f.id==="string"&&ID.test(f.id)&&!seen.has(f.id)&&str(f.label,1,120),"Invalid or duplicate field ID");seen.add(f.id);
  const base=["id","kind","label","initial"],optional=["help"];if(own(f,"help"))assert(str(f.help,0,240),"Invalid help");
  switch(f.kind){
  case "text":exact(f,[...base,"maxLength","required"],optional);assert(Number.isInteger(f.maxLength)&&f.maxLength>=1&&f.maxLength<=1200&&typeof f.required==="boolean","Invalid text bounds");assert(str(f.initial,0,f.maxLength),"Invalid text initial");break;
  case "number":case "slider":exact(f,[...base,"min","max","step"],optional);assert([f.min,f.max,f.step].every(boundedNumber)&&f.max>=f.min&&f.step>=1e-6&&(f.max-f.min)/f.step<=1e9,"Invalid numeric bounds");fieldValue(f,f.initial);break;
  case "select":exact(f,[...base,"options"],optional);assert(Array.isArray(f.options)&&f.options.length>=1&&f.options.length<=32,"Invalid options");const opts=new Set();for(const o of f.options){exact(o,["value","label"]);assert(str(o.value,1,80)&&str(o.label,1,120)&&!opts.has(o.value),"Invalid or duplicate option");opts.add(o.value)}fieldValue(f,f.initial);break;
  case "checkbox":exact(f,base,optional);fieldValue(f,f.initial);break;
  default:throw Error("Unsupported field kind");
  }
 }
 assert(size(raw)<=32768,"Form byte limit");return clone(raw);
}
export function validateValues(form,values){
 const f=validateForm(form);exact(values,f.fields.map(x=>x.id));const entries=f.fields.map(x=>[x.id,fieldValue(x,values[x.id])]);const result=Object.fromEntries(entries);assert(size(result)<=24576,"Values byte limit");return result;
}
export function validateProposal(raw,expected){
 const f=validateForm(expected);exact(raw,["schema","proposalId","appId","formId","revision","values","intent","writes"]);
 assert(raw.schema===PROPOSAL&&typeof raw.proposalId==="string"&&UUID.test(raw.proposalId)&&raw.intent==="review-proposal"&&raw.writes===false,"Invalid proposal envelope");
 assert(raw.appId===f.appId&&raw.formId===f.formId&&raw.revision===f.revision,"Stale or mismatched form revision");
 const values=validateValues(f,raw.values);assert(size(raw)<=32768,"Proposal byte limit");
 return {...clone(raw),values};
}
export function createSession(raw,{idFactory=()=>crypto.randomUUID()}={}){
 const form=validateForm(raw);let values=Object.fromEntries(form.fields.map(f=>[f.id,f.initial])),state="editing",proposal=null,error="",generation=0;
 const snapshot=()=>clone({form,values,state,proposal,error});
 const requireState=(...allowed)=>assert(allowed.includes(state),"Invalid transition from "+state);
 function edit(id,value){requireState("editing");assert(own(values,id),"Unknown field");const f=form.fields.find(x=>x.id===id);assert(typeof value===(f.kind==="checkbox"?"boolean":f.kind==="number"||f.kind==="slider"?"number":"string"),"Invalid value type");values[id]=value;error="";return snapshot()}
 function review(){requireState("editing");const valid=validateValues(form,values);proposal=validateProposal({schema:PROPOSAL,proposalId:idFactory(),appId:form.appId,formId:form.formId,revision:form.revision,values:valid,intent:"review-proposal",writes:false},form);state="review";error="";return snapshot()}
 function cancel(){requireState("review");proposal=null;state="editing";error="";return snapshot()}
 function reset(){requireState("editing","accepted");values=Object.fromEntries(form.fields.map(f=>[f.id,f.initial]));proposal=null;error="";state="editing";return snapshot()}
 function invalidate(){generation++;state="stale";error="Form revision changed; reopen before sending.";return snapshot()}
 function abandon(){requireState("uncertain");generation++;state="abandoned";error="Delivery remains unknown. Do not resubmit as a new proposal.";return snapshot()}
 async function confirm(send){requireState("review","uncertain");assert(typeof send==="function","Transport required");const g=++generation,p=clone(proposal);state="sending";error="";
  try{const ack=await send(p);if(g!==generation)return snapshot();assert(object(ack)&&ack.accepted===true&&ack.proposalId===p.proposalId,"Delivery not confirmed");state="accepted"}
  catch{if(g===generation){state="uncertain";error="Delivery not confirmed. Retry sends the same proposal ID."}}
  return snapshot()
 }
 return {snapshot,edit,review,cancel,reset,invalidate,abandon,confirm}
}
