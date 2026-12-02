// Bounded, typed capability metadata from a reconciled native tool result.
import {createHash} from "node:crypto";
const key=x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{1,119}$/.test(x);
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const exact=(v,k)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===k;
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
function payload(result){
 if(result?.structured_content&&typeof result.structured_content==="object"&&!Array.isArray(result.structured_content))return result.structured_content;
 if(result?.structuredContent&&typeof result.structuredContent==="object"&&!Array.isArray(result.structuredContent))return result.structuredContent;
 if(result?.content?.length===1&&result.content[0]?.type==="text"&&typeof result.content[0].text==="string"&&Buffer.byteLength(result.content[0].text)<=2*1024*1024)return JSON.parse(result.content[0].text);
 throw Error("projection-payload-invalid");
}
export function projectCapabilityResult(item,actionSha256){
 if(item?.type!=="mcpToolCall"||item.server!=="MSSR"||item.tool!=="mssr_capability_search"||item.status!=="completed"||item.error!=null||!hash(actionSha256))throw Error("projection-action-invalid");
 const {query,limit}=item.arguments??{},p=payload(item.result);
 if(!key(query)||!Number.isInteger(limit)||limit<1||limit>10||p?.query!==query||!Array.isArray(p.matches)||p.matches.length>limit)throw Error("projection-result-invalid");
 const matches=p.matches.map(m=>{if(!key(m?.name)||!["tool","skill"].includes(m.kind))throw Error("projection-match-invalid");return {name:m.name,kind:m.kind}});
 const core={schema:"codex-native-capability-result-v1",query,limit,matches,actionSha256};
 return {...core,sha256:digest(core)};
}
export function verifyCapabilityProjection(p,task){
 if(!exact(p,"actionSha256,limit,matches,query,schema,sha256")||p.schema!=="codex-native-capability-result-v1"||p.query!==task.query||p.limit!==task.limit||!hash(p.actionSha256)||!hash(p.sha256)||!Array.isArray(p.matches)||p.matches.length>p.limit||p.matches.some(m=>!exact(m,"kind,name")||!key(m.name)||!["tool","skill"].includes(m.kind)))throw Error("dependency-projection-unverified");
 const core={schema:p.schema,query:p.query,limit:p.limit,matches:p.matches.map(m=>({name:m.name,kind:m.kind})),actionSha256:p.actionSha256};
 if(digest(core)!==p.sha256)throw Error("dependency-projection-unverified");
 return core;
}
