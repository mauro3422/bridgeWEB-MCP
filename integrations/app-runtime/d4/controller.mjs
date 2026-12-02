const $=id=>document.getElementById(id),host=window.parent;
let ready=false,current=null,pending=null,seq=1,lastSize="",generation=0,closed=false;
const idOk=x=>typeof x==="string"&&/^[a-z][a-z0-9-]{0,39}$/.test(x);
const str=(v,n)=>typeof v==="string"&&v.length<=n;
const arr=(v,n)=>Array.isArray(v)&&v.length<=n;
const num=v=>typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=1e12;
function validComponent(c){
 if(!c||!idOk(c.id)||!str(c.title,120)||(c.detail!==undefined&&!str(c.detail,240)))return false;
 switch(c.kind){
 case "text":return str(c.text,1200);
 case "metric":return str(c.value,80);
 case "progress":return num(c.value)&&c.value>=0&&c.value<=100;
 case "rows":return arr(c.rows,20)&&c.rows.every(r=>r&&str(r.label,120)&&str(r.value,240));
 case "chart":return ["bar","line"].includes(c.style)&&(c.unit===undefined||str(c.unit,24))&&arr(c.points,60)&&c.points.length>0&&c.points.every(p=>p&&str(p.label,120)&&num(p.value));
 case "status":return arr(c.items,20)&&c.items.every(r=>r&&str(r.label,120)&&["ready","pending","failed","unknown"].includes(r.state)&&(r.detail===undefined||str(r.detail,240)));
 case "table":return arr(c.columns,8)&&c.columns.length>0&&c.columns.every(k=>k&&idOk(k.key)&&str(k.label,120))&&new Set(c.columns.map(k=>k.key)).size===c.columns.length&&arr(c.rows,100)&&c.rows.every(r=>r&&typeof r==="object"&&!Array.isArray(r)&&Object.keys(r).length===c.columns.length&&c.columns.every(k=>Object.hasOwn(r,k.key)&&(r[k.key]===null||typeof r[k.key]==="boolean"||num(r[k.key])||str(r[k.key],240))));
 default:return false;
 }
}
function valid(v){
 if(!v||v.schema!=="mauroprime-app-runtime-v2"||!str(v.revision,64)||!/^[a-f0-9]{64}$/.test(v.revision)||v.writes!==false||!["ready","missing","invalid"].includes(v.status)||!["builtin","local"].includes(v.source)||!arr(v.apps,12)||!v.apps.length||!v.apps.every(a=>a&&idOk(a.id)&&str(a.title,120))||new Set(v.apps.map(a=>a.id)).size!==v.apps.length)return false;
 const a=v.app;return !!a&&idOk(a.id)&&v.apps.some(x=>x.id===a.id)&&str(a.title,120)&&str(a.description,240)&&arr(a.components,16)&&a.components.length>0&&a.components.every(validComponent)&&new Set(a.components.map(c=>c.id)).size===a.components.length;
}
function notify(method,params){host.postMessage({jsonrpc:"2.0",method,params},"*")}
function resize(){if(!ready||closed)return;const width=document.documentElement.clientWidth,height=Math.ceil(document.body.getBoundingClientRect().height);const key=width+"x"+height;if(width>0&&height>0&&key!==lastSize){lastSize=key;notify("ui/notifications/size-changed",{width,height})}}
function parseResult(r){if(r?.isError)throw Error("Tool error");return r?.structuredContent??JSON.parse(r?.content?.find(x=>x.type==="text")?.text||"null")}
function render(v){
 if(!valid(v))throw Error("Incompatible v2 payload");
 renderApp(v.app,$("root"));current=v;
 $("revision").textContent="Revisión "+v.revision.slice(0,12)+" · "+(v.source==="local"?"manifest local":"ejemplo integrado");
 $("status").textContent=v.status==="invalid"?"Manifest inválido; se conserva la última revisión válida.":v.status==="missing"&&v.source==="local"?"Manifest ausente; se conserva la revisión disponible.":"";
 $("appSelect").replaceChildren();for(const a of v.apps){const o=el("option",a.title);o.value=a.id;$("appSelect").append(o)}$("appSelect").value=v.app.id;$("appSelect").hidden=v.apps.length<2;controls();resize()
}
function controls(){$("refresh").disabled=!ready||closed||!current||!!pending;$("appSelect").disabled=!!pending||closed}
function clearPending(){if(pending)clearTimeout(pending.timer);pending=null}
function refresh(appId){if(!ready||closed||pending||!idOk(appId))return;const id=++seq,g=generation;pending={id,g,appId,timer:setTimeout(()=>{pending=null;controls();$("status").textContent="No se confirmó la actualización.";if(current)$("appSelect").value=current.app.id},12000)};controls();host.postMessage({jsonrpc:"2.0",id,method:"tools/call",params:{name:"app_runtime_v2_read",arguments:{appId}}},"*")}
$("refresh").onclick=()=>{if(current)refresh(current.app.id)};$("appSelect").onchange=()=>refresh($("appSelect").value);
window.addEventListener("message",e=>{
 if(e.source!==host||e.data?.jsonrpc!=="2.0"||closed)return;const m=e.data;
 if(!ready&&m.id===1&&m.result?.protocolVersion==="2026-01-26"){ready=true;notify("ui/notifications/initialized");controls();resize();return}if(!ready)return;
 if(m.method==="ui/notifications/tool-result"){generation++;clearPending();try{render(parseResult(m.params))}catch{$("status").textContent="Datos incompatibles."}controls()}
 else if(pending&&m.id===pending.id&&!m.method){const p=pending;clearPending();try{if(m.error)throw Error("Host");const v=parseResult(m.result);if(v?.app?.id!==p.appId)throw Error("Unexpected app");if(p.g===generation)render(v)}catch{$("status").textContent="No se pudo actualizar.";if(current)$("appSelect").value=current.app.id}controls()}
 else if(m.method==="ping"&&m.id!==undefined)host.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*");
 else if(m.method==="ui/resource-teardown"&&m.id!==undefined){clearPending();closed=true;ready=false;controls();observer?.disconnect();host.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*")}
});
const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(resize):null;observer?.observe(document.body);
if(host!==window)host.postMessage({jsonrpc:"2.0",id:1,method:"ui/initialize",params:{appInfo:{name:"App Runtime V2",version:"2.0.0"},appCapabilities:{},protocolVersion:"2026-01-26"}},"*");
