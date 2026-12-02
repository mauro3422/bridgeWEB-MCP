import crypto from "node:crypto";
import {WORKSPACE_HTML} from "./viewer.js";
export const TOPOLOGY_EDITOR_URI="ui://mauroprime/geometry-topology/v1.html";
const pin="a459fc53e2d8fea439dbed300794056c3465f5a018049fe6e7b9ff0f14b018be";
const patch=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error("Topology editor baseline drift: "+a.slice(0,80));return s.replace(a,b)};
const script=String.raw`
let topologyMenuKind="delete",deletePin=null,topologyEdits=[];
function deletionPlan(op,id){
 const isV=op==="delete-vertex",isE=op==="delete-edge",isF=op==="delete-face";
 if(!isV&&!isE&&!isF)return null;
 const v=vertices.find(v=>v.id===id),e=base.edges.find(e=>e.id===id),f=base.faces.find(f=>f.id===id);
 if(isV&&!v||isE&&!e||isF&&!f)return null;
 const edgeKey=vs=>vs.slice().sort().join("|"),faceKeys=f=>f.vertices.map((v,i)=>edgeKey([v,f.vertices[(i+1)%f.vertices.length]]));
 const removedV=new Set(isV?[id]:[]),removedE=new Set(base.edges.filter(x=>isV?x.vertices.includes(id):isE&&x.id===id).map(x=>x.id)),removedF=new Set(base.faces.filter(x=>isV?x.vertices.includes(id):isE?faceKeys(x).includes(edgeKey(e.vertices)):x.id===id).map(x=>x.id));
 const affected=new Set([...removedV]),affectedEdges=new Set();for(const x of base.edges)if(removedE.has(x.id))for(const i of x.vertices)affected.add(i);
 for(const x of base.faces)if(removedF.has(x.id)){for(const i of x.vertices)affected.add(i);for(const k of faceKeys(x))affectedEdges.add(k)}
 if(vertices.some(x=>affected.has(x.id)&&x.locked)||base.edges.some(x=>x.locked&&(removedE.has(x.id)||affectedEdges.has(edgeKey(x.vertices)))))return null;
 const vs=vertices.filter(x=>!removedV.has(x.id)),fs=base.faces.filter(x=>!removedF.has(x.id)),es=base.edges.filter(x=>!removedE.has(x.id));
 const incidence=new Map();for(const x of fs)for(const k of faceKeys(x))incidence.set(k,(incidence.get(k)||0)+1);
 const ids=new Set(vs.map(x=>x.id)),keys=new Set(es.map(x=>edgeKey(x.vertices)));
 if(fs.some(x=>x.vertices.some(i=>!ids.has(i))||faceKeys(x).some(k=>!keys.has(k)))||es.some(x=>x.vertices.some(i=>!ids.has(i))))return null;
 return {vertices:vs,faces:fs,edges:es.map(x=>{const count=incidence.get(edgeKey(x.vertices))||0;return {...x,regionFaceCount:count,sourceFaceCount:x.sourceFaceCount-x.regionFaceCount+count}})};
}
function localDelete(a){
 const p=deletionPlan(a.operation,a.elementIds[0]);if(!p)return;
 history.push({topology:true,vertices:copy(vertices),edges:copy(base.edges),faces:copy(base.faces),edits:copy(topologyEdits)});if(history.length>30)history.shift();
 vertices=p.vertices;base.edges=p.edges;base.faces=p.faces;topologyEdits.push({operation:a.operation,elementIds:a.elementIds.slice()});
 clearSelection();composer=false;draft=null;updateTopologyCounts();status("Eliminado localmente · Ctrl+Z para deshacer · sin guardar");draw();$("workspace").focus({preventScroll:true});
}
function updateTopologyCounts(){$("counts").textContent=vertices.length+" vértices · "+base.edges.length+" aristas · "+base.faces.length+" caras"}
function localDraftPayload(){return {state:"LOCAL_TOPOLOGY_DRAFT",snapshotId:base.snapshotId,revision:base.revision,operations:copy(topologyEdits),moves:changed(),instruction:"Borrador local no certificado. Validar el conjunto completo antes de generar candidato; no promover ni sobrescribir el original."}}
async function sendLocalDraft(){
 if(!base||busy||drag||modal||!topologyEdits.length)return;busy=true;controls();
 try{await rpc("ui/message",{role:"user",content:[{type:"text",text:"Solicitud explícita de revisión del borrador local (no aplicar): "+JSON.stringify(localDraftPayload())}]});status("Borrador enviado para revisión · no certificado ni guardado en Blender")}
 catch(e){status(e.message)}finally{busy=false;controls()}
}

function deleteOperation(){return ({vertex:"delete-vertex",edge:"delete-edge",face:"delete-face"})[selectMode]}
function topologyEligibility(op){
 if(!base||!edit||busy||modal||drag)return null;
 const ids=selectMode==="vertex"?selectedIds():[...elementSelection],unique=new Set(ids);
 if(unique.size!==ids.length)return null;
 if(op.startsWith("delete-")){if(op!==deleteOperation()||ids.length!==1||!deletionPlan(op,ids[0]))return null;return {snapshotId:base.snapshotId,revision:base.revision,operation:op,elementIds:ids.slice(),editCount:topologyEdits.length}}
 if(topologyEdits.length||changed().length)return null;
 if(op==="fill-boundary"){
  if(selectMode!=="edge")return null;
  const es=base.edges.filter(e=>e.locked&&e.sourceFaceCount===1&&e.regionFaceCount===1),all=new Set(es.map(e=>e.id)),locked=new Set(es.flatMap(e=>e.vertices));
  if(ids.length<3||ids.length>512||ids.length!==es.length||!ids.every(i=>all.has(i))||base.edges.some(e=>e.sourceFaceCount!==e.regionFaceCount||![1,2].includes(e.sourceFaceCount)||e.locked!==all.has(e.id))||vertices.some(v=>v.locked!==locked.has(v.id)))return null;
  const graph=new Map();for(const e of es){const [a,b]=e.vertices;graph.set(a,[...(graph.get(a)||[]),b]);graph.set(b,[...(graph.get(b)||[]),a])}if([...graph.values()].some(a=>a.length!==2))return null;
  const seen=new Set(),todo=[...graph.keys()].slice(0,1);while(todo.length){const a=todo.pop();if(!seen.has(a)){seen.add(a);todo.push(...graph.get(a))}}if(seen.size!==graph.size)return null;
 }else{
  if(vertices.some(v=>v.locked)||base.edges.some(e=>e.locked||e.sourceFaceCount!==2||e.regionFaceCount!==2))return null;
  if(op==="merge-vertices"){if(selectMode!=="vertex"||ids.length!==2||!base.edges.some(e=>ids.every(id=>e.vertices.includes(id))))return null}
  else if(!["extrude-face","subdivide-face"].includes(op)||selectMode!=="face"||ids.length!==1||!base.faces.some(f=>f.id===ids[0]))return null;
 }
 return {snapshotId:base.snapshotId,revision:base.revision,operation:op,elementIds:ids.slice().sort()};
}
function topologyControls(){
 const deleting=topologyMenuKind==="delete",op=deleteOperation(),a=topologyEligibility(op);
 const label=({vertex:"vértice",edge:"arista",face:"cara"})[selectMode];
 $("requestDelete").hidden=!deleting;$("requestDelete").textContent="Confirmar eliminación de "+label;
 $("requestDelete").disabled=!a||!deletePin||JSON.stringify(a)!==JSON.stringify(deletePin);
 const ops=[["requestExtrude","extrude-face"],["requestSubdivide","subdivide-face"],["requestMerge","merge-vertices"],["requestFill","fill-boundary"]];
 for(const [id,op] of ops){const b=$(id);b.hidden=deleting||(op==="merge-vertices"?selectMode!=="vertex":op==="fill-boundary"?selectMode!=="edge":selectMode!=="face");b.disabled=!topologyEligibility(op)}
 $("extrudeDistanceRow").hidden=deleting||selectMode!=="face";
 $("constructionMenu").disabled=!selection.size||busy||!!modal;
 $("topologyHint").textContent=!deleting&&(changed().length||topologyEdits.length)?"La construcción requiere una revisión nueva o deshacer los cambios locales.":deleting?(a?"Selección: "+a.elementIds.join(", ")+". "+(selectMode==="face"?"Se conserva el contorno.":"Se eliminan también los elementos incidentes.")+" El cambio se verá inmediatamente.":"Seleccioná un solo "+label+" sin elementos protegidos afectados."):selectMode==="face"?"Una cara · malla cerrada":selectMode==="vertex"?"Dos vértices adyacentes · unión al centro":"Seleccioná el contorno completo de un único hueco";
}
async function topologyRequest(op){
 if(!menuOpen||((topologyMenuKind==="delete")!==op.startsWith("delete-")))return;const a=topologyEligibility(op);if(!a){status("Selección no válida o cambios locales pendientes");return}
 if(op.startsWith("delete-")&&(!deletePin||JSON.stringify(a)!==JSON.stringify(deletePin))){status("La selección cambió; abrí de nuevo X");return}
 if(op.startsWith("delete-")){localDelete(a);return}
 if(op==="extrude-face"){const d=Number($("extrudeDistance").value);if(!Number.isFinite(d)||d<=0||d>100){status("Distancia válida: mayor a 0 y hasta 100 unidades locales");return}a.distance=d}
 closeMenu();busy=true;controls();try{
  await rpc("ui/message",{role:"user",content:[{type:"text",text:"Solicitud explícita de candidato topológico (no aplicar al original): "+JSON.stringify({state:"TOPOLOGY_REQUEST_ONLY",...a,instruction:"Usar propuesta y preparación verificadas de Geometry Lab. Mostrar candidato para revisión. No promover ni sobrescribir el original."})}]});
  status("Solicitud enviada · geometría intacta")
 }catch(e){status(e.message)}finally{busy=false;controls()}
}
$("requestDelete").onclick=()=>topologyRequest(deleteOperation());$("constructionMenu").onclick=()=>openMenu(undefined,"construction");
for(const [id,op] of [["requestExtrude","extrude-face"],["requestSubdivide","subdivide-face"],["requestMerge","merge-vertices"],["requestFill","fill-boundary"]])$(id).onclick=()=>topologyRequest(op);
`;
export function buildTopologyEditor(){
 if(crypto.createHash("sha256").update(WORKSPACE_HTML).digest("hex")!==pin)throw Error("Topology editor requires explicit B93 migration");
 let s=WORKSPACE_HTML;
 for(const [a,b] of [
 ['</button></div><div id="identity"','</button><button id="constructionMenu" class="iconbtn" title="Construcción topológica" aria-label="Construcción topológica"><svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM12 4v16M4 12h16"/></svg></button></div><div id="identity"'],
 ['<div id="contextMenu" role="group" aria-label="Eliminar selección" hidden><small id="menuTitle">Eliminar</small><button id="requestDelete">Solicitar eliminación al agente</button><button id="cancelMenu">Cancelar · Esc</button><small>La topología requiere validación en Blender.</small></div>','<div id="contextMenu" role="group" aria-label="Operaciones topológicas" hidden><small id="menuTitle">Topología</small><button id="requestDelete">Confirmar eliminación</button><label id="extrudeDistanceRow">Distancia local <input id="extrudeDistance" type="number" min="0.000001" max="100" step="any" value="0.12" style="width:80px"></label><button id="requestExtrude">Solicitar extrusión</button><button id="requestSubdivide">Solicitar subdivisión</button><button id="requestMerge">Solicitar unión</button><button id="requestFill">Solicitar relleno</button><small id="topologyHint"></small><button id="cancelMenu">Cancelar · Esc</button><small>Edición local · no modifica el archivo original.</small></div>'],
 ['$("menuTitle").textContent="Eliminar "+({vertex:"vértices",edge:"aristas",face:"caras"}[selectMode]);$("requestDelete").textContent="Solicitar eliminar "+({vertex:"vértices",edge:"aristas",face:"caras"}[selectMode]);','$("menuTitle").textContent=topologyMenuKind==="delete"?"¿Eliminar "+({vertex:"vértice",edge:"arista",face:"cara"}[selectMode])+"?":"Construcción · "+({vertex:"vértices",edge:"aristas",face:"caras"}[selectMode]);topologyControls();'],
 ['function openMenu(p=lastPointer){if(!edit||busy||modal||!selection.size)return;', 'function openMenu(p=lastPointer,kind="delete"){if(!edit||busy||modal||drag)return;if(!selection.size){status("Seleccioná un elemento primero");return}topologyMenuKind=kind;deletePin=kind==="delete"?topologyEligibility(deleteOperation()):null;'],
 ['else if(edit&&selection.size){e.preventDefault();openMenu(position(e))}', 'else{e.preventDefault();if(menuOpen)closeMenu()}'],
 ['if(menuOpen){if(k==="escape"){e.preventDefault();closeMenu();$("workspace").focus({preventScroll:true})}return}', 'if(menuOpen){if(k==="escape"){e.preventDefault();closeMenu();$("workspace").focus({preventScroll:true})}else if(k==="enter"&&topologyMenuKind==="delete"&&!e.repeat){e.preventDefault();if(!$("requestDelete").disabled)topologyRequest(deleteOperation())}return}'],
 ['function controls(){const faces=selectedFaces(),moves=changed(),','function controls(){topologyControls();const faces=selectedFaces(),moves=changed(),'],
 ['function changed(){return vertices.filter((v,i)=>v.xyz.some((n,j)=>n!==base.vertices[i].xyz[j])).map(v=>({id:v.id,xyz:v.xyz}))}','function changed(){if(!base)return [];const original=new Map(base.vertices.map(v=>[v.id,v.xyz]));return vertices.filter(v=>v.xyz.some((n,j)=>n!==original.get(v.id)[j])).map(v=>({id:v.id,xyz:v.xyz}))}'],
 ['base=p;vertices=copy(p.vertices);','base=copy(p);vertices=copy(p.vertices);'],
 ['if(history.length){vertices=history.pop();invalidate()}','if(history.length){const h=history.pop();if(h.topology){vertices=h.vertices;base.edges=h.edges;base.faces=h.faces;topologyEdits=h.edits;clearSelection();updateTopologyCounts()}else vertices=h;invalidate()}'],
 ['$("save").hidden=!moves.length;','$("save").hidden=!moves.length&&!topologyEdits.length;$("save").title=topologyEdits.length?"Solicitar revisión del borrador local":"Guardar propuesta";$("save").setAttribute("aria-label",$("save").title);'],
 ['!!drag||!moves.length;','!!drag||(!moves.length&&!topologyEdits.length);'],
 ['context=!!(selection.size||draft||moves.length)','context=!!(selection.size||draft||moves.length||topologyEdits.length)'],
 ['$("save").onclick=async()=>{if(!base','$("save").onclick=async()=>{if(topologyEdits.length){await sendLocalDraft();return}if(!base'],
 ['(!selection.size&&!draft&&!changed().length))return;busy=true;','(!selection.size&&!draft&&!changed().length&&!topologyEdits.length))return;busy=true;'],
 ['proposal=draft??(moves.length?','proposal=topologyEdits.length?localDraftPayload():draft??(moves.length?'],
 ['" · "+(edit?"G mover · Tab modo · Shift + clic"','" · "+(topologyEdits.length?"Borrador topológico local · ":"")+(edit?"G mover · Tab modo · Shift + clic"'],
 ['name:"Geometry Lab Workspace",version:"1.8.3"','name:"Geometry Lab Topology",version:"2.1.0"'],
 ['MCP Apps · B9.3 render','MCP Apps · Topología local 2.1.0'],
 ['</style>','#contextMenu [hidden]{display:none!important} #contextMenu input{color:inherit;background:#202d37;border:1px solid #62717b;border-radius:4px;padding:4px} #contextMenu button:disabled{opacity:.45;cursor:not-allowed}</style>']
 ] as [string,string][])s=patch(s,a,b);
 const start=s.indexOf('$("requestDelete").onclick=async()=>{'),end=s.indexOf('for(const [id,mode] of [["selectVertex"',start);
 if(start<0||end<0||s.indexOf('$("requestDelete").onclick=async()=>{',start+1)>=0)throw Error("Topology handler baseline drift");
 return s.slice(0,start)+script+"\n"+s.slice(end);
}
export const TOPOLOGY_EDITOR_HTML=buildTopologyEditor();
