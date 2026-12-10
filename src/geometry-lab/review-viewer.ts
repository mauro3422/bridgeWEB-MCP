import crypto from "node:crypto";
import {WORKSPACE_HTML} from "./viewer.js";
export const REVIEW_URI="ui://mauroprime/geometry-review/v1.html";
// Versioned derivative of the accepted B93 view. The editable URI and its bytes are untouched.
const baseSha="a459fc53e2d8fea439dbed300794056c3465f5a018049fe6e7b9ff0f14b018be";
function patch(s:string,a:string,b:string){if(s.split(a).length!==2)throw Error("Review viewer baseline drift: "+a.slice(0,80));return s.replace(a,b)}
export function buildReviewViewer(){
 if(crypto.createHash("sha256").update(WORKSPACE_HTML).digest("hex")!==baseSha)throw Error("Review renderer requires B9.3 migration audit");
 let s=WORKSPACE_HTML;
 const edits:[string,string][]=[
 ["</style>",'#orbit,#message,#additive,#save,#undo,#selectionTools,#inspector,#contextMenu,#transformHud{display:none!important} #reviewComponents{max-width:175px;min-height:28px;color:#e2e7ef;background:#26333e;border:1px solid #526171;border-radius:5px;font:12px system-ui;padding:3px 5px;pointer-events:auto} #reviewComponents[hidden]{display:none}</style>'],
 ['<small id="connection">Conectando…</small>','<small id="connection">Conectando…</small><select id="reviewComponents" aria-label="Componente visible" hidden><option value="">Todos los componentes</option></select>'],
 ['<span><i class="dot"></i>Editable · <i class="dot locked"></i>Protegido</span>','<span>Solo lectura · sin cambios en Blender</span>'],
 ['showVertices=true,viewName="3D"','showVertices=false,viewName="3D"'],
 ['function rpc(method,params){return new Promise','function rpc(method,params){if(!["ui/initialize","ui/request-display-mode"].includes(method))return Promise.reject(Error("Revisión de solo lectura"));return new Promise'],
 ['function notify(method,params){host.postMessage','function notify(method,params){if(!["ui/notifications/initialized","ui/notifications/size-changed"].includes(method))return;host.postMessage'],
 ['function toggleEdit(){if(busy||drag||modal)return;','function toggleEdit(){return;'],
 ['else if(!drag.orbit&&drag.total<5)applySelection(drag.hit?[drag.hit]:[],drag.add)','else if(!drag.orbit&&drag.total<5)reviewPick(drag.origin)'],
 ['$("modeLabel").textContent=edit?"Modo edición":"Modo objeto"','$("modeLabel").textContent="Solo lectura"'],
 ['(edit?"G mover · Tab modo · Shift + clic":"Tab editar · Arrastrar para orbitar")','"Arrastrar para orbitar"'],
 ['if(k==="tab"&&!e.shiftKey){e.preventDefault();if(!e.repeat)toggleEdit();return}','if(k==="tab")return;'],
 ['if("grs".includes(k)&&k.length===1&&!e.repeat){e.preventDefault();beginMove(k)}','if("grs".includes(k)&&k.length===1&&!e.repeat){return}'],
 ['if(p.schema!=="geometry-workspace-open-v1")throw Error("Snapshot incompatible");base=p;vertices=copy(p.vertices);','if(p.schema!=="geometry-review-v1"||p.writes!==false||p.originalSceneModified!==false||!["assembly","topology"].includes(p.kind))throw Error("Revisión incompatible");base=p;vertices=copy(p.vertices);selectMode="face";const sel=$("reviewComponents");for(const c of p.components??[]){const opt=document.createElement("option");opt.value=c.componentId;opt.textContent=c.objectName+" · "+c.componentId;sel.appendChild(opt)}sel.hidden=!(p.components?.length);sel.onchange=()=>reviewSelect(sel.value);'],
 ['status("Geometría real importada · "+p.snapshotId.slice(0,12))','status("Vista previa · "+p.artifactId.slice(0,12))'],
 ['function load(r){','function reviewSelect(id){if(!base)return;const c=base.components?.find(x=>x.componentId===id);selection.clear();elementSelection=new Set(c?base.faces.slice(c.start.faces,c.start.faces+c.counts.faces).map(f=>f.id):[]);$("reviewComponents").value=c?id:"";draw()}function reviewPick(p){if(base?.kind!=="assembly"||!showFaces||xray)return;const face=frontFace(p),index=base.faces.findIndex(f=>f.id===face),c=base.components.find(x=>index>=x.start.faces&&index<x.start.faces+x.counts.faces);reviewSelect(c?.componentId??"")}function load(r){'],
 ['name:"Geometry Lab Workspace",version:"1.8.3"','name:"Geometry Lab Review",version:"1.0.0"'],
 ['MCP Apps · B9.3 render','MCP Apps · Revisión 1.0']
 ];
 for(const [a,b] of edits)s=patch(s,a,b);
 return s;
}
export const REVIEW_HTML=buildReviewViewer();
