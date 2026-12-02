// MCP Apps lifecycle; only a trusted tool-result definition can mount a form.
const host=window.parent,root=document.getElementById("root"),status=document.getElementById("host-status");
let ready=false,closed=false,ui=null,definition=null,lastSize="",observer=null;
const transport=createProposalTransport({host,ready:()=>ready&&!closed});
const notify=(method,params={})=>host.postMessage({jsonrpc:"2.0",method,params},"*");
function resize(){if(!ready||closed)return;const width=document.documentElement.clientWidth,height=Math.ceil(document.body.getBoundingClientRect().height);const key=width+"x"+height;if(width>0&&height>0&&key!==lastSize){lastSize=key;notify("ui/notifications/size-changed",{width,height})}}
function accept(raw){
 if(raw?.isError)throw Error("Tool result error");
 const value=raw?.structuredContent??JSON.parse(raw?.content?.find(c=>c.type==="text")?.text||"null");
 if(!value||value.schema!=="mauroprime-form-open-v1"||value.writes!==false||value.source!=="builtin")throw Error("Incompatible form result");
 const next=validateForm(value.form);
 if(definition){
  if(JSON.stringify(next)===JSON.stringify(definition))return;
  ui?.invalidate();status.textContent="Cambió la definición. Volvé a abrir el formulario.";return;
 }
 definition=next;ui=mountForm(root,next,transport.send);status.textContent="Datos de demostración. No se ejecutan acciones.";resize()
}
function close(){if(closed)return;closed=true;ready=false;ui?.invalidate();transport.close();observer?.disconnect();window.removeEventListener("message",receive)}
function receive(e){if(e.source!==host||e.data?.jsonrpc!=="2.0"||closed)return;const m=e.data;
 if(!ready&&m.id===1&&m.result?.protocolVersion==="2026-01-26"){ready=true;notify("ui/notifications/initialized");resize();return}
 if(!ready)return;
 if(m.method==="ui/notifications/tool-result"){try{accept(m.params)}catch{ui?.invalidate();status.textContent="Datos de formulario incompatibles."}}
 else if(m.method==="ping"&&m.id!==undefined)host.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*");
 else if(m.method==="ui/resource-teardown"&&m.id!==undefined){close();host.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*")}
}
window.addEventListener("message",receive);window.addEventListener("pagehide",close,{once:true});observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(resize):null;observer?.observe(document.body);
if(host!==window)host.postMessage({jsonrpc:"2.0",id:1,method:"ui/initialize",params:{appInfo:{name:"MauroPrime Forms",version:"1.0.0"},appCapabilities:{},protocolVersion:"2026-01-26"}},"*");
