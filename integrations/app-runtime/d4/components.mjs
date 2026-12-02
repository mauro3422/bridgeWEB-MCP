// Declarative components only. No HTML injection, script execution or server actions.
const NS="http://www.w3.org/2000/svg";
function el(tag,value,cls){const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);if(cls)e.className=cls;return e}
function svg(tag,attrs){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e}
const fmt=v=>new Intl.NumberFormat("es-AR",{maximumFractionDigits:3}).format(v);
const display=v=>v===null?"—":typeof v==="boolean"?(v?"Sí":"No"):String(v);
function chart(c,box,state){
 const header=el("div",undefined,"chart-controls"),select=el("select");select.setAttribute("aria-label","Tipo de gráfico: "+c.title);
 for(const [k,l] of [["bar","Barras"],["line","Línea"]]){const o=el("option",l);o.value=k;select.append(o)}select.value=state.style??c.style;
 const readout=el("output","Seleccioná un punto","readout"),plot=svg("svg",{viewBox:"0 0 360 160",role:"group","aria-label":c.title});
 header.append(select,readout);box.append(header,plot);
 function draw(){
  plot.replaceChildren();const pts=c.points,lo=Math.min(0,...pts.map(p=>p.value)),hi=Math.max(0,...pts.map(p=>p.value)),span=hi-lo||1,x=i=>pts.length===1?190:42+i*292/(pts.length-1),y=v=>135-(v-lo)*112/span;
  for(let j=0;j<=4;j++){const v=lo+span*j/4,Y=y(v);plot.append(svg("line",{x1:42,x2:340,y1:Y,y2:Y,class:"gridline"}));const label=svg("text",{x:37,y:Y+3,"text-anchor":"end",class:"axis"});label.textContent=fmt(v);plot.append(label)}
  if(select.value==="line")plot.append(svg("polyline",{points:pts.map((p,i)=>x(i)+","+y(p.value)).join(" "),class:"series"}));
  for(let i=0;i<pts.length;i++){const p=pts[i],X=x(i),Y=y(p.value),width=Math.max(2,Math.min(24,260/pts.length)),node=select.value==="bar"?svg("rect",{x:X-width/2,y:Math.min(y(0),Y),width,height:Math.max(1,Math.abs(y(0)-Y)),rx:2,class:"datum"}):svg("circle",{cx:X,cy:Y,r:4,class:"datum"});const label=p.label+": "+fmt(p.value)+(c.unit?" "+c.unit:"");node.setAttribute("tabindex","0");node.setAttribute("role","button");node.setAttribute("aria-label",label);const t=svg("title",{});t.textContent=label;node.append(t);const pick=()=>{readout.textContent=label;plot.querySelectorAll(".datum").forEach(n=>n.classList.toggle("selected",n===node))};node.addEventListener("click",pick);node.addEventListener("focus",pick);node.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();pick()}});plot.append(node);
  if(i===0||i===pts.length-1||pts.length<=5){const l=svg("text",{x:X,y:153,"text-anchor":"middle",class:"axis"});l.textContent=p.label.slice(0,12);plot.append(l)}}
 }
 select.addEventListener("change",()=>{state.style=select.value;readout.textContent="Seleccioná un punto";draw()});draw();
}
function table(c,box,state){
 const search=el("input");search.type="search";search.placeholder="Filtrar filas";search.setAttribute("aria-label","Filtrar "+c.title);
 const count=el("output",undefined,"readout"),wrap=el("div",undefined,"table-wrap"),t=el("table"),head=el("thead"),tr=el("tr"),body=el("tbody");let sortKey=c.columns.some(col=>col.key===state.sortKey)?state.sortKey:null,asc=state.asc??true;search.value=state.filter??"";
 const buttons=new Map();for(const col of c.columns){const th=el("th"),b=el("button",col.label,"sort");th.scope="col";b.addEventListener("click",()=>{asc=sortKey===col.key?!asc:true;sortKey=col.key;state.sortKey=sortKey;state.asc=asc;draw()});buttons.set(col.key,th);th.append(b);tr.append(th)}head.append(tr);t.append(head,body);wrap.append(t);box.append(search,count,wrap);
 function draw(){const q=search.value.toLocaleLowerCase("es-AR"),rows=c.rows.filter(r=>c.columns.some(col=>display(r[col.key]).toLocaleLowerCase("es-AR").includes(q)));if(sortKey)rows.sort((a,b)=>{const x=a[sortKey],y=b[sortKey],v=typeof x==="number"&&typeof y==="number"?x-y:display(x).localeCompare(display(y),"es",{numeric:true});return asc?v:-v});for(const [k,th] of buttons)th.setAttribute("aria-sort",k===sortKey?(asc?"ascending":"descending"):"none");body.replaceChildren();for(const r of rows){const row=el("tr");for(const col of c.columns)row.append(el("td",display(r[col.key])));body.append(row)}count.textContent=rows.length+" / "+c.rows.length+" filas";if(!rows.length){const row=el("tr"),cell=el("td","Sin resultados");cell.colSpan=c.columns.length;row.append(cell);body.append(row)}}
 search.addEventListener("input",()=>{state.filter=search.value.slice(0,240);draw()});search.maxLength=240;draw();
}
const states={ready:"Operativo",pending:"Pendiente",failed:"Error",unknown:"Desconocido"};
// Per-app/component UI state, bounded independently of manifest data.
const uiState=new Map();
function componentState(app,c){const k=app.id+":"+c.id;let state=uiState.get(k);if(!state||state.kind!==c.kind){state={kind:c.kind};uiState.delete(k);uiState.set(k,state);if(uiState.size>192)uiState.delete(uiState.keys().next().value)}return state}
export function renderApp(app,root){
 const fragment=document.createDocumentFragment(),header=el("header");header.append(el("h1",app.title),el("p",app.description));fragment.append(header);const grid=el("main",undefined,"components");fragment.append(grid);
 for(const c of app.components){const box=el("section",undefined,"component");box.dataset.componentId=c.id;box.append(el("h2",c.title));
 if(c.kind==="metric")box.append(el("div",c.value,"metric"));
 else if(c.kind==="text")box.append(el("p",c.text));
 else if(c.kind==="progress"){const p=el("progress");p.max=100;p.value=c.value;p.setAttribute("aria-label",c.title);box.append(p,el("p",fmt(c.value)+" %"))}
 else if(c.kind==="rows")for(const r of c.rows){const row=el("div",undefined,"row");row.append(el("span",r.label),el("span",r.value));box.append(row)}
 else if(c.kind==="chart")chart(c,box,componentState(app,c));
 else if(c.kind==="table"){box.classList.add("wide");table(c,box,componentState(app,c))}
 else if(c.kind==="status")for(const item of c.items){const row=el("div",undefined,"row");const status=el("span",states[item.state],"state");status.dataset.state=item.state;row.append(el("span",item.label),status);box.append(row);if(item.detail)box.append(el("p",item.detail))}
 else throw Error("Unsupported component");
 if(c.detail)box.append(el("p",c.detail));grid.append(box)}
 root.replaceChildren(fragment);
}
