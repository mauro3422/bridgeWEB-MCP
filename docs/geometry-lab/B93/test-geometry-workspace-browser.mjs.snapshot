import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {pathToFileURL} from "node:url";
const dist=path.resolve(process.argv[2]),fixture=path.resolve(process.argv[3]);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"workspace-browser-"));
process.env.BRIDGE_MCP_METRICS_DIR=path.join(temp,"data");
const {workspaceImport,workspaceOpen,workspaceDraft}=await import(pathToFileURL(path.join(dist,"geometry-lab/workspace.js")).href);
const {WORKSPACE_HTML}=await import(pathToFileURL(path.join(dist,"geometry-lab/viewer.js")).href);
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const original=await fs.readFile(fixture);
const a=await workspaceImport({snapshotPath:fixture,expectedSha256:hash(original)});
const base=await workspaceOpen({snapshotId:a.snapshotId});
const hostHtml='<!doctype html><html><body style="margin:0"><iframe id="app" style="width:720px;height:750px;border:0" src="/view"></iframe><script>window.events=[];window.block=false;window.addEventListener("message",async e=>{const a=document.getElementById("app");if(e.source!==a.contentWindow||e.data?.jsonrpc!=="2.0")return;const q=e.data;events.push(q);const send=x=>a.contentWindow.postMessage(x,"*");if(q.method==="ui/initialize")send({jsonrpc:"2.0",id:q.id,result:{protocolVersion:"2026-01-26",hostCapabilities:{},hostInfo:{name:"fixture",version:"1"},hostContext:{displayMode:"inline",availableDisplayModes:["inline","fullscreen"],containerDimensions:{height:750}}}});else if(q.method==="ui/notifications/initialized")send({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:{structuredContent:'+JSON.stringify(base)+'}});else if(q.method==="tools/call"){const r=window.block?{executed:false,status:"mssr-lifecycle-preflight-required"}:await(await fetch("/draft",{method:"POST",body:JSON.stringify(q.params.arguments)})).json();send({jsonrpc:"2.0",id:q.id,result:{structuredContent:r}})}else if(q.method==="ui/request-display-mode")send({jsonrpc:"2.0",id:q.id,result:{mode:q.params.mode}});else if(q.method==="ui/message")send({jsonrpc:"2.0",id:q.id,result:{}})});</script></body></html>';
const srv=createServer(async(req,res)=>{try{if(req.url==="/draft"){let b="";for await(const c of req){b+=c;if(b.length>100000)throw Error("budget")}res.setHeader("Content-Type","application/json");res.end(JSON.stringify(await workspaceDraft(JSON.parse(b))))}else{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url==="/view"?WORKSPACE_HTML:hostHtml)}}catch(e){res.end(JSON.stringify({error:e.message}))}});
let browser,ws;
const sleep=n=>new Promise(r=>setTimeout(r,n));
try{
 await new Promise(r=>srv.listen(0,"127.0.0.1",r));const url="http://127.0.0.1:"+srv.address().port;
 browser=spawn("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",["--headless=new","--disable-gpu","--no-first-run","--remote-debugging-port=0","--user-data-dir="+path.join(temp,"edge"),"--window-size=950,900",url],{stdio:"ignore",windowsHide:true});
 let port;for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(temp,"edge/DevToolsActivePort"),"utf8")).split(/\r?\n/)[0]);if(port)break}catch{}await sleep(150)}
 assert.ok(port);const page=(await(await fetch("http://127.0.0.1:"+port+"/json/list")).json()).find(p=>p.type==="page"&&p.url.startsWith(url));assert.ok(page);
 ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener("open",r,{once:true});ws.addEventListener("error",j,{once:true})});
 let seq=0;const pending=new Map();ws.addEventListener("message",e=>{const m=JSON.parse(e.data);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const ev=async expression=>{const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
 const wait=async expression=>{for(let i=0;i<100;i++){if(await ev(expression))return;await sleep(100)}throw Error("Timed out "+expression)};
 const doc='document.getElementById("app").contentDocument';
 await wait('document.getElementById("app")?.contentDocument?.getElementById("counts")?.textContent.includes("'+base.vertices.length+' vértices")');
 if(process.env.BRIDGE_TEST_WORKSPACE_DEPTH==="1"){
  const inner=code=>ev(doc+'.defaultView.eval('+JSON.stringify(code)+')');
  const state=()=>inner('JSON.stringify({visible:hits.filter(visiblePoint).length,total:hits.length,colors:[...new Set(base.faces.map((f,i)=>faceBuffer.includes(i)?faceColor(f.vertices.map(id=>vertices.findIndex(v=>v.id===id)),vertices.map(v=>rotate(v.xyz)),false).join(","):null).filter(Boolean))],covered:faceBuffer.filter(i=>i>=0).length})').then(JSON.parse);
  if(process.env.BRIDGE_TEST_WORKSPACE_PERSPECTIVE==="1"){
    assert.equal(await inner("perspective"),true);const before=await inner("JSON.stringify(hits)");
    await ev(doc+'.getElementById("projection").click()');assert.equal(await inner("perspective"),false);assert.notEqual(await inner("JSON.stringify(hits)"),before);
    await ev(doc+'.getElementById("workspace").focus()');await call("Input.dispatchKeyEvent",{type:"keyDown",key:"5",code:"Numpad5",windowsVirtualKeyCode:101});await call("Input.dispatchKeyEvent",{type:"keyUp",key:"5",code:"Numpad5",windowsVirtualKeyCode:101});assert.equal(await inner("perspective"),true);
    const evidence=process.env.BRIDGE_TEST_EVIDENCE_DIR;if(evidence){await fs.mkdir(evidence,{recursive:true});for(const [name,p,l] of [["ortho-legacy",false,true],["ortho-studio",false,false],["perspective-legacy",true,true],["perspective-studio",true,false]]){await inner("yaw=-.82;pitch=-.56;perspective="+p+";legacyLighting="+l+";draw()");const png=await inner('cv.toDataURL("image/png").split(",")[1]');await fs.writeFile(path.join(evidence,name+".png"),Buffer.from(png,"base64"))}}
    await inner("legacyLighting=false;setView('3D')");assert.equal(await inner("JSON.stringify(hits)"),before);console.log(JSON.stringify({perspectiveToggle:true,numpad5:true,abVariants:!!evidence}));
  }
  const start=await state();assert.ok(start.visible>0&&start.visible<start.total,JSON.stringify(start));assert.ok(start.colors.length>=3,JSON.stringify(start));assert.ok(start.covered>1000);
  await inner('setView("Z")');const top=await state();assert.ok(top.visible<top.total);
  const pick=await inner('(()=>{edit=true;selectMode="vertex";const i=hits.findIndex((p,i)=>visiblePoint(p)&&hits.some((q,j)=>i!==j&&Math.hypot(p[0]-q[0],p[1]-q[1])<.1&&q[2]>p[2]+.1));const p=hits[i];return JSON.stringify({expected:vertices[i].id,actual:pick({x:p[0],y:p[1]}),hidden:hits.some((q,j)=>i!==j&&Math.hypot(p[0]-q[0],p[1]-q[1])<.1&&!visiblePoint(q))})})()').then(JSON.parse);
  assert.equal(pick.actual,pick.expected);assert.ok(pick.hidden);
  await inner('selectMode="face"');const front=await inner('(()=>{const i=faceBuffer.findIndex(v=>v>=0);const p={x:i%cv.width+.5,y:Math.floor(i/cv.width)+.5};return JSON.stringify({expected:base.faces[faceBuffer[i]].id,actual:pick(p)})})()').then(JSON.parse);assert.equal(front.actual,front.expected);
  await inner('selectMode="vertex"');const solidBox=await inner('pickBox({x:0,y:0},{x:cv.width,y:cv.height}).length');assert.equal(solidBox,top.visible);
  await ev(doc+'.getElementById("xray").click()');assert.equal(await inner('hits.filter(visiblePoint).length'),base.vertices.length);assert.equal(await inner('pickBox({x:0,y:0},{x:cv.width,y:cv.height}).length'),base.vertices.length);await ev(doc+'.getElementById("xray").click()');
  await inner('setView("3D")');const back=await state();assert.deepEqual(back,start);assert.equal(await inner('changed().length'),0);
  if(process.env.BRIDGE_TEST_WORKSPACE_ORBIT==="1"){
   const sweep=await inner('(()=>{const result=[];for(const p of [-75,-45,-15,15,45,75])for(let y=0;y<360;y+=15){pitch=p*Math.PI/180;yaw=y*Math.PI/180;const start=performance.now();draw();const ms=performance.now()-start,bySide=new Map(),colors=depthImage.data,index=new Map(vertices.map(v=>[v.id,v.xyz]));const keys=base.faces.map(f=>{const ps=f.vertices.map(id=>index.get(id));const a=[0,1,2].find(i=>ps.every(v=>v[i]===ps[0][i]));return a+":"+ps[0][a]});for(let i=0;i<faceBuffer.length;i+=4){const fi=faceBuffer[i];if(fi<0)continue;const k=keys[fi],s=bySide.get(k)||{count:0,shade:colors[i*4+1]};s.count++;bySide.set(k,s)}const sides=[...bySide.values()].filter(s=>s.count>200);let min=255;for(let i=0;i<sides.length;i++)for(let j=i+1;j<sides.length;j++)min=Math.min(min,Math.abs(sides[i].shade-sides[j].shade));result.push({p,y,ms,min,covered:faceBuffer.filter(i=>i>=0).length})}setView("3D");return JSON.stringify(result)})()').then(JSON.parse);
   assert.equal(sweep.length,144);assert.ok(sweep.every(f=>f.covered>1000&&f.min>=8),JSON.stringify(sweep.filter(f=>f.covered<=1000||f.min<8).slice(0,5)));
   const timings=sweep.map(f=>f.ms).sort((a,b)=>a-b);console.log(JSON.stringify({orbitBrowser:true,frames:sweep.length,minContrast:Math.min(...sweep.map(f=>f.min)),p95Ms:timings[Math.floor(timings.length*.95)]}));
  }
  assert.equal(hash(await fs.readFile(fixture)),hash(original));console.log(JSON.stringify({ok:true,solidDepth:true,shadingColors:start.colors,visible:start.visible,total:start.total,topVisible:top.visible,frontVertexPick:true,frontFacePick:true,xray:true,box:true,sourceUnchanged:true}));
 }else{
 const b8=process.env.BRIDGE_TEST_WORKSPACE_B8==="1",b7=b8||process.env.BRIDGE_TEST_WORKSPACE_B7==="1",b6=b7||process.env.BRIDGE_TEST_WORKSPACE_B6==="1",b5=b6||process.env.BRIDGE_TEST_WORKSPACE_B5==="1";
 const click=id=>ev(doc+'.getElementById('+JSON.stringify(b5&&id==="top"?"axisZ":b5&&id==="iso"?"axisCenter":id)+').dispatchEvent(new MouseEvent("click",{bubbles:true}))');
 const b4=process.env.BRIDGE_TEST_WORKSPACE_B4==="1";
 const overlayState=()=>ev('(()=>{const d='+doc+',w=d.defaultView,c=d.getElementById("canvas").getBoundingClientRect(),ids=["identity","layers","orientation","'+(b5?"toolbar":"viewbar")+'"];return {canvas:[c.width,c.height],workspace:d.getElementById("workspace").offsetHeight,inspector:d.getElementById("inspector").hidden,controls:ids.map(id=>{const e=d.getElementById(id),r=e.getBoundingClientRect(),s=w.getComputedStyle(e);return {id,opacity:Number(s.opacity),pointer:s.pointerEvents,contained:r.left>=c.left-1&&r.right<=c.right+1&&r.top>=c.top-1&&r.bottom<=c.bottom+1}})}})()');
 if(b4){
 await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:900,y:800});await sleep(300);
 const rest=await overlayState();assert.ok(rest.inspector);assert.ok(rest.controls.every(x=>x.opacity===0&&x.pointer==="none"&&x.contained),JSON.stringify(rest));assert.ok(Math.abs(rest.workspace-rest.canvas[1])<=1);
 await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:360,y:210});await sleep(300);
 const hover=await overlayState();assert.deepEqual(hover.canvas,rest.canvas);assert.ok(hover.controls.every(x=>x.opacity===1&&x.contained),JSON.stringify(hover));
 assert.equal(await ev(doc+'.defaultView.getComputedStyle('+doc+'.getElementById("faces")).pointerEvents'),"auto");
 await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:900,y:800});await sleep(300);
 assert.ok((await overlayState()).controls.every(x=>x.opacity===0));
 await ev('document.getElementById("app").style.width="375px"');await sleep(200);
 const narrow=await overlayState();assert.ok(narrow.controls.every(x=>x.contained&&x.opacity===0),JSON.stringify(narrow));assert.ok(Math.abs(narrow.workspace-narrow.canvas[1])<=1);
 await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:180,y:200});await sleep(300);
 assert.ok((await overlayState()).controls.every(x=>x.contained&&x.opacity===1));
 await ev('document.getElementById("app").style.width="720px"');await sleep(200);
 console.log(JSON.stringify({B4:true,hiddenAtRest:true,hoverReveal:true,hiddenPointerEvents:true,overlayContainment:true,noLayoutShift:true,narrowOverlay:true}));
 }

 if(process.env.BRIDGE_TEST_WORKSPACE_B3==="1"){
 const pressed=id=>ev(doc+'.getElementById('+JSON.stringify(id)+').getAttribute("aria-pressed")');
 const state=()=>ev(doc+'.defaultView.eval("JSON.stringify({yaw,pitch,viewName,showFaces,showEdges,showVertices,hits})")').then(JSON.parse);
 const initial=await state();assert.equal(initial.viewName,"3D");assert.notEqual(initial.yaw,0);assert.notEqual(initial.pitch,0);assert.equal(await pressed(b5?"axisCenter":"iso"),"true");assert.equal(initial.hits.length,9);
 for(const key of ["faces","edges","vertices"]){await click(key);assert.equal(await pressed(key),"false");for(const other of ["faces","edges","vertices"].filter(k=>k!==key))assert.equal(await pressed(other),"true");await click(key);assert.equal(await pressed(key),"true")}
 const axes=()=>ev(doc+'.getElementById("orientation").innerHTML');
 const old=await axes();await ev(doc+'.getElementById("axisX").dispatchEvent(new MouseEvent("click",{bubbles:true}))');assert.equal(await pressed("axisX"),"true");assert.notEqual(await axes(),old);assert.ok(Math.abs((await state()).yaw-Math.PI/2)<1e-12);
 await ev(doc+'.getElementById("axisY").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))');assert.equal(await pressed("axisY"),"true");
 await ev(doc+'.getElementById("axisZ").dispatchEvent(new MouseEvent("click",{bubbles:true}))');assert.equal(await pressed("axisZ"),"true");assert.ok(Math.abs((await state()).pitch-(process.env.BRIDGE_TEST_WORKSPACE_PERSPECTIVE==="1"?Math.PI/2:-Math.PI/2))<1e-12);
 await click("iso");assert.equal((await state()).viewName,"3D");
 console.log(JSON.stringify({B3:true,default3D:true,independentLayers:true,axisViews:true,keyboardAxis:true}));
 }
 await click("top");await click("orbit");
 const pos=async(x,y)=>ev('(()=>{const a=document.getElementById("app"),r=a.contentDocument.getElementById("canvas").getBoundingClientRect(),f=a.getBoundingClientRect();return {x:f.left+r.left+r.width*'+x+',y:f.top+r.top+r.height*'+y+'}})()');
 const drag=async(p,dx,dy)=>{await call("Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"left",buttons:1,clickCount:1});await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:p.x+dx,y:p.y+dy,button:"left",buttons:1});await call("Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x+dx,y:p.y+dy,button:"left",buttons:0,clickCount:1})};
 const key=async(k,modifiers=0)=>{await call("Input.dispatchKeyEvent",{type:"keyDown",key:k,modifiers,text:!modifiers&&k.length===1?k:undefined});await call("Input.dispatchKeyEvent",{type:"keyUp",key:k,modifiers})};
 const tapPoint=async p=>{for(const [type,buttons] of [["mousePressed",1],["mouseReleased",0]])await call("Input.dispatchMouseEvent",{type,x:p.x,y:p.y,button:"left",buttons,clickCount:1})};
 const gMove=async(dx,dy)=>{const p=await pos(.5,.5);await tapPoint(p);await key("g");await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:p.x+dx,y:p.y+dy});await key("Enter")};
 if(b7){await tapPoint(await pos(.5-.73*480/2/720,.5+.73/2));await key("g");assert.equal(await ev(doc+'.defaultView.eval("modal===null")'),true);await drag(await pos(.5,.5),20,12);assert.ok(await ev(doc+'.getElementById("save").disabled'),"Drag must not edit without G");await click("top");await gMove(20,12)}else{await drag(await pos(.5-.73*480/2/720,.5+.73/2),12,10);assert.ok(await ev(doc+'.getElementById("save").disabled'),"Locked boundary must not move");await drag(await pos(.5,.5),20,12)}
 await wait(doc+'.getElementById("save").disabled===false');
 if(b4&&!b6){const panel=await overlayState();assert.equal(panel.inspector,false);assert.ok(Math.abs(panel.workspace-panel.canvas[1])<=1);assert.ok(await ev('(()=>{const d='+doc+',p=d.getElementById("inspector").getBoundingClientRect(),c=d.getElementById("canvas").getBoundingClientRect();return p.left>=c.left&&p.right<=c.right&&p.top>=c.top&&p.bottom<=c.bottom})()'))}
 await click("save");await wait(doc+'.getElementById("status").textContent.includes("Borrador guardado")');
 const first=await ev('window.events.find(e=>e.method==="tools/call").params.arguments');
 assert.equal(first.moves.length,1);assert.equal(first.moves[0].id,"v:5");if(process.env.BRIDGE_TEST_WORKSPACE_B3==="1")assert.equal(first.moves[0].xyz[2],base.vertices.find(v=>v.id==="v:5").xyz[2],"Top-plane drag must preserve depth exactly");
 const d=await workspaceDraft(first);
 assert.equal(d.state,"DRAFT");assert.ok(d.moves[0].before.some((n,i)=>n!==d.moves[0].after[i]));
 if(process.env.BRIDGE_TEST_WORKSPACE_B2==="1"){await ev(doc+'.getElementById("comment").value="Comentario de prueba B2"');const shot=await call("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await fs.writeFile(path.join(path.dirname(fixture),"workspace-b2-interface-"+(process.env.BRIDGE_TEST_EVIDENCE_TAG||crypto.randomUUID())+".png"),Buffer.from(shot.data,"base64"),{flag:"wx"});}
 if(b5){assert.ok(await ev(doc+'.getElementById("'+(b6?"inspector":"comment")+'").hidden'));await click("message");assert.ok(await ev('!'+doc+'.getElementById("'+(b6?"inspector":"comment")+'").hidden'))}
 await click("send");await wait('window.events.some(e=>e.method==="ui/message")');
 const message=await ev('window.events.find(e=>e.method==="ui/message").params.content');
 assert.ok(message[0].text.includes(d.draftId));if(process.env.BRIDGE_TEST_WORKSPACE_B2==="1")assert.ok(message[0].text.includes("Comentario de prueba B2"));const png=Buffer.from(message[1].data,"base64");assert.ok(png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
 if(process.env.BRIDGE_TEST_WORKSPACE_B3!=="1")await fs.writeFile(path.join(path.dirname(fixture),process.env.BRIDGE_TEST_WORKSPACE_B2==="1"?"workspace-b2-mesh-"+(process.env.BRIDGE_TEST_EVIDENCE_TAG||crypto.randomUUID())+".png":"workspace-browser-preview-"+crypto.randomUUID()+".png"),png,{flag:"wx"});
 await wait(doc+'.getElementById("status").textContent.includes("enviada")');
 await click("undo");assert.ok(await ev(doc+'.getElementById("save").disabled'));
 await ev("window.block=true");
 if(b7)await gMove(-17,-9);else await drag(await pos(.5,.5),-17,-9);await click("save");
 await wait(doc+'.getElementById("status").textContent.includes("MSSR")');
 if(b5)await click("message");
 await click("send");await wait('window.events.filter(e=>e.method==="ui/message").length===2');
 const fallback=await ev('window.events.filter(e=>e.method==="ui/message")[1].params.content[0].text');
 assert.ok(fallback.includes("LOCAL_DRAFT"));assert.equal(hash(await fs.readFile(fixture)),hash(original));
 if(b5){
  assert.ok(await ev('(()=>{const d='+doc+';return ["viewbar","wire","front","top","iso"].every(id=>!d.getElementById(id))&&!!d.getElementById("axisCenter")})()'));
  await click("undo");await ev("window.block=false");await click("top");
  const meshState=()=>ev(doc+'.defaultView.eval("JSON.stringify({hits,ids:vertices.map(v=>v.id),selected:selectedIds(),faces:selectedFaces(),moves:changed()})")').then(JSON.parse);
  const tap=async(id,shift=false)=>{const m=await meshState(),q=m.hits[m.ids.indexOf(id)],dims=await ev('(()=>{const c='+doc+'.getElementById("canvas");return [c.width,c.height]})()'),p=await pos(q[0]/dims[0],q[1]/dims[1]);for(const [type,buttons] of [["mousePressed",1],["mouseReleased",0]])await call("Input.dispatchMouseEvent",{type,x:p.x,y:p.y,button:"left",buttons,clickCount:1,modifiers:shift?8:0})};
  const firstFace=base.faces[0],first=firstFace.vertices;assert.equal(first.length,4);
  const sample=async()=>{const m=await meshState(),points=first.map(id=>m.hits[m.ids.indexOf(id)]),x=Math.round(points.reduce((a,p)=>a+p[0],0)/4),y=Math.round(points.reduce((a,p)=>a+p[1],0)/4);return ev('Array.from('+doc+'.getElementById("canvas").getContext("2d").getImageData('+x+','+y+',1,1).data)')};
  await tap(first[0]);const unselectedPixel=await sample();
  for(const id of first.slice(1))await tap(id,true);
  const m=await meshState();assert.deepEqual(new Set(m.selected),new Set(first));assert.deepEqual(m.faces,[firstFace.id]);assert.equal(m.moves.length,0);assert.notDeepEqual(await sample(),unselectedPixel);
  await tap(first[0],true);assert.equal((await meshState()).faces.length,0);await tap(first[0],true);assert.deepEqual((await meshState()).faces,[firstFace.id]);
  assert.ok(await ev(doc+'.getElementById("'+(b6?"inspector":"comment")+'").hidden'));assert.ok(await ev(doc+'.getElementById("'+(b6?"inspector":"send")+'").hidden'));assert.ok(await ev(doc+'.getElementById("save").disabled'));
  const calls=await ev('window.events.filter(e=>e.method==="tools/call").length');await click("message");assert.ok(await ev('!'+doc+'.getElementById("'+(b6?"inspector":"comment")+'").hidden'));
  await ev(doc+'.getElementById("comment").value="Revisar esta cara"');await click("send");await wait('window.events.filter(e=>e.method==="ui/message").length===3');
  const msg=await ev('window.events.filter(e=>e.method==="ui/message")[2].params.content[0].text');const payload=JSON.parse(msg.slice(msg.indexOf("{")));assert.equal(payload.state,"SELECTION_ONLY");assert.deepEqual(new Set(payload.selection.vertexIds),new Set(first));assert.deepEqual(payload.selection.faceIds,[firstFace.id]);assert.equal(payload.comment,"Revisar esta cara");assert.equal(payload.moves,undefined);assert.equal(await ev('window.events.filter(e=>e.method==="tools/call").length'),calls);
  await wait(doc+'.getElementById("'+(b6?"inspector":"comment")+'").hidden');await click("vertices");assert.equal((await meshState()).selected.length,0);await click("vertices");
  console.log(JSON.stringify({B5:true,duplicateControlsRemoved:true,shiftSelection:true,selectedFace:firstFace.id,facePixelHighlight:true,toggleOff:true,selectionOnlyMessage:true,noDraftCall:true,composerHidden:true,protectedUnchanged:true}));
  if(b6){
   const evalState=()=>ev(doc+'.defaultView.eval("JSON.stringify({modal,xyz:vertices.find(v=>v.id===\\\"v:5\\\").xyz,history:history.length,selection:selectedIds(),origin:project([0,0,0]),unitX:project([1,0,0]),unitY:project([0,1,0])})")').then(JSON.parse);
   await tap("v:5");const before=await evalState();
   assert.ok(await ev(doc+'.getElementById("inspector").hidden'));
   assert.ok(await ev(doc+'.getElementById("transformHud").hidden'));
   assert.ok(await ev('!'+doc+'.getElementById("xyz")'));
   await key("g");await key("x");await key("-");await key("0");await key(".");await key("2");await key("5");
   const preview=await evalState();assert.ok(preview.modal);assert.equal(preview.xyz[0],before.xyz[0]-.25);assert.equal(preview.xyz[1],before.xyz[1]);assert.equal(preview.xyz[2],before.xyz[2]);assert.equal(preview.history,before.history);
   assert.ok(await ev('!'+doc+'.getElementById("transformHud").hidden'));assert.ok(await ev(doc+'.getElementById("transformHud").textContent.includes("G X")'));
   await key("Escape");assert.deepEqual((await evalState()).xyz,before.xyz);assert.equal((await evalState()).history,before.history);
   await key("g");await key("z");await key("0");await key(".");await key("2");await key("Enter");const committed=await evalState();assert.equal(committed.xyz[2],before.xyz[2]+.2);assert.equal(committed.xyz[0],before.xyz[0]);assert.equal(committed.history,before.history+1);
   assert.ok(await ev(doc+'.getElementById("transformHud").hidden'));await click("undo");assert.deepEqual((await evalState()).xyz,before.xyz);
   await tap("v:5");await key("g");await key("x");const m=await meshState(),q=m.hits[m.ids.indexOf("v:5")],dims=await ev('(()=>{const c='+doc+'.getElementById("canvas");return [c.width,c.height]})()'),pt=await pos(q[0]/dims[0],q[1]/dims[1]);await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:pt.x+20,y:pt.y+10});const mouse=await evalState();assert.notEqual(mouse.xyz[0],before.xyz[0]);assert.equal(mouse.xyz[1],before.xyz[1]);assert.equal(mouse.xyz[2],before.xyz[2]);await key("Escape");
   await tap(first[0],true);await key("g");assert.equal((await evalState()).modal,null);assert.deepEqual((await evalState()).xyz,before.xyz);
   const origin=await evalState();assert.ok(origin.unitX[0]>origin.origin[0]);assert.ok(process.env.BRIDGE_TEST_WORKSPACE_PERSPECTIVE==="1"?origin.unitY[1]<origin.origin[1]:origin.unitY[1]>origin.origin[1],"Z view orientation matches versioned camera convention");assert.ok(Math.abs(origin.origin[0]-360)>1);
   if(b7){
    await tap("v:5");const start=await evalState();
    const mode=()=>ev(doc+'.getElementById("modeLabel").textContent');
    assert.equal(await mode(),"Modo edición");await key("Tab");assert.equal(await mode(),"Modo objeto");await key("g");assert.equal((await evalState()).modal,null);await key("Tab");assert.equal(await mode(),"Modo edición");
    const labelVisible=await ev('(()=>{const d='+doc+',e=d.getElementById("modeLabel"),s=d.defaultView.getComputedStyle(e);return !e.hidden&&s.opacity==="1"&&s.display!=="none"})()');assert.ok(labelVisible);
    await key("g");const beforeGuide=await ev(doc+'.defaultView.eval("Array.from(ctx.getImageData(100,240,1,1).data)")');
    await key("x");const afterGuide=await ev(doc+'.defaultView.eval("Array.from(ctx.getImageData(100,240,1,1).data)")');assert.notDeepEqual(afterGuide,beforeGuide);assert.ok(afterGuide[0]>afterGuide[1]+80,"X guide red");
    await key("0");await key(".");await key("4");await key("Enter");assert.equal((await evalState()).xyz[0],start.xyz[0]+.4);
    await key("z",2);assert.deepEqual((await evalState()).xyz,start.xyz);assert.equal((await evalState()).history,start.history);
    await key("g");await key("y");await key("0");await key(".");await key("3");await key("z",2);assert.equal((await evalState()).modal,null);assert.deepEqual((await evalState()).xyz,start.xyz);
    await click("message");await ev(doc+'.getElementById("comment").focus()');await key("Tab");assert.equal(await mode(),"Modo edición");await ev(doc+'.getElementById("workspace").focus()');await click("message");
    console.log(JSON.stringify({B7:true,tabModes:true,persistentMode:true,objectModeNoTransform:true,clickDragNoEdit:true,axisGuidePixel:true,ctrlZUndo:true,ctrlZCancel:true,composerTabSafe:true}));
    if(b8){
     const inner=code=>ev(doc+'.defaultView.eval('+JSON.stringify(code)+')');
     const selectionState=()=>inner('JSON.stringify({mode:selectMode,tool:selectTool,vertices:selectedIds(),edges:selectedEdges(),faces:selectedFaces(),menu:menuOpen,moves:changed(),modal:modal?.kind??null})').then(JSON.parse);
     await ev(doc+'.getElementById("fit").focus()');await key("Tab");assert.equal(await mode(),"Modo objeto");await key("Tab");assert.equal(await mode(),"Modo edición");await key("1");
     await tap("v:5");const original=await evalState();const startPoint=await pos(.5,.5);
     const precision=async(modifiers)=>{await tap("v:5");await key("g");await key("x");await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:startPoint.x+40,y:startPoint.y,modifiers});const x=(await evalState()).xyz[0]-original.xyz[0];await key("Escape");return x};
     const coarse=await precision(0),fine=await precision(8);assert.ok(Math.abs(coarse)>1e-4);assert.ok(Math.abs(fine/coarse-.1)<1e-8,{coarse,fine});
     await tap("v:5");await key("g");await key("x");await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:startPoint.x+30,y:startPoint.y});const beforeShift=(await evalState()).xyz[0];await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:startPoint.x+30,y:startPoint.y,modifiers:8});assert.equal((await evalState()).xyz[0],beforeShift);await key("Escape");
     await key("2");assert.equal((await selectionState()).mode,"edge");const edge=base.edges.find(e=>e.vertices.includes("v:5")),mm=await meshState(),ep=edge.vertices.map(id=>mm.hits[mm.ids.indexOf(id)]);await tapPoint(await pos((ep[0][0]+ep[1][0])/1440,(ep[0][1]+ep[1][1])/960));assert.deepEqual((await selectionState()).edges,[edge.id]);assert.equal((await selectionState()).vertices.length,2);await key("g");assert.equal((await selectionState()).modal,null);
     await key("3");const facePoints=first.map(id=>mm.hits[mm.ids.indexOf(id)]);await tapPoint(await pos(facePoints.reduce((a,p)=>a+p[0],0)/2880,facePoints.reduce((a,p)=>a+p[1],0)/1920));assert.deepEqual((await selectionState()).faces,[firstFace.id]);await key("x");assert.ok((await selectionState()).menu);await key("Escape");assert.equal((await selectionState()).menu,false);
     await key("x");const oldCalls=await ev('window.events.filter(e=>e.method==="tools/call").length');await click("requestDelete");await wait('window.events.filter(e=>e.method==="ui/message").length===4');const del=await ev('window.events.filter(e=>e.method==="ui/message")[3].params.content[0].text');const dp=JSON.parse(del.slice(del.indexOf("{")));assert.equal(dp.state,"TOPOLOGY_REQUEST_ONLY");assert.deepEqual(dp.elementIds,[firstFace.id]);assert.equal(dp.selectionMode,"face");assert.equal(dp.coordinateMoves.length,0);assert.equal(await ev('window.events.filter(e=>e.method==="tools/call").length'),oldCalls);await wait(doc+'.getElementById("status").textContent.includes("geometría intacta")');
     await key("1");await key("b");assert.equal((await selectionState()).tool,"box");const p1=await pos(.37,.31),p2=await pos(.63,.69);await drag(p1,p2.x-p1.x,p2.y-p1.y);assert.ok((await selectionState()).vertices.includes("v:5"));assert.equal((await selectionState()).moves.length,0);await click("pointSelect");
     // Isolated mathematical group-transform fixture, no draft/save or owner writes.
     const algebra=await inner('JSON.stringify({r:transformedPoint([1,0,3],[0,0,3],"r",2,90,[0,0,0]),s:transformedPoint([2,3,4],[1,1,1],"s",0,2,[0,0,0]),u:transformedPoint([2,3,4],[1,1,1],"s",null,2,[0,0,0])})').then(JSON.parse);assert.ok(Math.abs(algebra.r[0])<1e-12&&Math.abs(algebra.r[1]-1)<1e-12);assert.equal(algebra.r[2],3);assert.deepEqual(algebra.s,[3,3,4]);assert.deepEqual(algebra.u,[3,5,7]);
     await tap("v:5");await key("r");await key("z");await key("9");await key("0");assert.equal((await evalState()).modal.value,90);await key("Escape");await key("s");await key("x");await key("2");assert.equal((await evalState()).modal.value,2);await key("Escape");assert.deepEqual((await evalState()).xyz,original.xyz);
     // Exercise real keyboard group transforms on a transient browser-only unlocked test copy.
     await inner('vertices=copy(base.vertices);vertices.forEach(v=>v.locked=false);selection=new Set([0,1]);selected=1;draw()');const beforeGroup=await inner('JSON.stringify(vertices.map(v=>v.xyz))').then(JSON.parse);await key("r");await key("z");await key("9");await key("0");await key("Enter");const rotated=await inner('JSON.stringify(vertices.map(v=>v.xyz))').then(JSON.parse);assert.ok(Math.abs(rotated[0][0]-.5)<1e-12&&Math.abs(rotated[0][1]+.5)<1e-12);assert.ok(Math.abs(rotated[1][0]-.5)<1e-12&&Math.abs(rotated[1][1]-.5)<1e-12);assert.deepEqual(rotated.slice(2),beforeGroup.slice(2));await key("z",2);
     await key("s");await key("x");await key("2");await key("Enter");const scaled=await inner('JSON.stringify(vertices.map(v=>v.xyz))').then(JSON.parse);assert.deepEqual(scaled[0],[-.5,0,0]);assert.deepEqual(scaled[1],[1.5,0,0]);await key("z",2);assert.deepEqual(await inner('JSON.stringify(vertices.map(v=>v.xyz))').then(JSON.parse),beforeGroup);
     const geometry=await meshState(),a=geometry.hits[0],b=geometry.hits[1],pivot=[(a[0]+b[0])/2,(a[1]+b[1])/2],radius=b[0]-pivot[0];const pointer=await pos(b[0]/720,b[1]/480),turn=await pos(pivot[0]/720,(pivot[1]+(pivot[1]+radius<480?radius:-radius))/480),grow=await pos((pivot[0]+radius*1.5)/720,pivot[1]/480);
     const mouseTransform=async(kind,target,modifiers)=>{await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:pointer.x,y:pointer.y});await key(kind);await key(kind==="r"?"z":"x");await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:target.x,y:target.y,modifiers});const value=(await evalState()).modal.value;await key("Escape");return value};
     const angle=await mouseTransform("r",turn,0),preciseAngle=await mouseTransform("r",turn,8),factor=await mouseTransform("s",grow,0),preciseFactor=await mouseTransform("s",grow,8);assert.ok(Math.abs(angle-(pivot[1]+radius<480?90:-90)*(process.env.BRIDGE_TEST_WORKSPACE_PERSPECTIVE==="1"?-1:1))<1,JSON.stringify({angle,preciseAngle,factor,preciseFactor,pivot,radius,pointer,turn,grow}));assert.ok(Math.abs(preciseAngle/angle-.1)<1e-8);assert.ok(Math.abs(factor-1.5)<.02);assert.ok(Math.abs(Math.log(preciseFactor)/Math.log(factor)-.1)<1e-8);assert.deepEqual(await inner('JSON.stringify(vertices.map(v=>v.xyz))').then(JSON.parse),beforeGroup);
     console.log(JSON.stringify({B8Mouse:true,angle,preciseAngle,factor,preciseFactor}));await inner('vertices=copy(base.vertices);clearSelection();draw()');assert.equal((await selectionState()).moves.length,0);
     console.log(JSON.stringify({B8:true,shiftPrecisionRatio:fine/coarse,noShiftJump:true,toolbarTab:true,edgeMode:true,faceMode:true,boxSelection:true,topologyRequestOnly:true,rotation:true,scale:true,groupUndo:true,fixtureRestored:true}));
    }
   }
   console.log(JSON.stringify({B6:true,modalNumeric:true,axisExact:true,escapeRestores:true,enterUndo:true,mouseAxis:true,lockedSelectionRejected:true,originProjected:true,noInspector:true}));
  }
 }
 if(process.env.BRIDGE_TEST_WORKSPACE_B2==="1"){await click("fullscreen");await wait(doc+'.getElementById("workspace").classList.contains("fullscreen")');assert.equal(await ev(doc+'.getElementById("fullscreen").getAttribute("aria-pressed")'),"true");await click("fullscreen");await wait('!'+doc+'.getElementById("workspace").classList.contains("fullscreen")');assert.equal(await ev(doc+'.getElementById("fullscreen").getAttribute("aria-pressed")'),"false");await ev('document.getElementById("app").style.width="375px"');await sleep(200);assert.ok(await ev(doc+'.documentElement.scrollWidth<=375'));const shot=await call("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await fs.writeFile(path.join(path.dirname(fixture),"workspace-b2-mobile-"+(process.env.BRIDGE_TEST_EVIDENCE_TAG||crypto.randomUUID())+".png"),Buffer.from(shot.data,"base64"),{flag:"wx"});console.log(JSON.stringify({B2:true,explicitFullscreen:true,returnInline:true,comment:true,mobileNoOverflow:true}));}
 if(process.env.BRIDGE_TEST_WORKSPACE_B3==="1"){await click("fullscreen");await wait(doc+'.getElementById("workspace").classList.contains("fullscreen")');await click("fullscreen");await wait('!'+doc+'.getElementById("workspace").classList.contains("fullscreen")');await ev('document.getElementById("app").style.width="375px"');await sleep(200);assert.ok(await ev(doc+'.documentElement.scrollWidth<=375'));console.log(JSON.stringify({B3Responsive:true,fullscreen:true,depthPreserved:true}));}
 console.log(JSON.stringify({ok:true,actualPointer:true,lockedRejected:true,draftId:d.draftId,move:d.moves[0],pngBytes:png.length,undo:true,managedPreflightFallback:true,sourceUnchanged:true,host:"local Edge fixture",actualChatGPT:false}));
}}finally{if(ws)ws.close();if(browser&&browser.exitCode===null){browser.kill();await sleep(1000)}await new Promise(r=>srv.close(r));await fs.rm(temp,{recursive:true,force:true,maxRetries:4,retryDelay:150}).catch(()=>{})}
