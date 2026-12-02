import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.argv[2]),base=JSON.parse(fs.readFileSync(process.argv[3],"utf8")),vertices=base.vertices;
const {WORKSPACE_HTML}=await import(pathToFileURL(path.join(dist,"geometry-lab/viewer.js")).href);
const {WORKSPACE_DEPTH_SCRIPT}=await import(pathToFileURL(path.join(dist,"geometry-lab/viewer-depth.js")).href);
const code=WORKSPACE_HTML.match(/<script>([\s\S]*)<\/script>/)[1];new vm.Script(code);
const funcs=["rotate","projectRotated","axisScreen","axisMouseAmount"].map(name=>{const i=code.indexOf("function "+name+"(");assert.ok(i>=0);const j=code.indexOf("\n",i);return code.slice(i,j)}).join("\n");
const cv={width:192,height:192},doc={createElement(){return {width:0,height:0,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){}}}}}},ctx={drawImage(){}};
const c=vm.createContext({base,vertices,cv,scale:48,cameraDistance:6,perspective:true,center:[0,0,0],yaw:0,pitch:0,hits:[],legacyLighting:false,showFaces:true,showEdges:true,document:doc,ctx});
vm.runInContext(funcs+"\n"+WORKSPACE_DEPTH_SCRIPT,c);
const rot=vm.runInContext("rotate",c),proj=vm.runInContext("projectRotated",c),vis=vm.runInContext("visiblePoint",c),map=new Map(vertices.map((v,i)=>[v.id,i]));
const inverse=(q,y,p)=>[q[0]*Math.cos(y)-(q[1]*Math.cos(p)+q[2]*Math.sin(p))*Math.sin(y),q[0]*Math.sin(y)+(q[1]*Math.cos(p)+q[2]*Math.sin(p))*Math.cos(y),-q[1]*Math.sin(p)+q[2]*Math.cos(p)];
function rayBox(x,y){const D=c.cameraDistance,o=inverse([0,-D,0],c.yaw,c.pitch),d=inverse([(x-cv.width/2)/(D*c.scale),1,(cv.height/2-y)/(D*c.scale)],c.yaw,c.pitch);let lo=0,hi=Infinity;for(let i=0;i<3;i++){if(Math.abs(d[i])<1e-12){if(Math.abs(o[i])>1+1e-7)return null;continue}const a=(-1-o[i])/d[i],b=(1-o[i])/d[i];lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b))}return lo<=hi+1e-7?-D/lo:null}
let frames=0,points=0,edges=0,pixels=0,errors=0,pixelErrors=0,examples=[];
for(const D of [3.5,6])for(const p of [-85,-45,-15,0,15,45,85])for(let y=0;y<360;y+=30){c.cameraDistance=D;c.yaw=y*Math.PI/180;c.pitch=p*Math.PI/180;c.r=vertices.map(v=>rot(v.xyz));c.hits=c.r.map(proj);c.map=map;vm.runInContext("rasterSolid(r,map,new Set())",c);const buf=vm.runInContext("depthBuffer",c);
const test=(q,kind)=>{if(q[0]<0||q[0]>=cv.width||q[1]<0||q[1]>=cv.height)return;const z=rayBox(q[0],q[1]);if(z===null)return;const expected=q[2]<=z+1e-7,actual=vis(q);if(kind==="v")points++;else edges++;if(actual!==expected){errors++;if(examples.length<5)examples.push({D,p,y,q,z,actual,expected})}};
for(const q of c.hits)test(q,"v");for(const e of base.edges){const a=c.hits[map.get(e.vertices[0])],b=c.hits[map.get(e.vertices[1])];for(let t of [.1,.3,.5,.7,.9])test(a.map((x,j)=>x+(b[j]-x)*t),"e")}
for(let iy=0;iy<cv.height;iy+=3)for(let ix=0;ix<cv.width;ix+=3){const z=rayBox(ix+.5,iy+.5),v=buf[iy*cv.width+ix];pixels++;if(z===null?Number.isFinite(v):!Number.isFinite(v)||Math.abs(v-z)>1e-6)pixelErrors++}
frames++}
console.log(JSON.stringify({frames,points,edges,pixels,errors,pixelErrors,examples}));assert.equal(errors+pixelErrors,0);
c.cameraDistance=6;c.yaw=-.72;c.pitch=.56;c.r=vertices.map(v=>rot(v.xyz));c.hits=c.r.map(proj);const shades=vm.runInContext("base.faces.map(f=>({n:faceNormal(f.vertices.map(id=>map.get(id)),vertices.map(v=>v.xyz)),green:faceColor(f.vertices.map(id=>map.get(id)),r,false)[1]}))",c);const top=shades.filter(x=>x.n[2]>.99).map(x=>x.green),bottom=shades.filter(x=>x.n[2]<-.99).map(x=>x.green);assert.ok(top.length&&bottom.length);assert.ok(Math.min(...top)-Math.max(...bottom)>60);
const axis=vm.runInContext("axisMouseAmount",c);const pivot=[.25,.4,-.2];for(let i=0;i<3;i++){const a=proj(rot(pivot)),b=proj(rot(pivot.map((x,j)=>x+(i===j?.35:0))));assert.ok(Math.abs(axis(pivot,i,b[0]-a[0],b[1]-a[1])-.35)<1e-8)}
console.log(JSON.stringify({signedLighting:true,topGreen:top[0],bottomGreen:bottom[0],axisPerspective:true}));
