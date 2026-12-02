// New immutable MCP resource, fixed read-only refresh target. No action dispatch.
const host=window.parent,root=document.getElementById("root"),status=document.getElementById("host-status"),refresh=document.getElementById("refresh"),revision=document.getElementById("revision");
let ready=false,closed=false,ui=null,definition=null,lastSize="",observer=null,pending=null,seq=1,invalidated=false;
const transport=createProposalTransport({host,ready:()=>ready&&!closed&&!invalidated});
const notify=(method,params={})=>host.postMessage({jsonrpc:"2.0",method,params},"*");
const validRevision=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function controls(){refresh.disabled=!ready||closed||!definition||!!pending||invalidated}
function resize(){if(!ready||closed)return;const width=document.documentElement.clientWidth,height=Math.ceil(document.body.getBoundingClientRect().height),key=width+"x"+height;if(width>0&&height>0&&key!==lastSize){lastSize=key;notify("ui/notifications/size-changed",{width,height})}}
function clearPending(){if(pending)clearTimeout(pending.timer);pending=null;controls()}
function invalidate(message){invalidated=true;ui?.invalidate();status.textContent=message;controls();resize()}
function parseResult(raw){if(raw?.isError)throw Error("Tool result error");return raw?.structuredContent??JSON.parse(raw?.content?.find(c=>c.type==="text")?.text||"null")}
function accept(raw){
 const v=parseResult(raw);
 if(!v||v.schema!=="mauroprime-form-open-v2"||v.source!=="registry"||v.writes!==false||!validRevision(v.catalogRevision))throw Error("Incompatible dynamic form result");
 const next=validateForm(v.form);
 if(definition){
  if(next.appId!==definition.appId||next.formId!==definition.formId||JSON.stringify(next)!==JSON.stringify(definition)){invalidate("Cambió el formulario. Abrí la revisión actual desde el chat.");return}
  if(!invalidated)status.textContent="Revisión comprobada. No se ejecutan acciones.";
 }else{
  if(invalidated)throw Error("Reopen required");
  definition=next;ui=mountForm(root,next,transport.send);status.textContent="Formulario del registro. No se ejecutan acciones.";
 }
 revision.textContent=next.appId+" / "+next.formId+" · "+next.revision.slice(0,12);controls();resize();
}
function read(){
 if(!ready||closed||!definition||pending||invalidated)return;
 if(seq>=9999){invalidate("Límite de consultas; volvé a abrir el formulario.");return}
 const id=++seq;pending={id,timer:setTimeout(()=>{clearPending();invalidate("No se pudo verificar la revisión. Volvé a abrir el formulario.")},12000)};
 controls();
 try{host.postMessage({jsonrpc:"2.0",id,method:"tools/call",params:{name:"app_forms_v2_read",arguments:{appId:definition.appId,formId:definition.formId}}},"*")}catch{clearPending();invalidate("No se pudo verificar la revisión.")}
}
refresh.addEventListener("click",read);
function close(){if(closed)return;closed=true;ready=false;clearPending();ui?.invalidate();transport.close();observer?.disconnect();window.removeEventListener("message",receive);controls()}
function receive(e){if(e.source!==host||e.data?.jsonrpc!=="2.0"||closed)return;const m=e.data;
 if(!ready&&m.id===1&&m.result?.protocolVersion==="2026-01-26"){ready=true;notify("ui/notifications/initialized");controls();resize();return}
 if(!ready)return;
 if(m.method==="ui/notifications/tool-result"){clearPending();try{accept(m.params)}catch{invalidate("Datos incompatibles. Volvé a abrir el formulario.")}}
 else if(pending&&m.id===pending.id&&!m.method){clearPending();try{if(m.error)throw Error("Host error");accept(m.result)}catch{invalidate("No se pudo verificar la revisión. Volvé a abrir el formulario.")}}
 else if(m.method==="ping"&&m.id!==undefined)host.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*");
 else if(m.method==="ui/resource-teardown"&&m.id!==undefined){close();host.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*")}
}
window.addEventListener("message",receive);window.addEventListener("pagehide",close,{once:true});observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(resize):null;observer?.observe(document.body);controls();
if(host!==window)host.postMessage({jsonrpc:"2.0",id:1,method:"ui/initialize",params:{appInfo:{name:"MauroPrime Dynamic Forms",version:"2.0.0"},appCapabilities:{},protocolVersion:"2026-01-26"}},"*");
