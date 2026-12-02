// A bounded transport-readiness test; no production process manipulation.
export async function waitIsolatedHttpReady({child,baseUrl,label="isolated HTTP",budgetMs=90_000,diagnostics=()=>""}) {
  const start=performance.now();
  let lastProbe="not attempted";
  while(performance.now()-start<budgetMs){
    if(child.exitCode!==null || child.signalCode!==null){
      throw new Error(label+" child exited: code="+child.exitCode+" signal="+child.signalCode+"\n"+diagnostics());
    }
    try {
      const response=await fetch(baseUrl+"/readyz",{signal:AbortSignal.timeout(1000)});
      lastProbe=String(response.status);
      if(response.ok && await response.text()==="ready"){
        const startupMs=Math.round(performance.now()-start);
        console.log(JSON.stringify({label,startupMs,budgetMs,pid:child.pid,ready:true}));
        return startupMs;
      }
    }catch(error){lastProbe=error.cause?.code||error.message;}
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw new Error(label+" readiness timeout: elapsedMs="+Math.round(performance.now()-start)+" pid="+child.pid+" lastProbe="+lastProbe+" exitCode="+child.exitCode+"\n"+diagnostics());
}
