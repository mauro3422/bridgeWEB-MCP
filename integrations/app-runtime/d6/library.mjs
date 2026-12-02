import {parseManifest,manifestSchema} from "../d4/schema.mjs";
const schema="mauroprime-app-manifest-v2";
const bytes=v=>Buffer.from(JSON.stringify(v));
// Validate JS values before JSON serialization can coerce NaN/Infinity into null.
const validate=v=>parseManifest(bytes(manifestSchema.parse(v)));
const definitions=[
 {kind:"text",purpose:"Explanations and instructions",fields:["text"],interaction:"none",example:{text:"Example only; no live data."}},
 {kind:"metric",purpose:"One important value",fields:["value"],interaction:"none",example:{value:"128",detail:"Example count"}},
 {kind:"progress",purpose:"Bounded completion or capacity (0–100)",fields:["value"],interaction:"none",example:{value:75}},
 {kind:"rows",purpose:"Compact key/value properties",fields:["rows"],interaction:"none",example:{rows:[{label:"Version",value:"1.0"},{label:"Mode",value:"Example"}]}},
 {kind:"chart",purpose:"Ordered numerical observations",fields:["style","points","unit?"],interaction:"Select point, switch line/bar locally",example:{style:"line",unit:"units",points:[{label:"A",value:12},{label:"B",value:18},{label:"C",value:9}]}},
 {kind:"table",purpose:"Compare structured records",fields:["columns","rows"],interaction:"Local filter and sort",example:{columns:[{key:"name",label:"Name"},{key:"count",label:"Count"}],rows:[{name:"A",count:12},{name:"B",count:18}]}},
 {kind:"status",purpose:"Operational state with explicit unknown",fields:["items"],interaction:"none",example:{items:[{label:"Service",state:"ready"},{label:"Worker",state:"pending"},{label:"Source",state:"unknown"}]}}
];
const idPattern=/^[a-z][a-z0-9-]{0,39}$/;
const defs=new Map(definitions.map(d=>[d.kind,d]));
export function catalog(){return {schema:"mauroprime-app-component-catalog-v1",targetSchema:schema,resourceUri:"ui://mauroprime/app-runtime/v2.html",componentKinds:structuredClone(definitions),limits:{apps:12,componentsPerApp:16,manifestBytes:131072},interactionBoundary:"Local presentation only; no arbitrary HTML, code, URLs, server actions or automatic publication.",validation:"D4 canonical parseManifest; final compiled runtime validator is authoritative."}}
export function component(kind,{id,title,...fields}={}){
 if(!defs.has(kind)||!idPattern.test(id??""))throw Error("Unknown kind or invalid stable ID");
 if(Object.hasOwn(fields,"kind"))throw Error("Component kind cannot be overridden");
 return compose([{id:"validation",title:"Validation",description:"",components:[{id,title,kind,...fields}]}]).apps[0].components[0];
}
export function example(kind,id=kind,title=kind){const d=defs.get(kind);if(!d)throw Error("Unknown component kind");return component(kind,{id,title,...structuredClone(d.example)})}
export function compose(apps){return validate({schema,apps})}
export function validateBytes(input){return parseManifest(input)}
export function upsertApp(input,app,{expectedAppId,allowReplace=false}={}){
 const current=validate(input),next=compose([app]).apps[0];
 const at=current.apps.findIndex(a=>a.id===next.id);
 if(at>=0){if(!allowReplace||expectedAppId!==next.id)throw Error("Explicit same-app replacement required");const old=current.apps[at],kinds=new Map(old.components.map(c=>[c.id,c.kind]));for(const c of next.components)if(kinds.has(c.id)&&kinds.get(c.id)!==c.kind)throw Error("Stable component ID cannot change kind; choose a new ID");current.apps[at]=next}
 else{if(allowReplace||expectedAppId!==undefined)throw Error("Replacement target not found");current.apps.push(next)}
 return validate(current);
}
export function template(name){
 const c=component;
 if(name==="component-catalog")return compose([{id:"component-catalog",title:"Component Catalog",description:"Synthetic examples of all seven supported component types.",components:definitions.map(d=>example(d.kind))}]);
 if(name==="project-review")return compose([{id:"project-review",title:"Project review",description:"Synthetic project data; replace with verified source data.",components:[
 c("metric",{id:"open-items",title:"Open items",value:"3"}),c("progress",{id:"completion",title:"Completion",value:60}),
 c("status",{id:"gates",title:"Verification",items:[{label:"Tests",state:"ready"},{label:"Release",state:"pending"}]}),
 c("table",{id:"work",title:"Work items",columns:[{key:"task",label:"Task"},{key:"state",label:"State"},{key:"hours",label:"Hours"}],rows:[{task:"Implementation",state:"Done",hours:4},{task:"Review",state:"Pending",hours:2}]}),
 c("text",{id:"next-step",title:"Next step",text:"Review evidence before release."})]}]);
 if(name==="experiment-review")return compose([{id:"experiment-review",title:"Experiment review",description:"Synthetic measurements; not research results.",components:[
 c("metric",{id:"samples",title:"Samples",value:"32"}),
 c("chart",{id:"measurement",title:"Measured values",style:"line",unit:"ms",points:[{label:"A",value:18},{label:"B",value:12},{label:"C",value:9}]}),
 c("rows",{id:"config",title:"Configuration",rows:[{label:"Fixture",value:"Synthetic"},{label:"Run",value:"Example"}]}),
 c("table",{id:"trials",title:"Trials",columns:[{key:"trial",label:"Trial"},{key:"value",label:"Value"}],rows:[{trial:"A",value:18},{trial:"B",value:12},{trial:"C",value:9}]}),
 c("status",{id:"quality",title:"Quality checks",items:[{label:"Input provenance",state:"unknown"},{label:"Verification",state:"pending"}]})]}]);
 throw Error("Unknown template");
}
export const templateNames=Object.freeze(["component-catalog","project-review","experiment-review"]);
