import { GEOMETRY_PATCH_HTML } from "./geometry-patch-resource.js";

export const GEOMETRY_VIEWPORT_URI="ui://mauroprime/geometry-viewport/v1.html";
export const GEOMETRY_VIEWPORT_OPEN="geometry_viewport_open";
function once(source:string,old:string,next:string){
 if(source.split(old).length!==2)throw Error("Geometry viewport composition anchor changed: "+old.slice(0,80));
 return source.replace(old,()=>next);
}
const viewportScript=String.raw`
const view3=$("view3"),g3=view3.getContext("2d");
let mode3=true,yaw3=-0.55,pitch3=0.42,zoom3=1,wire3=false,edit3=false,drag3=null,hits3=[],scale3=1;
function rotate3(p){const c=Math.cos(yaw3),s=Math.sin(yaw3),a=p[0]*c+p[1]*s,b=-p[0]*s+p[1]*c;return [a,b*Math.cos(pitch3)-p[2]*Math.sin(pitch3),b*Math.sin(pitch3)+p[2]*Math.cos(pitch3)]}
function mesh3(){
 const vertices=[];const half=Math.max(.25,depth/2);
 for(const y of [-half,half])for(const ring of [base.boundary,pts])for(const p of ring)vertices.push([p.x-170,y,p.z-92]);
 const faces=[];
 for(let i=0;i<8;i++){const j=(i+1)%8;faces.push({ids:[i,j,8+j,8+i],type:0,index:i},{ids:[16+i,24+i,24+j,16+j],type:1,index:i},{ids:[i,16+i,16+j,j],type:2,index:i},{ids:[8+i,8+j,24+j,24+i],type:3,index:i})}
 return {vertices,faces};
}
function draw3(){
 if(!base||!g3)return;
 const w=720,h=480;view3.width=w;view3.height=h;
 g3.fillStyle="#151b24";g3.fillRect(0,0,w,h);
 g3.strokeStyle="#ffffff0b";g3.lineWidth=1;
 for(let x=0;x<w;x+=24){g3.beginPath();g3.moveTo(x,0);g3.lineTo(x,h);g3.stroke()}
 for(let y=0;y<h;y+=24){g3.beginPath();g3.moveTo(0,y);g3.lineTo(w,y);g3.stroke()}
 scale3=Math.min(w/205,h/150)*zoom3;
 const mesh=mesh3(),rot=mesh.vertices.map(rotate3),p=rot.map(q=>[w/2+q[0]*scale3,h/2-q[2]*scale3,q[1]]);
 const bad=base.faces.map(ids=>{const map=new Map([...base.boundary,...pts].map(v=>[v.id,v]));const f=ids.map(id=>map.get(id));return !f.every((a,i)=>{const b=f[(i+1)%4],c=f[(i+2)%4];return(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)<0})});
 mesh.faces.map(f=>({...f,d:f.ids.reduce((n,i)=>n+rot[i][1],0)/4})).sort((a,b)=>b.d-a.d).forEach(f=>{
  g3.beginPath();f.ids.forEach((id,i)=>{const q=p[id];i?g3.lineTo(q[0],q[1]):g3.moveTo(q[0],q[1])});g3.closePath();
  if(!wire3){g3.fillStyle=bad[f.index]&&f.type<2?"#783d43":["#326c79","#22505a","#374c5b","#277782"][f.type];g3.fill()}
  g3.strokeStyle=bad[f.index]&&f.type<2?"#ff7979":wire3?"#7ed3d1aa":"#82c2c6";g3.lineWidth=1.4;g3.stroke()
 });
 hits3=p.slice(8,16).map((q,i)=>({q,i}));
 for(const {q,i} of hits3){g3.beginPath();g3.arc(q[0],q[1],i===selected?8:5,0,Math.PI*2);g3.fillStyle=i===selected?"#ffbc54":"#65d5cf";g3.fill();g3.strokeStyle="#14242c";g3.stroke();g3.fillStyle="#f1f7f9";g3.font="13px system-ui";g3.fillText("V"+i,q[0]+10,q[1]-7)}
 g3.fillStyle="#adbac5";g3.font="13px system-ui";g3.fillText("XZ · volumen extruido de prueba · 32 vértices / 32 quads",12,22);g3.fillText(edit3?"Editar: arrastrá un vértice frontal":"Orbitar: arrastrá el fondo · rueda: zoom",12,h-13)
}
function event3(e){const b=view3.getBoundingClientRect();return {x:(e.clientX-b.left)*view3.width/b.width,y:(e.clientY-b.top)*view3.height/b.height}}
view3.addEventListener("pointerdown",e=>{
 if(!base||busy||!initialized||drag3)return;
 const q=event3(e),hit=hits3.map(v=>({...v,d:Math.hypot(v.q[0]-q.x,v.q[1]-q.y)})).sort((a,b)=>a.d-b.d)[0];
 if(edit3){if(!hit||hit.d>18)return;selected=hit.i;commit();drag3={id:e.pointerId,x:q.x,y:q.y,vertex:hit.i};}
 else {drag3={id:e.pointerId,x:q.x,y:q.y,vertex:null,total:0,hit:hit&&hit.d<18?hit.i:null}}
 view3.setPointerCapture(e.pointerId);draw3();controls();e.preventDefault()
});
view3.addEventListener("pointermove",e=>{
 if(!drag3||drag3.id!==e.pointerId)return;const q=event3(e),dx=q.x-drag3.x,dy=q.y-drag3.y;drag3.x=q.x;drag3.y=q.y;
 if(drag3.vertex===null){drag3.total+=Math.hypot(dx,dy);yaw3+=dx*.006;pitch3=clamp(pitch3+dy*.006,-1.35,1.35);draw3()}
 else {
  const cx=Math.cos(yaw3),cp=Math.cos(pitch3);
  if(Math.abs(cx)<.25||Math.abs(cp)<.25){setStatus("Vista demasiado lateral para editar XZ. Usá Frontal.");return}
  const deltaX=dx/(scale3*cx),deltaZ=(-dy/scale3+deltaX*Math.sin(yaw3)*Math.sin(pitch3))/cp;
  const i=drag3.vertex,p=pts[i];pts[i]={id:p.id,x:Math.round(clamp(p.x+deltaX,101,239)*10)/10,z:Math.round(clamp(p.z+deltaZ,47,137)*10)/10};invalidate();render()
 }
});
function finish3(e){if(!drag3||e.pointerId!==drag3.id)return;if(drag3.vertex===null&&drag3.total<5&&drag3.hit!==null)selected=drag3.hit;drag3=null;if(view3.hasPointerCapture(e.pointerId))view3.releasePointerCapture(e.pointerId);render()}
view3.addEventListener("pointerup",finish3);view3.addEventListener("pointercancel",finish3);view3.addEventListener("lostpointercapture",()=>{drag3=null});
view3.addEventListener("wheel",e=>{if(!base)return;e.preventDefault();zoom3=clamp(zoom3*Math.exp(-e.deltaY*.001),.55,2.8);draw3()},{passive:false});
function toggle3(){mode3=!mode3;svg.style.display=mode3?"none":"block";view3.style.display=mode3?"block":"none";$("mode3").textContent=mode3?"Plano 2D":"Vista 3D";draw3()}
$("mode3").onclick=toggle3;
$("orbit3").onclick=()=>{edit3=!edit3;$("orbit3").textContent=edit3?"Modo: editar":"Modo: orbitar";draw3()};
$("wire3").onclick=()=>{wire3=!wire3;$("wire3").textContent=wire3?"Sólido":"Aristas";draw3()};
$("front3").onclick=()=>{yaw3=0;pitch3=0;zoom3=1;draw3()};
$("iso3").onclick=()=>{yaw3=-.55;pitch3=.42;zoom3=1;draw3()};
$("full3").onclick=async()=>{try{if(typeof window.openai?.requestDisplayMode==="function")await window.openai.requestDisplayMode({mode:"fullscreen"});else setStatus("El host no ofrece pantalla completa en este componente.")}catch(e){setStatus("Pantalla completa no disponible: "+e.message)}};
function geometryMessageBlocks(message){
 draw3();const png=view3.toDataURL("image/png").split(",")[1];
 const evidence={projection:"orthographic-3d",yaw:yaw3,pitch:pitch3,zoom:zoom3,wireframe:wire3,selectedVertex:selected===null?null:pts[selected].id,vertices3d:mesh3().vertices,faceCount:32,source:"synthetic-extrusion",imageIncluded:!!png&&png.length<=350000};
 const blocks=[{type:"text",text:message+"\nVista 3D: "+JSON.stringify(evidence)}];
 if(evidence.imageIncluded)blocks.push({type:"image",mimeType:"image/png",data:png});
 return blocks;
}
svg.style.display="none";
`;
let html=GEOMETRY_PATCH_HTML;
html=once(html,"<h2>Geometry Patch Lab</h2>","<h2>Geometry Lab · 3D</h2>");
html=once(html,'<svg id="canvas"', '<div class="toolbar"><button id="mode3">Plano 2D</button><button id="orbit3">Modo: orbitar</button><button id="wire3">Aristas</button><button id="front3">Frontal</button><button id="iso3">Perspectiva</button><button id="full3">Pantalla completa</button></div><canvas id="view3" width="720" height="480" aria-label="Viewport 3D interactivo" style="display:block;width:100%;height:auto;max-height:60vh;object-fit:contain;touch-action:none;background:#151b24;border-radius:8px;margin:8px 0"></canvas><svg id="canvas"');
html=once(html," controls()\n}"," controls();draw3()\n}");
html=once(html,'if(!base||busy||!initialized||drag!==null)return;busy=true;','if(!base||busy||!initialized||drag!==null||drag3!==null)return;busy=true;');
html=once(html,'content:[{type:"text",text:message}]','content:geometryMessageBlocks(message)');
html=once(html,'setStatus("Arrastrá un vértice para comenzar.");','setStatus("Orbitá el modelo o activá el modo de edición.");');
html=once(html,"(async()=>{try{const r=await rpc",viewportScript+"\n(async()=>{try{const r=await rpc");
export const GEOMETRY_VIEWPORT_HTML=html;
