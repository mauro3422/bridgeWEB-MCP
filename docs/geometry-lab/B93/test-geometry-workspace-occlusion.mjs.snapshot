import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.argv[2]||"dist"),fixture=process.argv[3];if(!fixture)throw Error("Provide CubeGrid.json");
const {WORKSPACE_DEPTH_SCRIPT}=await import(pathToFileURL(path.join(dist,"geometry-lab/viewer-depth.js")).href);
const base=JSON.parse(fs.readFileSync(fixture,"utf8")),vertices=base.vertices,cv={width:256,height:192};
const c=vm.createContext({base,vertices,cv,scale:55,hits:[],showFaces:true,showEdges:true,document:{createElement(){return {width:0,height:0,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){}}}}}},ctx:{drawImage(){},save(){},beginPath(){},rect(){},clip(){},restore(){}}});
vm.runInContext(WORKSPACE_DEPTH_SCRIPT,c);
const map=new Map(vertices.map((v,i)=>[v.id,i]));
let vertexTests=0,edgeTests=0,vertexFalsePositive=0,vertexFalseNegative=0,edgeFalsePositive=0,edgeFalseNegative=0,frames=0,timings=[],examples=[];
function rotate(p,yaw,pitch){const a=p[0]*Math.cos(yaw)+p[1]*Math.sin(yaw),b=-p[0]*Math.sin(yaw)+p[1]*Math.cos(yaw);return [a,b*Math.cos(pitch)-p[2]*Math.sin(pitch),b*Math.sin(pitch)+p[2]*Math.cos(pitch)]}
function rayBox(x,z,yaw,pitch){const cs=Math.cos(yaw),sn=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),o=[x*cs-z*sp*sn,x*sn+z*sp*cs,z*cp],d=[-sn*cp,cs*cp,-sp];let near=-Infinity,far=Infinity;for(let i=0;i<3;i++){if(Math.abs(d[i])<1e-12){if(Math.abs(o[i])>1+1e-6)return null;continue}const a=(-1-o[i])/d[i],b=(1-o[i])/d[i];near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b))}return near<=far+1e-6?near:null}
for(const scale of [25,55])for(const pd of [-89.5,-89,-75,-60,-45,-30,-15,-1,0,1,15,30,45,60,75,89,89.5])for(let yd=0;yd<360;yd+=15){
 const yaw=yd*Math.PI/180,pitch=pd*Math.PI/180,r=vertices.map(v=>rotate(v.xyz,yaw,pitch));c.scale=scale;c.r=r;c.map=map;c.hits=r.map(p=>[cv.width/2+p[0]*scale,cv.height/2-p[2]*scale,p[1]]);
 const start=performance.now();vm.runInContext("rasterSolid(r,map,new Set())",c);const visible=vm.runInContext("visiblePoint",c);
 function check(p,kind){const z=rayBox((p[0]-cv.width/2)/scale,(cv.height/2-p[1])/scale,yaw,pitch);assert.notEqual(z,null,"fixture point on cube");const expected=p[2]<=z+1e-6,actual=visible(p);if(kind==="vertex"){vertexTests++;if(actual&&!expected)vertexFalsePositive++;if(!actual&&expected)vertexFalseNegative++}else{edgeTests++;if(actual&&!expected)edgeFalsePositive++;if(!actual&&expected)edgeFalseNegative++}if(actual!==expected&&examples.length<8)examples.push({kind,scale,yd,pd,p,z,actual,expected})}
 for(const p of c.hits)check(p,"vertex");for(const e of base.edges){const a=c.hits[map.get(e.vertices[0])],b=c.hits[map.get(e.vertices[1])],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2));for(let i=0;i<=n;i++)check(a.map((x,j)=>x+(b[j]-x)*i/n),"edge")}
 timings.push(performance.now()-start);frames++;
}
const result={frames,vertexTests,edgeTests,vertexFalsePositive,vertexFalseNegative,edgeFalsePositive,edgeFalseNegative,examples,p95AuditMs:timings.sort((a,b)=>a-b)[Math.floor(timings.length*.95)]};
console.log(JSON.stringify(result));assert.equal(vertexFalsePositive+vertexFalseNegative+edgeFalsePositive+edgeFalseNegative,0,"continuous depth must agree with ray-box");
assert.equal(vm.runInContext("xray=true;hits.every(visiblePoint)",c),true);assert.equal(vm.runInContext("xray=false;showFaces=false;hits.every(visiblePoint)",c),true);
// Two disjoint depth layers: a visible rear point next to a foreground silhouette.
const v2=[{id:"v:0",xyz:[0,0,0]},{id:"v:1",xyz:[1,0,0]},{id:"v:2",xyz:[1,1,0]},{id:"v:3",xyz:[0,1,0]},{id:"v:4",xyz:[0,0,1]},{id:"v:5",xyz:[1,0,1]},{id:"v:6",xyz:[1,1,1]},{id:"v:7",xyz:[0,1,1]}];
const q2=[{id:"f:0",vertices:["v:0","v:1","v:2","v:3"]},{id:"f:1",vertices:["v:4","v:5","v:6","v:7"]}];
const vctx=vm.createContext({base:{faces:q2},vertices:v2,cv:{width:32,height:32},scale:10,hits:[[10,10,0],[20,10,0],[20,20,0],[10,20,0],[5,5,1],[9,5,1],[9,15,1],[5,15,1]],showFaces:true,showEdges:true,document:c.document,ctx:c.ctx});
vm.runInContext(WORKSPACE_DEPTH_SCRIPT,vctx);
vm.runInContext("rasterSolid(vertices.map(v=>v.xyz),new Map(vertices.map((v,i)=>[v.id,i])),new Set())",vctx);
assert.equal(vm.runInContext("visiblePoint([9,15,1])",vctx),true);assert.equal(vm.runInContext("visiblePoint([11,15,1])",vctx),false);
assert.equal(vm.runInContext("markerPixelVisible(11,15,[9,15,1],'v:6')",vctx),false);
assert.equal(vm.runInContext("markerPixelVisible(8,14,[9,15,1],'v:6')",vctx),true);
assert.equal(vm.runInContext("markerPixelVisible(11,15,[10,15,1],'v:0')",vctx),true);
assert.equal(vm.runInContext("clipDepthMarker([9,15,1],4,'v:6')",vctx),true);
assert.equal(vm.runInContext("frontFace({x:11,y:15})",vctx),"f:0");
assert.equal(vm.runInContext("xray=true;clipDepthMarker([9,15,1],4,'v:6')",vctx),false);
console.log(JSON.stringify({overlap:true,markerClip:true,incidentFacesPreserved:true,frontPick:true,xrayBypass:true}));
