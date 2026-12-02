import {z} from "zod";
const title=z.string().min(1).max(120),detail=z.string().max(240).optional();
const key=z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const number=z.number().finite().min(-1e12).max(1e12);
const base={id:key,title,detail};
const column=z.object({key,label:title}).strict();
const cell=z.union([z.string().max(240),number,z.boolean(),z.null()]);
const component=z.discriminatedUnion("kind",[
 z.object({...base,kind:z.literal("text"),text:z.string().max(1200)}).strict(),
 z.object({...base,kind:z.literal("metric"),value:z.string().min(1).max(80)}).strict(),
 z.object({...base,kind:z.literal("progress"),value:z.number().finite().min(0).max(100)}).strict(),
 z.object({...base,kind:z.literal("rows"),rows:z.array(z.object({label:title,value:z.string().max(240)}).strict()).min(1).max(20)}).strict(),
 z.object({...base,kind:z.literal("chart"),style:z.enum(["bar","line"]),unit:z.string().max(24).optional(),points:z.array(z.object({label:title,value:number}).strict()).min(1).max(60)}).strict(),
 z.object({...base,kind:z.literal("table"),columns:z.array(column).min(1).max(8),rows:z.array(z.record(key,cell)).max(100)}).strict(),
 z.object({...base,kind:z.literal("status"),items:z.array(z.object({label:title,state:z.enum(["ready","pending","failed","unknown"]),detail}).strict()).min(1).max(20)}).strict()
]);
export const appSchema=z.object({id:key,title,description:z.string().max(240),components:z.array(component).min(1).max(16)}).strict().superRefine((a,c)=>{
 const issue=message=>c.addIssue({code:z.ZodIssueCode.custom,message});
 if(new Set(a.components.map(x=>x.id)).size!==a.components.length)issue("Duplicate component ID");
 for(const x of a.components)if(x.kind==="table"){
  const keys=x.columns.map(k=>k.key);
  if(new Set(keys).size!==keys.length)issue("Duplicate column");
  if(x.rows.some(r=>Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))))issue("Table row shape mismatch");
 }
});
export const manifestSchema=z.object({schema:z.literal("mauroprime-app-manifest-v2"),apps:z.array(appSchema).min(1).max(12)}).strict().superRefine((m,c)=>{if(new Set(m.apps.map(a=>a.id)).size!==m.apps.length)c.addIssue({code:z.ZodIssueCode.custom,message:"Duplicate app ID"})});
export function parseManifest(bytes){if(bytes.byteLength>128*1024)throw Error("Manifest limit");return manifestSchema.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)))}
export function upgradeV1(value){
 if(value.schema!=="mauroprime-app-manifest-v1")throw Error("Expected v1");
 return manifestSchema.parse({schema:"mauroprime-app-manifest-v2",apps:value.apps.map(a=>({...a,components:a.components.map((c,i)=>({...c,id:"component-"+(i+1)}))}))});
}
