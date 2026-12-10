import { z } from "zod";

export const GEOMETRY_PATCH_URI = "ui://mauroprime/geometry-patch/v1.html";
export const GEOMETRY_PATCH_OPEN = "geometry_patch_open";
export const GEOMETRY_PATCH_VALIDATE = "geometry_patch_validate";
const B = [[100,138],[170,138],[240,138],[240,92],[240,46],[170,46],[100,46],[100,92]];
const V = [[135,122],[170,122],[205,122],[216,92],[205,62],[170,62],[135,62],[124,92]];
export const PATCH_REVISION = "synthetic-xz-ring-v1";
const vertex = z.object({id:z.string().regex(/^V[0-7]$/),x:z.number().finite().min(100).max(240),z:z.number().finite().min(46).max(138)}).strict();
const proposalSchema = z.object({revision:z.literal(PATCH_REVISION),vertices:z.array(vertex).length(8),recessDepthMm:z.number().finite().min(0).max(10)}).strict();
export const geometryPatchInputSchema = {
 type:"object" as const,additionalProperties:false,
 required:["revision","vertices","recessDepthMm"],
 properties:{revision:{type:"string",enum:[PATCH_REVISION]},vertices:{type:"array",minItems:8,maxItems:8,items:{type:"object",additionalProperties:false,required:["id","x","z"],properties:{id:{type:"string",pattern:"^V[0-7]$"},x:{type:"number",minimum:100,maximum:240},z:{type:"number",minimum:46,maximum:138}}}},recessDepthMm:{type:"number",minimum:0,maximum:10}}
};
export function geometryPatchOpen(args:Record<string,unknown>){
 if(Object.keys(args).length)throw Error("Geometry Patch Lab accepts no arguments");
 return {schema:"geometry-patch-open-v1",revision:PATCH_REVISION,source:"synthetic-grid",projection:"XZ",units:"diagram-units",boundary:B.map(([x,z],i)=>({id:"B"+i,x,z,locked:true})),vertices:V.map(([x,z],i)=>({id:"V"+i,x,z})),faces:B.map((_,i)=>["B"+i,"B"+((i+1)%8),"V"+((i+1)%8),"V"+i]),recessDepthMm:5,writes:false};
}
type P={x:number;z:number};
const cross=(a:P,b:P,c:P)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
const dist=(a:P,b:P)=>Math.hypot(a.x-b.x,a.z-b.z);
const EPS=1e-7;
function on(a:P,b:P,p:P){return Math.abs(cross(a,b,p))<=EPS&&p.x>=Math.min(a.x,b.x)-EPS&&p.x<=Math.max(a.x,b.x)+EPS&&p.z>=Math.min(a.z,b.z)-EPS&&p.z<=Math.max(a.z,b.z)+EPS}
function intersects(a:P,b:P,c:P,d:P){const p=cross(a,b,c),q=cross(a,b,d),r=cross(c,d,a),s=cross(c,d,b);return (p*q<0&&r*s<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)}
export function geometryPatchValidate(args:Record<string,unknown>){
 const p=proposalSchema.parse(args), base=geometryPatchOpen({});
 const map=new Map<string,P>(base.boundary.map(v=>[v.id,v]));
 for(const v of p.vertices){if(map.has(v.id))throw Error("Duplicate vertex "+v.id);map.set(v.id,v)}
 const vertices=Array.from({length:8},(_,i)=>({id:"V"+i,...map.get("V"+i)!}));
 if(vertices.some(v=>v.x===undefined))throw Error("Missing vertex");
 const issues:string[]=[];
 for(const v of vertices)if(v.x<=100+EPS||v.x>=240-EPS||v.z<=46+EPS||v.z>=138-EPS)issues.push(v.id+" touches locked boundary");
 const edgeMap=new Map<string,[string,string]>();
 const faces=base.faces.map((ids,i)=>{
  const f=ids.map(id=>map.get(id)!);
  const turns=f.map((a,j)=>cross(a,f[(j+1)%4],f[(j+2)%4]));
  const area=f.reduce((n,a,j)=>n+a.x*f[(j+1)%4].z-f[(j+1)%4].x*a.z,0)/2;
  const lengths=f.map((a,j)=>dist(a,f[(j+1)%4]));
  const convexClockwise=turns.every(x=>x < -EPS);
  if(!convexClockwise||area>=-EPS)issues.push("F"+i+" is inverted, concave or degenerate");
  ids.forEach((a,j)=>{const b=ids[(j+1)%4],key=[a,b].sort().join(":");edgeMap.set(key,[a,b])});
  return {id:"F"+i,signedArea:area,convexClockwise,edgeRatio:Math.min(...lengths)>EPS?Math.max(...lengths)/Math.min(...lengths):null};
 });
 const edges=[...edgeMap.values()];
 for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){const [a,b]=edges[i],[c,d]=edges[j];if(a===c||a===d||b===c||b===d)continue;if(intersects(map.get(a)!,map.get(b)!,map.get(c)!,map.get(d)!))issues.push("Edge crossing "+a+"-"+b+" / "+c+"-"+d)}
 const all=[...map.entries()];
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)if(dist(all[i][1],all[j][1])<=EPS)issues.push("Coincident vertices "+all[i][0]+"/"+all[j][0]);
 const moved=vertices.filter((v,i)=>v.x!==V[i][0]||v.z!==V[i][1]).length;
 return {schema:"geometry-patch-validation-v1",valid:issues.length===0,revision:p.revision,vertices,faces:base.faces,boundary:base.boundary,projection:"XZ",units:"diagram-units",recessDepthMm:p.recessDepthMm,movedVertices:moved,metrics:{vertexCount:16,edgeCount:edges.length,faceCount:8,faces},issues,writes:false,limitations:["Synthetic 2D patch only; no physical scale or 3D solid validation.","No Blender operation performed."]};
}

export const GEOMETRY_PATCH_HTML = String.raw`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Geometry Patch Lab</title>
<style>
:root{color-scheme:light dark;font:14px system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;padding:12px;color:CanvasText;background:Canvas}header,.toolbar,.footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header{justify-content:space-between}h2{font-size:16px;margin:0}small{opacity:.72}button,input{font:inherit;color:inherit}button{padding:7px 10px;border:1px solid #8888;border-radius:7px;background:transparent;cursor:pointer}button:disabled{opacity:.4;cursor:default}button.primary{background:#087f78;color:white;border-color:#087f78}svg{width:100%;height:auto;max-height:55vh;display:block;background:#8881;border-radius:8px;touch-action:none;user-select:none;margin:8px 0}.handle{cursor:grab;touch-action:none}.handle:active{cursor:grabbing}.label{pointer-events:none;fill:currentColor;font-size:10px}.face{fill:#159e9b22;stroke:#159e9b;stroke-width:1}.face.bad{fill:#dc444433;stroke:#dc4444}.boundary{fill:#d99a36}.handle circle{fill:#159e9b;stroke:Canvas;stroke-width:1.5}.handle.selected circle{fill:#e8a139;stroke:#8a5b11;stroke-width:2}.handle .hit{fill:transparent;stroke:none}.toolbar{margin-top:8px}#status{min-height:2em;margin:8px 0;overflow-wrap:anywhere}#details{font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}input{width:58px;border:1px solid #8888;border-radius:5px;padding:5px;background:Canvas}
</style></head><body>
<header><h2>Geometry Patch Lab</h2><small id="connection">Conectando…</small></header>
<div class="toolbar"><button id="undo" disabled>Deshacer</button><button id="reset" disabled>Restablecer</button><small id="selected">Seleccioná un vértice verde</small></div>
<svg id="canvas" viewBox="84 30 172 124" role="group" aria-label="Malla editable en plano XZ"></svg>
<div class="footer"><label>Rebaje <input id="depth" type="number" min="0" max="10" step="0.5" value="5" disabled> mm</label><button id="audit" disabled>Validar</button><button class="primary" id="send" disabled>Enviar al chat</button></div>
<div id="status" role="status" aria-live="polite">Esperando datos de la herramienta…</div><small>Contorno dorado fijo · arrastrá los vértices verdes directamente · maqueta 2D sin acceso a Blender</small><pre id="details"></pre>
<script>
"use strict";
const $=id=>document.getElementById(id), host=window.parent, svg=$("canvas"), ns="http://www.w3.org/2000/svg";
let initialized=false,base=null,pts=[],depth=5,selected=null,drag=null,history=[],pending=new Map(),seq=1,busy=false,revision=0;
const copy=x=>JSON.parse(JSON.stringify(x));
function rpc(method,params){return new Promise((resolve,reject)=>{if(host===window){reject(Error("No hay host MCP Apps"));return}const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error("Sin respuesta del host: "+method))},12000);pending.set(id,{resolve,reject,timer});host.postMessage({jsonrpc:"2.0",id,method,params},"*")})}
function notify(method,params){host.postMessage({jsonrpc:"2.0",method,params},"*")}
function setStatus(s){$("status").textContent=s}
function el(tag,attrs){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs||{}))e.setAttribute(k,String(v));return e}
const y=z=>184-z;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function coords(e){const m=svg.getScreenCTM();if(!m)throw Error("Transformación no disponible");const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return {x:Math.round(clamp(p.x,101,239)*10)/10,z:Math.round(clamp(184-p.y,47,137)*10)/10}}
function snap(){return {vertices:copy(pts),depth}}
function commit(){history.push(snap());if(history.length>50)history.shift()}
function invalidate(){revision++;$("details").textContent="";setStatus("Cambios sin validar")}
function controls(){const enabled=!!base&&!busy&&initialized;$("undo").disabled=!enabled||!history.length;$("reset").disabled=!enabled;$("depth").disabled=!enabled;$("audit").disabled=!enabled;$("send").disabled=!enabled;$("selected").textContent=selected===null?"Seleccioná un vértice verde":pts[selected].id+" · X "+pts[selected].x+" / Z "+pts[selected].z}
function render(){
 if(!base)return;
 const map=new Map([...base.boundary,...pts].map(p=>[p.id,p]));svg.replaceChildren();
 for(const x of [100,120,140,160,180,200,220,240])svg.append(el("path",{d:"M"+x+" 46 V138",stroke:"currentColor",opacity:".08","stroke-width":".4"}));
 for(const z of [46,66,86,106,126,138])svg.append(el("path",{d:"M100 "+y(z)+" H240",stroke:"currentColor",opacity:".08","stroke-width":".4"}));
 for(const ids of base.faces){const f=ids.map(id=>map.get(id));const c=(a,b,d)=>(b.x-a.x)*(d.z-a.z)-(b.z-a.z)*(d.x-a.x);const bad=!f.every((a,i)=>c(a,f[(i+1)%4],f[(i+2)%4])<0);svg.append(el("polygon",{points:f.map(p=>p.x+","+y(p.z)).join(" "),class:"face"+(bad?" bad":"")}))}
 for(const p of base.boundary)svg.append(el("rect",{x:p.x-1.8,y:y(p.z)-1.8,width:3.6,height:3.6,class:"boundary"}));
 pts.forEach((p,i)=>{const g=el("g",{class:"handle"+(i===selected?" selected":""),transform:"translate("+p.x+" "+y(p.z)+")",tabindex:"0",role:"button","aria-label":p.id+" X "+p.x+" Z "+p.z,"data-index":i});g.append(el("circle",{r:8,class:"hit"}),el("circle",{r:3.1}));const label=el("text",{x:4.5,y:-4.5,class:"label"});label.textContent=p.id;g.append(label);svg.append(g)});
 controls()
}
svg.addEventListener("pointerdown",e=>{if(!base||busy||!initialized||drag!==null)return;const g=e.target.closest("[data-index]");if(!g)return;e.preventDefault();selected=Number(g.dataset.index);commit();drag={id:e.pointerId,index:selected};svg.setPointerCapture(e.pointerId);render()});
svg.addEventListener("pointermove",e=>{if(drag===null||e.pointerId!==drag.id)return;e.preventDefault();const p=coords(e);pts[drag.index]={id:pts[drag.index].id,...p};invalidate();render()});
function endDrag(e){if(drag===null||e.pointerId!==drag.id)return;drag=null;if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);controls()}
svg.addEventListener("pointerup",endDrag);svg.addEventListener("pointercancel",endDrag);svg.addEventListener("lostpointercapture",()=>{drag=null});
svg.addEventListener("keydown",e=>{if(!base||busy||!initialized)return;const g=e.target.closest("[data-index]");if(!g)return;const i=Number(g.dataset.index),d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];if(!d)return;e.preventDefault();selected=i;commit();const p=pts[i],step=e.shiftKey?5:1;pts[i]={id:p.id,x:clamp(p.x+d[0]*step,101,239),z:clamp(p.z+d[1]*step,47,137)};invalidate();render();svg.querySelector('[data-index="'+i+'"]').focus()});
$("undo").onclick=()=>{if(!history.length||busy)return;const h=history.pop();pts=h.vertices;depth=h.depth;$("depth").value=depth;invalidate();render()};
$("reset").onclick=()=>{if(!base||busy)return;commit();pts=copy(base.vertices);depth=base.recessDepthMm;$("depth").value=depth;selected=null;invalidate();render()};
$("depth").onchange=()=>{if(busy||!base)return;const n=Number($("depth").value);if(!Number.isFinite(n)){$("depth").value=depth;return}commit();depth=clamp(n,0,10);$("depth").value=depth;invalidate();render()};
function parseResult(r){if(r?.isError)throw Error("La herramienta rechazó la solicitud");if(r?.structuredContent)return r.structuredContent;const b=r?.content?.find?.(b=>b.type==="text");if(b&&b.text.length<65536)return JSON.parse(b.text);throw Error("Sin datos estructurados")}
function load(r){if(base)return;const p=parseResult(r);if(p.schema!=="geometry-patch-open-v1"||p.revision!=="synthetic-xz-ring-v1"||p.vertices?.length!==8||p.boundary?.length!==8||p.faces?.length!==8)throw Error("Datos de malla incompatibles");base=copy(p);pts=copy(p.vertices);depth=p.recessDepthMm;$("depth").value=depth;setStatus("Arrastrá un vértice para comenzar.");render()}
async function audit(send){if(!base||busy||!initialized||drag!==null)return;busy=true;controls();const localRevision=revision;try{
 const proposal={revision:base.revision,vertices:copy(pts),recessDepthMm:depth};
 setStatus("Validando en Bridge…");
 const r=parseResult(await rpc("tools/call",{name:"geometry_patch_validate",arguments:proposal}));
 if(r.schema!=="geometry-patch-validation-v1"||r.revision!==base.revision||revision!==localRevision)throw Error("Respuesta obsoleta o incompatible");
 setStatus(r.valid?"Geometría 2D válida · "+r.movedVertices+" vértices modificados":"Propuesta inválida · "+r.issues.length+" incidencias");
 $("details").textContent=r.valid?"16 vértices / 24 aristas / 8 quads":r.issues.slice(0,12).join("\n");
 if(send){
 const message="Analizá esta propuesta de Geometry Patch Lab, validada por Bridge. No apliques cambios en Blender. Datos: "+JSON.stringify(r);
 await rpc("ui/message",{role:"user",content:[{type:"text",text:message}]});
 setStatus("Propuesta enviada al chat.")
 }
 }catch(e){setStatus("Error: "+String(e.message||e))}finally{busy=false;controls()}}
$("audit").onclick=()=>audit(false);$("send").onclick=()=>audit(true);
window.addEventListener("message",e=>{if(e.source!==host||e.data?.jsonrpc!=="2.0")return;const m=e.data;
 if(m.id!==undefined&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message||"Error MCP Apps")):p.resolve(m.result);return}
 if(initialized&&m.method==="ui/notifications/tool-result"){try{load(m.params)}catch(err){setStatus(err.message)}}
 if(initialized&&m.method==="ui/resource-teardown"&&m.id!==undefined)host.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*")
});
(async()=>{try{const r=await rpc("ui/initialize",{appInfo:{name:"MauroPrime Geometry Patch Lab",version:"1.0.0"},appCapabilities:{},protocolVersion:"2026-01-26"});if(typeof r?.protocolVersion!=="string")throw Error("Protocolo no negociado");initialized=true;$("connection").textContent="MCP Apps conectado";notify("ui/notifications/initialized",{});controls()}catch(e){$("connection").textContent="Sin conexión";setStatus(e.message)}})();
</script></body></html>`;
