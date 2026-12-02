// DOM adapter: all user data is text, never HTML; no storage or direct writes.
import {createSession} from "./contract.mjs";
export function mountForm(root,definition,send,options={}){
 const session=createSession(definition,options),doc=root.ownerDocument;
 const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 const title=el("h2",definition.title),body=el("form"),status=el("p"),review=el("section"),actions=el("div");
 status.setAttribute("role","status");status.setAttribute("aria-live","polite");review.setAttribute("aria-label","Revisar propuesta");
 body.noValidate=true;root.replaceChildren(title,body,status,review,actions);
 const fields=new Map();
 for(const f of session.snapshot().form.fields){
  const row=el("div"),label=el("label",f.label);let control;
  if(f.kind==="select"){control=el("select");for(const o of f.options){const n=el("option",o.label);n.value=o.value;control.append(n)}}
  else{control=el("input");control.type={text:"text",number:"number",slider:"range",checkbox:"checkbox"}[f.kind];
   if(f.kind==="text"){control.maxLength=f.maxLength;control.required=f.required}
   if(f.kind==="number"||f.kind==="slider"){control.min=String(f.min);control.max=String(f.max);control.step=String(f.step)}
  }
  control.dataset.fieldId=f.id;label.append(control);row.append(label);if(f.help)row.append(el("small",f.help));
  let output;if(f.kind==="slider"){output=el("output");row.append(output)}
  fields.set(f.id,{f,control,output});body.append(row);
  control.addEventListener("input",()=>{const v=f.kind==="checkbox"?control.checked:f.kind==="number"||f.kind==="slider"?control.valueAsNumber:control.value;session.edit(f.id,v);if(output)output.textContent=String(v);status.textContent=""});
  }
 const buttons={};function button(id,text,handler){const b=el("button",text);b.type="button";b.dataset.action=id;b.addEventListener("click",handler);actions.append(b);buttons[id]=b;return b}
 function updateControls(values){for(const [id,{f,control,output}] of fields){if(f.kind==="checkbox")control.checked=values[id];else control.value=String(values[id]);if(output)output.textContent=String(values[id])}}
 function render(){const s=session.snapshot();root.dataset.state=s.state;status.textContent=s.error||({editing:"",review:"Revisá los valores antes de enviar.",sending:"Enviando propuesta…",accepted:"El host aceptó el mensaje. No confirma ninguna ejecución.",uncertain:"Entrega sin confirmar.",stale:"Revisión obsoleta.",abandoned:"Entrega desconocida."}[s.state]);review.replaceChildren();
  if(s.proposal&&s.state!=="editing"){const heading=el("h3","Propuesta para revisión"),list=el("dl");for(const f of s.form.fields){const v=s.proposal.values[f.id];list.append(el("dt",f.label),el("dd",typeof v==="boolean"?(v?"Sí":"No"):f.kind==="select"?f.options.find(o=>o.value===v)?.label:String(v)))}review.append(heading,list,el("small","Revisión: "+s.form.revision.slice(0,12)+" · Propuesta: "+s.proposal.proposalId))}
  for(const {control} of fields.values())control.disabled=s.state!=="editing";
  const visible={review:["editing"],confirm:["review"],cancel:["review"],retry:["uncertain"],abandon:["uncertain"],reset:["editing","accepted"]};
  for(const [id,b] of Object.entries(buttons)){b.hidden=!visible[id].includes(s.state);b.disabled=b.hidden}
 }
 function reviewNow(){try{session.review();render();buttons.confirm.focus()}catch(e){status.textContent=e.message}}
 async function confirm(){const pending=session.confirm(send);render();await pending;render()}
 button("review","Revisar propuesta",reviewNow);button("confirm",definition.submitLabel,confirm);button("cancel","Volver a editar",()=>{session.cancel();render()});button("retry","Reintentar envío",confirm);button("abandon","Cerrar sin confirmar",()=>{session.abandon();render()});button("reset","Restablecer",()=>{session.reset();updateControls(session.snapshot().values);render()});
 body.addEventListener("submit",e=>{e.preventDefault();if(session.snapshot().state==="editing")reviewNow()});updateControls(session.snapshot().values);render();
 return {snapshot:session.snapshot,invalidate(){session.invalidate();render()}};
}
