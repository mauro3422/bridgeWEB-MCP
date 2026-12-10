import crypto from "node:crypto";
import {REVIEW_HTML} from "./review-viewer.js";
export const ASSEMBLY_EDITOR_URI="ui://mauroprime/geometry-assembly/v1.html";
const pin="7c813b1a7bf477c6e3faf2ec0fa8f5895f48d7ccca2c6b12dde73f12d97954d1";
const patch=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error("Assembly editor baseline drift: "+a.slice(0,80));return s.replace(a,b)};
const panel='<div id="componentEditor" hidden role="group" aria-label="Transformar componente"><label>Operación <select id="componentOperation"><option value="g">Mover</option><option value="r">Rotar (grados)</option><option value="s">Escala uniforme</option></select></label><div id="componentValues"><label>X <input id="componentX" type="number" value="0" step="any"></label><label>Y <input id="componentY" type="number" value="0" step="any"></label><label>Z <input id="componentZ" type="number" value="0" step="any"></label></div><label id="componentScaleRow" hidden>Factor <input id="componentScale" type="number" value="1" step="any"></label><div id="componentActions"><button id="componentReset">Restablecer</button><button id="componentSubmit" disabled>Solicitar revisión</button></div><small id="componentStatus" role="status">Cambios locales · sin aplicar</small></div>';
const script=String.raw`
let assemblyPending=null,componentBusy=false;
const componentSelected=()=>base?.components?.find(c=>c.componentId===$("reviewComponents").value);
function componentReset(){
 assemblyPending=null;vertices=copy(base.vertices);for(const id of ["componentX","componentY","componentZ"])$(id).value="0";$("componentScale").value="1";$("componentSubmit").disabled=true;$("componentStatus").textContent="Cambios locales · sin aplicar";draw()
}
function componentUI(){
 const on=!!componentSelected();$("componentEditor").hidden=!on;$("componentValues").hidden=$("componentOperation").value==="s";$("componentScaleRow").hidden=$("componentOperation").value!=="s";
}
function componentPreview(){
 const c=componentSelected();if(!c||componentBusy)return;
 const op=$("componentOperation").value,ids=["componentX","componentY","componentZ"],values=ids.map(id=>$(id).value.trim()),raw=values.map(Number),scaleText=$("componentScale").value.trim(),factor=Number(scaleText);
 assemblyPending=null;vertices=copy(base.vertices);$("componentSubmit").disabled=true;
 if((op==="s"?(!scaleText||!Number.isFinite(factor)||factor<.001||factor>100):(values.some(x=>!x)||raw.some(x=>!Number.isFinite(x)||Math.abs(x)>10000)))){$("componentStatus").textContent="Valores fuera de rango";draw();return}
 const t=op==="g"?raw:[0,0,0],ang=op==="r"?raw.map(v=>v*Math.PI/180):[0,0,0],k=op==="s"?factor:1,[x,y,z]=ang,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
 const r=[[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]].map(row=>row.map(v=>v*k));
 const origin=c.transform.slice(0,3).map(row=>row[3]),next=r.map((row,i)=>[...Array.from({length:3},(_,j)=>row.reduce((n,v,h)=>n+v*c.transform[h][j],0)),origin[i]+t[i]]);next.push([0,0,0,1]);
 const [a,b,d]=next,det=a[0]*(b[1]*d[2]-b[2]*d[1])-a[1]*(b[0]*d[2]-b[2]*d[0])+a[2]*(b[0]*d[1]-b[1]*d[0]);
 if(next.flat().some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)||!Number.isFinite(det)||Math.abs(det)<1e-9){$("componentStatus").textContent="Transformación inválida";draw();return}
 const moving=op==="s"?factor!==1:raw.some(v=>v!==0);
 if(!moving){$("componentStatus").textContent="Sin cambios";draw();return}
 for(let i=c.start.vertices;i<c.start.vertices+c.counts.vertices;i++){const v=base.vertices[i].xyz,xyz=r.map((row,j)=>origin[j]+t[j]+row.reduce((n,m,h)=>n+m*(v[h]-origin[h]),0));if(xyz.some(n=>!Number.isFinite(n)||Math.abs(n)>1e9)){$("componentStatus").textContent="Geometría fuera de rango";vertices=copy(base.vertices);draw();return}vertices[i]={...vertices[i],xyz}}
 assemblyPending={assemblyId:base.artifactId,componentId:c.componentId,expectedSnapshotId:c.snapshotId,expectedRevision:c.revision,transform:next};
 $("componentSubmit").disabled=false;$("componentStatus").textContent="Vista previa local · revisión pendiente";draw()
}
$("componentOperation").onchange=()=>{componentReset();componentUI()};
for(const id of ["componentX","componentY","componentZ","componentScale"])$(id).oninput=componentPreview;
$("componentReset").onclick=componentReset;
$("componentSubmit").onclick=async()=>{
 if(!assemblyPending||componentBusy)return;
 componentBusy=true;$("componentSubmit").disabled=true;for(const id of ["reviewComponents","componentOperation","componentX","componentY","componentZ","componentScale","componentReset"])$(id).disabled=true;
 const request=copy(assemblyPending);
 try{await rpc("ui/message",{role:"user",content:[{type:"text",text:"Solicitud de revisión de componente (sin aplicar): "+JSON.stringify({state:"ASSEMBLY_REVISION_REQUEST_ONLY",...request,instruction:"Usar revisión de un componente del ensamblaje padre exacto. Mostrar borrador hijo; no modificar fuentes ni promover a Blender."})}]});$("componentStatus").textContent="Solicitud enviada · esperar revisión nueva"}catch(e){$("componentStatus").textContent=e.message;$("componentSubmit").disabled=false}finally{componentBusy=false;for(const id of ["reviewComponents","componentOperation","componentX","componentY","componentZ","componentScale","componentReset"])$(id).disabled=false}
};
function componentKey(k){if(!componentSelected()||componentBusy)return; $("componentOperation").value=k;componentReset();componentUI();$(k==="s"?"componentScale":"componentX").focus()}
`;
export function buildAssemblyEditor(){
 if(crypto.createHash("sha256").update(REVIEW_HTML).digest("hex")!==pin)throw Error("Assembly editor requires explicit review baseline migration");
 let s=REVIEW_HTML;
 const edits:[string,string][]=[
 ['<span>Solo lectura · sin cambios en Blender</span>','<span>Ensamblaje · borrador local</span>'],
 ['<select id="reviewComponents" aria-label="Componente visible" hidden><option value="">Todos los componentes</option></select>','<select id="reviewComponents" aria-label="Componente a transformar" hidden><option value="">Todos los componentes</option></select>'+panel],
 ['</style>','#componentEditor{display:grid;gap:5px;width:min(240px,65vw);padding:8px;background:#202c38;border:1px solid #566979;border-radius:6px;pointer-events:auto;font:12px system-ui}#componentEditor[hidden],#componentEditor [hidden]{display:none!important}#componentEditor label{display:flex;align-items:center;gap:4px}#componentEditor select,#componentEditor input,#componentEditor button{color:inherit;background:#293947;border:1px solid #586b7b;border-radius:4px;padding:5px;font:12px system-ui}#componentValues{display:flex;gap:4px}#componentValues label{flex:1;min-width:0}#componentValues input{width:100%;min-width:0}#componentScale{width:82px}#componentActions{display:flex;gap:4px;flex-wrap:wrap}#componentEditor button:disabled{opacity:.4}#componentStatus{color:#b9ccd4}</style>'],
 ['["ui/initialize","ui/request-display-mode"].includes(method)','["ui/initialize","ui/request-display-mode","ui/message"].includes(method)'],
 ['if(p.schema!=="geometry-review-v1"||p.writes!==false||p.originalSceneModified!==false||!["assembly","topology"].includes(p.kind))','if(p.schema!=="geometry-review-v1"||p.writes!==false||p.originalSceneModified!==false||p.kind!=="assembly")'],
 ['function reviewSelect(id){if(!base)return;','function reviewSelect(id){if(!base||componentBusy)return;if(assemblyPending)componentReset();'],
 ['$("reviewComponents").value=c?id:"";draw()}','$("reviewComponents").value=c?id:"";componentUI();draw()}'],
 ['$("modeLabel").textContent="Solo lectura"','$("modeLabel").textContent="Ensamblaje"'],
 ['if("grs".includes(k)&&k.length===1&&!e.repeat){return}','if("grs".includes(k)&&k.length===1&&!e.repeat){e.preventDefault();componentKey(k);return}'],
 ['name:"Geometry Lab Review",version:"1.0.0"','name:"Geometry Lab Assembly",version:"1.0.0"'],
 ['MCP Apps · Revisión 1.0','MCP Apps · Ensamblaje 1.0'],
 ['function load(r){',script+"\nfunction load(r){"]
 ];
 for(const [a,b] of edits)s=patch(s,a,b);return s;
}
export const ASSEMBLY_EDITOR_HTML=buildAssemblyEditor();
