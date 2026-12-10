import crypto from "node:crypto";
import {WORKSPACE_HTML} from "./viewer.js";
import {LOCAL_MESH_SCRIPT} from "./local-mesh.js";
export const TOPOLOGY_EDITOR_URI="ui://mauroprime/geometry-topology/v1.html";
const pin="a459fc53e2d8fea439dbed300794056c3465f5a018049fe6e7b9ff0f14b018be";
const patch=(s:string,a:string,b:string)=>{if(s.split(a).length!==2)throw Error("Topology editor baseline drift: "+a.slice(0,80));return s.replace(a,b)};
const script=LOCAL_MESH_SCRIPT+String.raw`
let topologyMenuKind="delete",deletePin=null,topologyEdits=[],localNext=0,savedJournal=null;
function localMesh(){return {vertices,edges:base.edges,faces:base.faces,next:localNext}}
function applyLocalMesh(m){vertices=m.vertices;base.edges=m.edges;base.faces=m.faces;localNext=m.next;updateTopologyCounts()}
function rememberLocal(before=vertices){history.push({topology:true,vertices:copy(before),edges:copy(base.edges),faces:copy(base.faces),edits:copy(topologyEdits),next:localNext});if(history.length>30)history.shift()}
function updateTopologyCounts(){$("counts").textContent=vertices.length+" vértices · "+base.edges.length+" aristas · "+base.faces.length+" caras"}
function localDirty(){return topologyEdits.length>0&&JSON.stringify(topologyEdits)!==savedJournal}
function localDraftPayload(){return {state:"LOCAL_TOPOLOGY_DRAFT",snapshotId:base.snapshotId,revision:base.revision,operations:copy(topologyEdits),savedDraftId:draft?.draftId??null,instruction:"Reproducir el diario en el validador de borradores locales; no certificar ni modificar el original Blender."}}
function commitLocalEdit(a){
 if(topologyEdits.length>=128){status("Límite de 128 operaciones en este borrador");return}
 try{const op={operation:a.operation,elementIds:a.elementIds.slice(),...(a.operation==="extrude-face"?{distance:a.distance}:{})},m=localMeshStep(localMesh(),op);rememberLocal();applyLocalMesh(m);topologyEdits.push(op);clearSelection();composer=false;draft=null;status("Cambio local · Ctrl+Z para deshacer · sin guardar");draw();$("workspace").focus({preventScroll:true})}catch(e){status(e.message)}
}
function commitLocalMove(before){
 const moves=vertices.filter((v,i)=>v.xyz.some((n,j)=>n!==before[i].xyz[j])).map(v=>({id:v.id,xyz:v.xyz.slice()}));
 if(!moves.length)return;
 try{if(topologyEdits.length>=128)throw Error("Límite de 128 operaciones");const op={operation:"move",moves},m=localMeshStep({...localMesh(),vertices:before},op);rememberLocal(before);applyLocalMesh(m);topologyEdits.push(op);draft=null;status("Cambios locales · guardar borrador")}catch(e){vertices=before;status(e.message)}
}
async function sendLocalDraft(){
 if(!base||busy||drag||modal||!localDirty())return;busy=true;controls();
 try{const r=unpack(await rpc("tools/call",{name:"geometry_topology_local_save",arguments:{snapshotId:base.snapshotId,revision:base.revision,operations:copy(topologyEdits),...(base.saveTraceId?{traceId:base.saveTraceId}:{})}}));
 if(r.schema!=="geometry-local-draft-v1"||r.state!=="DRAFT"||r.certified!==false||r.originalSceneModified!==false||r.snapshotId!==base.snapshotId||r.revision!==base.revision||JSON.stringify(r.operations)!==JSON.stringify(topologyEdits)||! /^[0-9a-f]{64}$/.test(r.draftId))throw Error("Recibo de borrador inválido");
 draft=r;savedJournal=JSON.stringify(topologyEdits);status("Borrador guardado · "+r.draftId.slice(0,12)+" · no certificado")
 }catch(e){status("Sin guardar: "+e.message+" · Comentá y enviá el borrador para revisión.")}finally{busy=false;controls()}
}
function deleteOperation(){return ({vertex:"delete-vertex",edge:"delete-edge",face:"delete-face"})[selectMode]}
function topologyEligibility(op){
 if(!base||!edit||busy||modal||drag||topologyEdits.length>=128)return null;
 const ids=selectMode==="vertex"?selectedIds():[...elementSelection];
 if(op.startsWith("delete-")&&op!==deleteOperation()||op==="merge-vertices"&&selectMode!=="vertex"||op==="fill-boundary"&&selectMode!=="edge"||["extrude-face","subdivide-face"].includes(op)&&selectMode!=="face")return null;
 const a={snapshotId:base.snapshotId,revision:base.revision,operation:op,elementIds:ids.slice().sort(),editCount:topologyEdits.length};
 try{localMeshStep(localMesh(),{operation:op,elementIds:a.elementIds,...(op==="extrude-face"?{distance:0.12}:{})});return a}catch{return null}
}
function topologyControls(){
 const deleting=topologyMenuKind==="delete",op=deleteOperation(),a=menuOpen&&deleting?topologyEligibility(op):null;
 const label=({vertex:"vértice",edge:"arista",face:"cara"})[selectMode];
 $("requestDelete").hidden=!deleting;$("requestDelete").textContent="Confirmar eliminación de "+label;$("requestDelete").disabled=!a||!deletePin||JSON.stringify(a)!==JSON.stringify(deletePin);
 for(const [id,op] of [["requestExtrude","extrude-face"],["requestSubdivide","subdivide-face"],["requestMerge","merge-vertices"],["requestFill","fill-boundary"]]){
 const b=$(id);b.hidden=deleting||(op==="merge-vertices"?selectMode!=="vertex":op==="fill-boundary"?selectMode!=="edge":selectMode!=="face");b.disabled=!menuOpen||deleting||b.hidden||!topologyEligibility(op)}
 $("extrudeDistanceRow").hidden=deleting||selectMode!=="face";$("constructionMenu").disabled=!selection.size||busy||!!modal;
 $("topologyHint").textContent=deleting?(a?"Selección: "+a.elementIds.join(", ")+". Cambio local inmediato.":"Seleccioná un solo "+label+" sin elementos protegidos afectados."):selectMode==="face"?"Una cara plana y convexa":selectMode==="vertex"?"Dos vértices adyacentes · unión al centro":"Seleccioná un ciclo abierto completo y plano";
}
function topologyRequest(op){
 if(!menuOpen||((topologyMenuKind==="delete")!==op.startsWith("delete-")))return;
 const a=topologyEligibility(op);if(!a){status("Selección no válida o protegida");return}
 if(op.startsWith("delete-")&&(!deletePin||JSON.stringify(a)!==JSON.stringify(deletePin))){status("La selección cambió; abrí de nuevo X");return}
 if(op==="extrude-face"){const d=Number($("extrudeDistance").value);if(!Number.isFinite(d)||d<=0||d>100){status("Distancia mayor a 0 y hasta 100 unidades");return}a.distance=d}
 commitLocalEdit(a);
}
$("requestDelete").onclick=()=>topologyRequest(deleteOperation());$("constructionMenu").onclick=()=>openMenu(undefined,"construction");
for(const [id,op] of [["requestExtrude","extrude-face"],["requestSubdivide","subdivide-face"],["requestMerge","merge-vertices"],["requestFill","fill-boundary"]])$(id).onclick=()=>topologyRequest(op);
`;
export function buildTopologyEditor(){
 if(crypto.createHash("sha256").update(WORKSPACE_HTML).digest("hex")!==pin)throw Error("Topology editor requires explicit B93 migration");
 let s=WORKSPACE_HTML;
 for(const [a,b] of [
 ['</button></div><div id="identity"','</button><button id="constructionMenu" class="iconbtn" title="Construcción topológica" aria-label="Construcción topológica"><svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM12 4v16M4 12h16"/></svg></button></div><div id="identity"'],
 ['<div id="contextMenu" role="group" aria-label="Eliminar selección" hidden><small id="menuTitle">Eliminar</small><button id="requestDelete">Solicitar eliminación al agente</button><button id="cancelMenu">Cancelar · Esc</button><small>La topología requiere validación en Blender.</small></div>','<div id="contextMenu" role="group" aria-label="Operaciones topológicas" hidden><small id="menuTitle">Topología</small><button id="requestDelete">Confirmar eliminación</button><label id="extrudeDistanceRow">Distancia local <input id="extrudeDistance" type="number" min="0.000001" max="100" step="any" value="0.12" style="width:80px"></label><button id="requestExtrude">Extruir cara</button><button id="requestSubdivide">Subdividir al centro</button><button id="requestMerge">Unir al centro</button><button id="requestFill">Rellenar contorno</button><small id="topologyHint"></small><button id="cancelMenu">Cancelar · Esc</button><small>Edición local · no modifica el archivo original.</small></div>'],
 ['$("menuTitle").textContent="Eliminar "+({vertex:"vértices",edge:"aristas",face:"caras"}[selectMode]);$("requestDelete").textContent="Solicitar eliminar "+({vertex:"vértices",edge:"aristas",face:"caras"}[selectMode]);','$("menuTitle").textContent=topologyMenuKind==="delete"?"¿Eliminar "+({vertex:"vértice",edge:"arista",face:"cara"}[selectMode])+"?":"Construcción · "+({vertex:"vértices",edge:"aristas",face:"caras"}[selectMode]);topologyControls();'],
 ['function openMenu(p=lastPointer){if(!edit||busy||modal||!selection.size)return;', 'function openMenu(p=lastPointer,kind="delete"){if(!edit||busy||modal||drag)return;if(!selection.size){status("Seleccioná un elemento primero");return}topologyMenuKind=kind;deletePin=kind==="delete"?topologyEligibility(deleteOperation()):null;'],
 ['else if(edit&&selection.size){e.preventDefault();openMenu(position(e))}', 'else{e.preventDefault();if(menuOpen)closeMenu()}'],
 ['if(menuOpen){if(k==="escape"){e.preventDefault();closeMenu();$("workspace").focus({preventScroll:true})}return}', 'if(menuOpen){if(k==="escape"){e.preventDefault();closeMenu();$("workspace").focus({preventScroll:true})}else if(k==="enter"&&topologyMenuKind==="delete"&&!e.repeat){e.preventDefault();if(!$("requestDelete").disabled)topologyRequest(deleteOperation())}return}'],
 ['function controls(){const faces=selectedFaces(),moves=changed(),','function controls(){topologyControls();const faces=selectedFaces(),moves=changed(),'],
 ['function changed(){return vertices.filter((v,i)=>v.xyz.some((n,j)=>n!==base.vertices[i].xyz[j])).map(v=>({id:v.id,xyz:v.xyz}))}','function changed(){if(!base)return [];const original=new Map(base.vertices.map(v=>[v.id,v.xyz]));return vertices.filter(v=>!original.has(v.id)||v.xyz.some((n,j)=>n!==original.get(v.id)[j])).map(v=>({id:v.id,xyz:v.xyz}))}'],
 ['base=p;vertices=copy(p.vertices);','base=copy(p);const initial=startLocalMesh(p);vertices=initial.vertices;localNext=initial.next;if(p.localDraft){applyLocalMesh(copy(p.localDraft.mesh));topologyEdits=copy(p.localDraft.operations);savedJournal=JSON.stringify(topologyEdits);draft={draftId:p.localDraft.draftId,state:"DRAFT"};}'],
 ['if(history.length){vertices=history.pop();invalidate()}','if(history.length){const h=history.pop();if(h.topology){vertices=h.vertices;base.edges=h.edges;base.faces=h.faces;topologyEdits=h.edits;localNext=h.next;clearSelection();updateTopologyCounts()}else vertices=h;invalidate()}'],
 ['$("save").hidden=!moves.length;','$("save").hidden=!topologyEdits.length;$("save").title="Guardar borrador local";$("save").setAttribute("aria-label",$("save").title);'],
 ['!!drag||!moves.length;','!!drag||!localDirty();'],
 ['context=!!(selection.size||draft||moves.length)','context=!!(selection.size||draft||moves.length||topologyEdits.length)'],
 ['$("save").onclick=async()=>{if(!base','$("save").onclick=async()=>{if(topologyEdits.length){await sendLocalDraft();return}if(!base'],
 ['if(vertices.some((v,i)=>v.xyz.some((n,j)=>n!==m.before[i].xyz[j]))){history.push(m.before);if(history.length>30)history.shift();draft=null;status("Cambios locales · guardar propuesta")}draw()','commitLocalMove(m.before);draw()'],
 ['(!selection.size&&!draft&&!changed().length))return;busy=true;','(!selection.size&&!draft&&!changed().length&&!topologyEdits.length))return;busy=true;'],
 ['proposal=draft??(moves.length?','proposal=topologyEdits.length?localDraftPayload():draft??(moves.length?'],
 ['" · "+(edit?"G mover · Tab modo · Shift + clic"','" · "+(topologyEdits.length?"Borrador topológico local · ":"")+(edit?"G mover · Tab modo · Shift + clic"'],
 ['name:"Geometry Lab Workspace",version:"1.8.3"','name:"Geometry Lab Topology",version:"2.2.0"'],
 ['MCP Apps · B9.3 render','MCP Apps · Topología local 2.2.0'],
 ['</style>','#contextMenu [hidden]{display:none!important} #contextMenu input{color:inherit;background:#202d37;border:1px solid #62717b;border-radius:4px;padding:4px} #contextMenu button:disabled{opacity:.45;cursor:not-allowed}</style>']
 ] as [string,string][])s=patch(s,a,b);
 const start=s.indexOf('$("requestDelete").onclick=async()=>{'),end=s.indexOf('for(const [id,mode] of [["selectVertex"',start);
 if(start<0||end<0||s.indexOf('$("requestDelete").onclick=async()=>{',start+1)>=0)throw Error("Topology handler baseline drift");
 return s.slice(0,start)+script+"\n"+s.slice(end);
}
export const TOPOLOGY_EDITOR_HTML=buildTopologyEditor();
