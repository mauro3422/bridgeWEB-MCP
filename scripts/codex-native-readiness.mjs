// Native app-server readiness is a session-scoped observation, not authorization.
const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const id=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const validName=v=>typeof v==="string"&&/^[A-Za-z0-9_.-]{1,200}$/.test(v);
export function inspectNativeReadiness({threadId,serverName,toolName,response,elapsedMs}){
 if(!id(threadId)||!validName(serverName)||!validName(toolName)||!Number.isSafeInteger(elapsedMs)||elapsedMs<0)throw Error("Invalid readiness request identity");
 const base={threadId,elapsedMs,serverCount:0,toolCount:0,requiredPresent:false,runtimeStatus:null,toolsError:false,paginated:false};
 const deny=(reason,extra={})=>({...base,...extra,ready:false,reason});
 if(!record(response)||!Array.isArray(response.data)||response.data.length>100||response.data.some(s=>!record(s)||!validName(s.name))||!(response.nextCursor==null||typeof response.nextCursor==="string"))return deny("invalid-status");
 const matches=response.data.filter(s=>s.name===serverName),m=matches[0];
 const state={serverCount:matches.length,paginated:response.nextCursor!=null};
 if(matches.length!==1||response.data.length!==1)return deny(matches.length===0?"server-missing":"ambiguous-server",state);
 const runtimeStatus=["notStarted","starting","connected","authenticationRequired","failed","cancelled","disabled"].includes(m.runtimeStatus)?m.runtimeStatus:null;
 const toolsError=m.toolsError!=null;
 const toolCount=record(m.tools)?Object.keys(m.tools).length:0;
 const requiredPresent=record(m.tools)&&Object.hasOwn(m.tools,toolName)&&record(m.tools[toolName]);
 const details={...state,runtimeStatus,toolsError,toolCount,requiredPresent};
 if(state.paginated)return deny("incomplete-catalog",details);
 if(toolsError)return deny("tools-error",details);
 if(runtimeStatus!=="connected")return deny("not-connected",details);
 if(!record(m.tools))return deny("invalid-catalog",details);
 if(!requiredPresent)return deny("required-tool-missing",details);
 return {...base,...details,ready:true,reason:null};
}
// Bind the observed snapshot to the same requested thread and tool at turn start.
export function assertNativeTurnReady({threadId,serverName,toolName,readiness}){
 if(!id(threadId)||!validName(serverName)||!validName(toolName)||!readiness||readiness.ready!==true||readiness.threadId!==threadId||readiness.serverName!==serverName||readiness.toolName!==toolName||readiness.runtimeStatus!=="connected"||readiness.serverCount!==1||!readiness.requiredPresent||readiness.toolsError||readiness.paginated)throw Error("Native turn readiness not established for this thread/tool");
}
export function bindNativeReadiness(args){
 const snapshot=inspectNativeReadiness(args);
 return {...snapshot,serverName:args.serverName,toolName:args.toolName};
}
