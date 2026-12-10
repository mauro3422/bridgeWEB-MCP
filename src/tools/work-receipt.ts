import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { RUNTIME_BOOT_ID } from "../runtime-identity.js";

export type WorkReceipt = {
  schema: "bridge-work-receipt-v1";
  id: string;
  runtimeBootId: string;
  traceId: string | null;
  cwd: string;
  startedAt: string;
  pid: number | null;
  state: "launch-intent" | "spawned" | "completed" | "spawn-error";
  completedAt: string | null;
  exitCode: number | null;
  signal: string | null;
};
const ID = /^term_[0-9]{10,16}_[0-9]{1,12}$/;
function receiptPath(id: string): string {
  if (!ID.test(id)) throw new Error("Invalid terminal receipt id");
  return path.join(path.resolve(process.env.BRIDGE_MCP_METRICS_DIR || "data"), "work-receipts", id+".json");
}
function clean(r: WorkReceipt): WorkReceipt {
  // Explicit allowlist: never persist command, environment, stdout/stderr or prompt.
  return {schema:"bridge-work-receipt-v1",id:r.id,runtimeBootId:r.runtimeBootId,traceId:r.traceId,cwd:r.cwd,startedAt:r.startedAt,pid:r.pid,state:r.state,completedAt:r.completedAt,exitCode:r.exitCode,signal:r.signal};
}
export async function createWorkReceipt(input: Pick<WorkReceipt,"id"|"traceId"|"cwd"|"startedAt">): Promise<WorkReceipt> {
  const r: WorkReceipt = {schema:"bridge-work-receipt-v1",...input,runtimeBootId:RUNTIME_BOOT_ID,pid:null,state:"launch-intent",completedAt:null,exitCode:null,signal:null};
  const target=receiptPath(r.id);
  await fs.mkdir(path.dirname(target),{recursive:true});
  // Durable launch intent before any child can cause side effects.
  const file=await fs.open(target,"wx");
  try { await file.writeFile(JSON.stringify(clean(r))+"\n","utf8"); await file.sync(); }
  finally { await file.close(); }
  return r;
}
export async function updateWorkReceipt(r: WorkReceipt): Promise<void> {
  const target=receiptPath(r.id);
  const tmp=target+"."+randomUUID()+".tmp";
  const file=await fs.open(tmp,"wx");
  try {
    try { await file.writeFile(JSON.stringify(clean(r))+"\n","utf8"); await file.sync(); }
    finally { await file.close(); }
    await fs.rename(tmp,target);
  } finally { await fs.rm(tmp,{force:true}).catch(()=>{}); }
}
export async function recoverWorkReceipt(id:string) {
  if (!ID.test(id)) return null;
  try {
    const target=receiptPath(id);
    const stat=await fs.stat(target);
    if(!stat.isFile() || stat.size>8192) return null;
    const r=JSON.parse(await fs.readFile(target,"utf8")) as WorkReceipt;
    if(r.schema!=="bridge-work-receipt-v1" || r.id!==id || !["launch-intent","spawned","completed","spawn-error"].includes(r.state)) return null;
    const completed=r.state==="completed" || r.state==="spawn-error";
    return {
      id, recoveredReceipt:true, previousRuntime:r.runtimeBootId!==RUNTIME_BOOT_ID,
      runtimeBootId:r.runtimeBootId, currentRuntimeBootId:RUNTIME_BOOT_ID,
      state:completed?"completed-receipt":"recovery-required",
      running:null, canSendInput:false, canStop:false,
      receipt:clean(r),
      instruction:completed
        ? "Receipt records a terminal outcome; verify the requested artifact or side effect before reporting task success."
        : "Prior child state is unverified. Reconcile actual process identity and artifacts; do not replay, attach, send input, or stop by PID alone."
    };
  }catch(error){
    if((error as NodeJS.ErrnoException).code==="ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  }
}
