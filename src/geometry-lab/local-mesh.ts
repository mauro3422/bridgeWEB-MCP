// Deterministic bounded local draft engine shared verbatim by MCP App and server replay.
// Not a Blender certificate. Never accepts or writes a filesystem path.
export type LocalVertex={id:string;xyz:number[];locked:boolean};
export type LocalEdge={id:string;vertices:string[];locked:boolean;sourceFaceCount:number;regionFaceCount:number};
export type LocalFace={id:string;vertices:string[];materialIndex:number};
export type LocalMesh={vertices:LocalVertex[];edges:LocalEdge[];faces:LocalFace[];next:number};
export type LocalEdit={operation:string;elementIds?:string[];distance?:number;moves?:{id:string;xyz:number[]}[]};
export function localMeshStep(mesh:LocalMesh,edit:LocalEdit):LocalMesh{
 const fail=(m:string):never=>{throw Error(m)};
 const m=JSON.parse(JSON.stringify(mesh)) as LocalMesh;
 const key=(a:string,b:string)=>[a,b].sort().join("|"),faceKeys=(f:LocalFace)=>f.vertices.map((v,i)=>key(v,f.vertices[(i+1)%f.vertices.length]));
 const vm=new Map(m.vertices.map(v=>[v.id,v])),em=new Map(m.edges.map(e=>[e.id,e])),fm=new Map(m.faces.map(f=>[f.id,f]));
 const ids=edit.elementIds??[],unique=new Set(ids),op=edit.operation;
 const next=(p:string)=>p+":"+(m.next++);
 const bounded=(p:number[])=>p.length===3&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6);
 const protect=(vs:string[],es:string[]=[])=>{if(vs.some(id=>!vm.has(id)||vm.get(id)!.locked)||es.some(id=>em.get(id)?.locked))fail("Elementos protegidos o inexistentes")};
 const polygon=(loop:string[],map:Map<string,LocalVertex>)=>{
  if(loop.length<3||loop.length>512||new Set(loop).size!==loop.length)fail("Polígono inválido");
  const ps=loop.map(id=>map.get(id)?.xyz??fail("Vértice inexistente")),origin=ps[0];
  const sub=(a:number[],b:number[])=>a.map((x,i)=>x-b[i]),cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a:number[],b:number[])=>a.reduce((s,x,i)=>s+x*b[i],0);
  const radius=Math.max(...ps.map(p=>Math.hypot(...sub(p,origin)))),tol=Math.max(radius,1e-9)*1e-6;
  const n=[0,0,0];for(let i=1;i<ps.length-1;i++){const c=cross(sub(ps[i],origin),sub(ps[i+1],origin));for(let j=0;j<3;j++)n[j]+=c[j]}
  const length=Math.hypot(...n);if(length<=tol*tol)fail("Cara degenerada");const normal=n.map(x=>x/length);
  if(ps.some(p=>Math.abs(dot(sub(p,origin),normal))>tol))fail("La cara debe ser plana");
  // Strict convexity and every other point on the interior side of each directed edge.
  for(let i=0;i<ps.length;i++){const a=ps[i],b=ps[(i+1)%ps.length],ab=sub(b,a);for(let j=0;j<ps.length;j++){if(j===i||j===(i+1)%ps.length)continue;if(dot(cross(ab,sub(ps[j],a)),normal)<=tol*tol)fail("La cara debe ser convexa y no degenerada")}}
  return normal;
 };
 const rebuild=()=>{
  const by=new Map(m.edges.map(e=>[key(...e.vertices as [string,string]),e])),inc=new Map<string,number>();
  for(const f of m.faces)for(let i=0;i<f.vertices.length;i++){const a=f.vertices[i],b=f.vertices[(i+1)%f.vertices.length],k=key(a,b);if(!by.has(k)){const e={id:next("e"),vertices:[a,b],locked:false,sourceFaceCount:0,regionFaceCount:0};m.edges.push(e);by.set(k,e)}inc.set(k,(inc.get(k)||0)+1)}
  m.edges=m.edges.map(e=>{const c=inc.get(key(...e.vertices as [string,string]))||0;return {...e,sourceFaceCount:e.sourceFaceCount-e.regionFaceCount+c,regionFaceCount:c}});
 };
 if(op==="move"){
  const moves=edit.moves??[];if(!moves.length||moves.length>4000||new Set(moves.map(v=>v.id)).size!==moves.length)fail("Movimiento inválido");
  for(const v of moves){protect([v.id]);if(!bounded(v.xyz))fail("Coordenadas inválidas");vm.get(v.id)!.xyz=v.xyz.slice()}
 }else{
  if(!ids.length||ids.length>512||unique.size!==ids.length)fail("Selección inválida");
  if(op.startsWith("delete-")){
   if(ids.length!==1)fail("Seleccioná un elemento");const id=ids[0],v=vm.get(id),e=em.get(id),f=fm.get(id);
   if(op==="delete-vertex"&&!v||op==="delete-edge"&&!e||op==="delete-face"&&!f||!["delete-vertex","delete-edge","delete-face"].includes(op))fail("Elemento inexistente");
   const rv=new Set(op==="delete-vertex"?ids:[]),re=new Set(m.edges.filter(x=>op==="delete-vertex"?x.vertices.includes(id):op==="delete-edge"&&x.id===id).map(x=>x.id)),rf=new Set(m.faces.filter(x=>op==="delete-vertex"?x.vertices.includes(id):op==="delete-edge"?faceKeys(x).includes(key(...e!.vertices as [string,string])):x.id===id).map(x=>x.id));
   const vs=new Set(rv),ks=new Set<string>();for(const x of m.edges)if(re.has(x.id))x.vertices.forEach(v=>vs.add(v));for(const x of m.faces)if(rf.has(x.id)){x.vertices.forEach(v=>vs.add(v));faceKeys(x).forEach(k=>ks.add(k))}
   protect([...vs],m.edges.filter(e=>re.has(e.id)||ks.has(key(...e.vertices as [string,string]))).map(e=>e.id));
   m.vertices=m.vertices.filter(v=>!rv.has(v.id));m.edges=m.edges.filter(e=>!re.has(e.id));m.faces=m.faces.filter(f=>!rf.has(f.id));
  }else if(op==="extrude-face"||op==="subdivide-face"){
   const f=fm.get(ids[0]);if(ids.length!==1||!f)fail("Seleccioná una cara");const face=f!;
   protect(face.vertices,m.edges.filter(e=>faceKeys(face).includes(key(...e.vertices as [string,string]))).map(e=>e.id));const normal=polygon(face.vertices,vm);
   const addFace=(loop:string[])=>m.faces.push({id:next("f"),vertices:loop,materialIndex:face.materialIndex});
   m.faces=m.faces.filter(x=>x.id!==face.id);
   if(op==="extrude-face"){
    const d=edit.distance??0;if(!Number.isFinite(d)||d<=0||d>100)fail("Distancia inválida");
    const top=face.vertices.map(id=>{const xyz=vm.get(id)!.xyz.map((v,i)=>v+normal[i]*d);if(!bounded(xyz))fail("Coordenadas fuera del límite");const v={id:next("v"),xyz,locked:false};m.vertices.push(v);return v.id});
    addFace(top);for(let i=0;i<top.length;i++){const j=(i+1)%top.length;addFace([face.vertices[i],face.vertices[j],top[j],top[i]])}
   }else{
    const v={id:next("v"),xyz:[0,1,2].map(j=>face.vertices.reduce((s,id)=>s+vm.get(id)!.xyz[j],0)/face.vertices.length),locked:false};m.vertices.push(v);for(let i=0;i<face.vertices.length;i++)addFace([face.vertices[i],face.vertices[(i+1)%face.vertices.length],v.id]);
   }
  }else if(op==="merge-vertices"){
   if(ids.length!==2)fail("Seleccioná dos vértices adyacentes");const [a,b]=ids.slice().sort(),edge=m.edges.find(e=>key(...e.vertices as [string,string])===key(a,b));if(!edge)fail("Los vértices deben ser adyacentes");
   const affected=m.faces.filter(f=>f.vertices.includes(a)||f.vertices.includes(b)),incident=m.edges.filter(e=>e.vertices.includes(a)||e.vertices.includes(b));
   protect([...new Set([a,b,...affected.flatMap(f=>f.vertices),...incident.flatMap(e=>e.vertices)])],incident.map(e=>e.id));
   const va=vm.get(a)!,vb=vm.get(b)!;va.xyz=va.xyz.map((x,i)=>(x+vb.xyz[i])/2);m.vertices=m.vertices.filter(v=>v.id!==b);
   const convert=(id:string)=>id===b?a:id;const faces:LocalFace[]=[];
   for(const f of m.faces){const loop=f.vertices.map(convert).filter((x,i,ar)=>x!==ar[(i+ar.length-1)%ar.length]);if(loop.length<3)continue;if(affected.includes(f))polygon(loop,vm);faces.push({...f,vertices:loop})}m.faces=faces;
   const used=new Set<string>();m.edges=m.edges.flatMap(e=>{const v=e.vertices.map(convert),k=key(...v as [string,string]);if(v[0]===v[1]||used.has(k))return [];used.add(k);return [{...e,vertices:v}]});
  }else if(op==="fill-boundary"){
   const selected=ids.map(id=>em.get(id)??fail("Arista inexistente"));
   if(selected.length<3||selected.some(e=>e.sourceFaceCount!==1||e.regionFaceCount!==1))fail("Seleccioná un contorno abierto completo");
   // The only protected exception is the exact full original boundary, not a clipped region.
   const locked=selected.some(e=>e.locked||e.vertices.some(v=>vm.get(v)!.locked));
   if(locked){const all=m.edges.filter(e=>e.locked&&e.sourceFaceCount===1&&e.regionFaceCount===1),allowed=new Set(all.flatMap(e=>e.vertices));if(all.length!==selected.length||all.some(e=>!unique.has(e.id))||m.edges.some(e=>e.sourceFaceCount!==e.regionFaceCount||e.locked!==all.includes(e))||m.vertices.some(v=>v.locked!==allowed.has(v.id)))fail("Contorno protegido o parcial")}
   const selectedKeys=new Set(selected.map(e=>key(...e.vertices as [string,string]))),out=new Map<string,string>(),incoming=new Set<string>();
   for(const f of m.faces)for(let i=0;i<f.vertices.length;i++){const a=f.vertices[i],b=f.vertices[(i+1)%f.vertices.length];if(selectedKeys.has(key(a,b))){if(out.has(b)||incoming.has(a))fail("Contorno ramificado");out.set(b,a);incoming.add(a)}}
   if(out.size!==selected.length)fail("Contorno inválido");const first=[...out.keys()].sort()[0],loop:string[]=[];let v=first;while(!loop.includes(v)){loop.push(v);v=out.get(v)??fail("Contorno incompleto")}if(v!==first||loop.length!==selected.length)fail("Seleccioná un único ciclo");
   polygon(loop,vm);m.faces.push({id:next("f"),vertices:loop,materialIndex:0});
  }else fail("Operación no disponible");
  rebuild();
 }
 if(m.vertices.length>4000||m.edges.length>4000||m.faces.length>4000||m.next>10000000)fail("Límite de geometría");
 const vertices=new Set(m.vertices.map(v=>v.id)),edges=new Set(m.edges.map(e=>key(...e.vertices as [string,string]))),faces=new Set<string>();
 if(vertices.size!==m.vertices.length||edges.size!==m.edges.length||m.vertices.some(v=>!bounded(v.xyz))||m.edges.some(e=>e.vertices[0]===e.vertices[1]||e.vertices.some(v=>!vertices.has(v))||e.sourceFaceCount<e.regionFaceCount||e.regionFaceCount>2))fail("Conectividad inválida o no manifold");
 for(const f of m.faces){const k=f.vertices.slice().sort().join("|");if(faces.has(k)||new Set(f.vertices).size!==f.vertices.length||f.vertices.some(v=>!vertices.has(v))||faceKeys(f).some(k=>!edges.has(k)))fail("Cara duplicada o conectividad inválida");faces.add(k)}
 return m;
}
export function startLocalMesh(mesh:Pick<LocalMesh,"vertices"|"edges"|"faces">):LocalMesh {
 const ids=[...mesh.vertices,...mesh.edges,...mesh.faces].map(v=>Number(v.id.split(":")[1]));
 const next=Math.max(0,...ids)+1;if(!Number.isSafeInteger(next)||next>10000000)throw Error("Identificadores fuera de límite");
 return JSON.parse(JSON.stringify({vertices:mesh.vertices,edges:mesh.edges,faces:mesh.faces,next}));
}
export const LOCAL_MESH_SCRIPT=localMeshStep.toString()+"\n"+startLocalMesh.toString()+"\n";
