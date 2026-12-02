import {spawnSync} from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
const entry=pathToFileURL(path.resolve(process.argv[2]||"dist/bridge-server.js")).href;
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"bridge-import-cache-"));
try {
  const rows=[];
  for(const mode of ["baseline","cache-fill","cache-warm","baseline","cache-warm","baseline"]){
    const env={...process.env,BRIDGE_MCP_METRICS_DIR:temp,BRIDGE_MCP_LOG_DIR:temp,BRIDGE_MCP_NOTICE_PERSISTENCE_ENABLED:"0"};
    delete env.NODE_COMPILE_CACHE; delete env.NODE_DISABLE_COMPILE_CACHE;
    if(mode==="baseline")env.NODE_DISABLE_COMPILE_CACHE="1";else env.NODE_COMPILE_CACHE=path.join(temp,"cache");
    const js="import {flushCompileCache} from 'node:module';const start=performance.now();await import("+JSON.stringify(entry)+");const importMs=performance.now()-start;flushCompileCache();console.log(JSON.stringify({importMs:Math.round(importMs)}));process.exit(0);";
    const start=performance.now(),r=spawnSync(process.execPath,["--input-type=module","-e",js],{env,cwd:process.cwd(),encoding:"utf8",timeout:90000,windowsHide:true});
    if(r.status!==0)throw Error("Import failed "+mode+" "+r.stderr?.slice(-2000));
    const row={mode,...JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1)),wallMs:Math.round(performance.now()-start)};
    rows.push(row);console.log(JSON.stringify(row));
  }
  console.log(JSON.stringify({rows,scope:"bridge-server module graph; not full HTTP readiness; filesystem cache uncontrolled"}));
}finally{await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
