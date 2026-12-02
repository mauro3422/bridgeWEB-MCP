// Byte-bounded native RPC framing. No raw messages are logged by this helper.
import {TextDecoder} from "node:util";
export function createNativeJsonl({onMessage,onFault,maxLineBytes=2*1024*1024,maxTotalBytes=16*1024*1024}){
 if(typeof onMessage!=="function"||typeof onFault!=="function"||!Number.isSafeInteger(maxLineBytes)||maxLineBytes<1||!Number.isSafeInteger(maxTotalBytes)||maxTotalBytes<maxLineBytes)throw Error("Invalid JSONL limits");
 const frame=Buffer.allocUnsafe(maxLineBytes);
 let size=0,total=0,failed=false,ended=false;
 const decoder=new TextDecoder("utf-8",{fatal:true});
 const fault=reason=>{if(!failed){failed=true;size=0;onFault(reason)}};
 function add(part){if(!part.length)return true;if(size+part.length>maxLineBytes){fault("line-limit");return false}part.copy(frame,size);size+=part.length;return true}
 function emit(){
  if(!size){fault("empty-line");return}
  const bytes=frame.subarray(0,size);size=0;
  let value;
  try{value=JSON.parse(decoder.decode(bytes))}catch{fault("invalid-jsonrpc");return}
  // Codex app-server stdio v0.171 omits the optional version marker.
  const record=value&&typeof value==="object"&&!Array.isArray(value);
  const version=record&&(!Object.hasOwn(value,"jsonrpc")||value.jsonrpc==="2.0");
  const hasId=record&&Object.hasOwn(value,"id"), validId=!hasId||typeof value.id==="string"||Number.isSafeInteger(value.id);
  const method=record&&typeof value.method==="string"&&value.method.length>0;
  const result=record&&Object.hasOwn(value,"result"),error=record&&Object.hasOwn(value,"error");
  if(!version||!validId||!(method?!result&&!error:hasId&&result!==error)){fault("invalid-jsonrpc");return}
  try{onMessage(value)}catch{fault("message-handler-failed")}
 }
 return {
  push(chunk){
   if(failed||ended)return;
   if(!Buffer.isBuffer(chunk)){fault("invalid-chunk");return}
   total+=chunk.length;if(total>maxTotalBytes){fault("stdout-limit");return}
   let start=0;
   for(let i=0;i<chunk.length;i++)if(chunk[i]===10){if(!add(chunk.subarray(start,i)))return;emit();if(failed)return;start=i+1}
   add(chunk.subarray(start));
  },
  end(){if(ended)return;ended=true;if(!failed&&size)fault("truncated-frame")},
  get totalBytes(){return total},
  get failed(){return failed}
 };
}
