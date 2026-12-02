// Shutdown only the owned native client. Interruption is not a successful turn.
const validId=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const bounded=v=>Number.isSafeInteger(v)&&v>=1&&v<=30000;
export function waitNativeExit(child,ms){
 if(!bounded(ms))throw Error("Invalid exit timeout");
 return new Promise(resolve=>{
  const exited=()=>child.exitCode!==null||child.signalCode!==null;
  if(exited()){resolve(true);return}
  let timer;
  const finish=ok=>{clearTimeout(timer);child.off("exit",onExit);resolve(ok)};
  const onExit=()=>finish(true);
  child.once("exit",onExit);timer=setTimeout(()=>finish(exited()),ms);
  if(exited())finish(true);
 });
}
async function deadline(fn,ms){
 let timer;
 try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("shutdown-timeout")),ms)})])}
 finally{clearTimeout(timer)}
}
export async function shutdownNativeClient({child,threadId,turnId,turnStarted=false,turnCompleted=false,requestInterrupt,forceOwnedProcess,interruptMs=3000,exitMs=1000,forceMs=5000}){
 if(![interruptMs,exitMs,forceMs].every(bounded)||typeof forceOwnedProcess!=="function")throw Error("Invalid shutdown options");
 const result={interrupt:"not-needed",processExited:false,forced:false,exitCode:null,signal:null};
 const running=()=>child.exitCode===null&&child.signalCode===null;
 if(turnStarted&&!turnCompleted&&running()){
  if(!validId(threadId)||!validId(turnId)||typeof requestInterrupt!=="function")result.interrupt="unavailable";
  else try{await deadline(()=>requestInterrupt({threadId,turnId},interruptMs),interruptMs);result.interrupt="acknowledged"}catch{result.interrupt="unconfirmed"}
 }
 try{child.stdin?.end()}catch{}
 result.processExited=await waitNativeExit(child,exitMs);
 if(!result.processExited&&running()&&Number.isSafeInteger(child.pid)&&child.pid>0){
  try{await deadline(()=>forceOwnedProcess(child),forceMs);result.forced=true}catch{}
  result.processExited=await waitNativeExit(child,exitMs);
 }
 result.exitCode=child.exitCode;result.signal=child.signalCode;
 return result;
}
