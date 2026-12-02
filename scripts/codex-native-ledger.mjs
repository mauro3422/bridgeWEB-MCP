// Strict, bounded reconciliation of a single native turn with a full final ledger.
// This verifies observed history, not authorization or a security boundary.
import {createHash} from "node:crypto";
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const passive=new Set(["userMessage","agentMessage","reasoning","plan"]);
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(record(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x}
export function nativeItemSignature(item){
 if(!record(item)||typeof item.id!=="string"||!item.id||item.id.length>200||typeof item.type!=="string")throw Error("invalid-native-item");
 if(passive.has(item.type))return {id:item.id,type:item.type,action:false,digest:null};
 if(item.type!=="mcpToolCall")return {id:item.id,type:item.type.slice(0,40),action:true,digest:null};
 const value={server:item.server,tool:item.tool,status:item.status,arguments:item.arguments,result:item.result,error:item.error??null};
 const text=JSON.stringify(canonical(value));
 if(Buffer.byteLength(text)>2*1024*1024)throw Error("item-signature-limit");
 return {id:item.id,type:item.type,action:true,digest:createHash("sha256").update(text).digest("hex"),server:item.server,tool:item.tool,status:item.status,errorPresent:item.error!=null,resultPresent:item.result!=null};
}
export function reconcileNativeLedger({threadId,turnId,serverName,toolName,observed,readback}){
 const result={coverage:"unverified",reason:null,observedCount:0,ledgerCount:0,actionCount:0};
 const deny=reason=>({...result,reason});
 if(!uuid(threadId)||!uuid(turnId)||typeof serverName!=="string"||typeof toolName!=="string"||!Array.isArray(observed)||observed.length>128)return deny("invalid-identity-or-observations");
 result.observedCount=observed.length;
 const thread=readback?.thread;
 if(thread?.id!==threadId||!Array.isArray(thread.turns)||thread.turns.length!==1||thread.turns[0]?.id!==turnId)return deny("thread-turn-mismatch");
 const turn=thread.turns[0];
 if(turn.status!=="completed"||turn.error!=null||turn.itemsView!=="full"||!Array.isArray(turn.items)||turn.items.length>128)return deny("incomplete-final-ledger");
 let final;try{final=turn.items.map(nativeItemSignature)}catch{return deny("invalid-final-item")}
 result.ledgerCount=final.length;
 const o=new Map(observed.map(x=>[x?.id,x])),f=new Map(final.map(x=>[x.id,x]));
 if(o.size!==observed.length||f.size!==final.length)return deny("duplicate-item");
 if([...o].some(([id,s])=>!id||!s||!f.has(id)||f.get(id).type!==s.type))return deny("observed-item-missing");
 const actions=final.filter(s=>s.action);result.actionCount=actions.length;
 if(actions.length!==1)return deny("unexpected-action-count");
 const action=actions[0],prior=o.get(action.id);
 if(action.type!=="mcpToolCall"||action.server!==serverName||action.tool!==toolName||action.status!=="completed"||action.errorPresent||!action.resultPresent)return deny("unexpected-final-action");
 if(!prior||!prior.action||prior.digest!==action.digest)return deny("action-evidence-mismatch");
 if(observed.filter(s=>s.action).length!==1)return deny("unexpected-observed-action-count");
 return {...result,coverage:"full-ledger-reconciled",reason:null};
}
