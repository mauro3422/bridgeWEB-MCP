import {rename as renameFile} from "node:fs/promises";
import {setTimeout as delay} from "node:timers/promises";
// Windows readers (including another Node process) may briefly deny atomic rename.
// Retry only transient sharing errors, never remove the destination or fall back to in-place writes.
export const RETRY_DELAYS=Object.freeze([10,20,40,80,160,250,250,250,250,250]);
export async function replaceAtomic(source,destination,{beforeReplace,rename=renameFile,sleep=delay,platform=process.platform}={}){
 for(let attempt=0;;attempt++){
  await beforeReplace?.();
  try{await rename(source,destination);return {attempts:attempt+1}}
  catch(e){if(platform!=="win32"||!["EPERM","EACCES","EBUSY"].includes(e.code)||attempt>=RETRY_DELAYS.length)throw e;await sleep(RETRY_DELAYS[attempt])}
 }
}
