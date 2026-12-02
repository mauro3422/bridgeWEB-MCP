// Only used after caller has established an MCP Apps host handshake.
// One explicit message; timeout/failure remains uncertain; no automatic retry.
export function createProposalTransport({host,events=window,ready,timeoutMs=12000,firstRequestId=10000}){
 if(!host||typeof host.postMessage!=="function"||typeof ready!=="function"||!Number.isSafeInteger(firstRequestId)||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error("Invalid transport");
 let sequence=firstRequestId,pending=null,closed=false;
 function finish(err,value){if(!pending)return;const p=pending;pending=null;clearTimeout(p.timer);err?p.reject(err):p.resolve(value)}
 function receive(e){const m=e.data;if(e.source!==host||!pending||m?.jsonrpc!=="2.0"||m.id!==pending.id||m.method!==undefined)return;
  if(m.error||!m.result||typeof m.result!=="object"||Array.isArray(m.result)||m.result.isError===true)finish(Error("Host did not accept message"));
  else finish(null,{accepted:true,proposalId:pending.proposalId})
 }
 events.addEventListener("message",receive);
 function send(proposal){if(closed||!ready()||pending) return Promise.reject(Error("Transport unavailable"));if(!Number.isSafeInteger(sequence+1))return Promise.reject(Error("Request ID exhausted"));
  const id=++sequence;return new Promise((resolve,reject)=>{pending={id,proposalId:proposal.proposalId,resolve,reject,timer:setTimeout(()=>finish(Error("Delivery timeout")),timeoutMs)};
   try{host.postMessage({jsonrpc:"2.0",id,method:"ui/message",params:{role:"user",content:[{type:"text",text:"Formulario: propuesta para revisión, no autorización de ejecución.\n"+JSON.stringify(proposal)}]}},"*")}catch(e){finish(e)}
  })
 }
 function close(){closed=true;events.removeEventListener("message",receive);finish(Error("Transport closed"))}
 return {send,close}
}
