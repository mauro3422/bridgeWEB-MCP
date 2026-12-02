import assert from "node:assert/strict";import fs from "node:fs/promises";import os from "node:os";import path from "node:path";import {DatabaseSync} from "node:sqlite";import {pathToFileURL} from "node:url";
const dist=path.resolve(process.argv[2]),{compactTelemetry}=await import(pathToFileURL(path.join(dist,"app-runtime-telemetry-worker.js")).href);
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"compact-telemetry-")),file=path.join(dir,"metrics.sqlite"),epoch="active",baseline="2026-01-01T00:00:00.000Z";
const d=new DatabaseSync(file);
try{
 d.exec("CREATE TABLE tool_calls(tool TEXT NOT NULL, caller TEXT, ok INTEGER, duration_ms REAL NOT NULL,trace_id TEXT,mssr_eligible INTEGER,routing_status TEXT,session_key TEXT,task_key TEXT,project TEXT,workflow_key TEXT,observability_epoch TEXT,started_at TEXT)");
 const put=d.prepare("INSERT INTO tool_calls VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)");
 for(const row of [
 ["alpha","chatgpt-web",1,2,"a",1,"traced","s","t","p","w"],["bootstrap","chatgpt-web",1,3,"a",0,"bootstrap","s","t","p","w"],["alpha","chatgpt-web",0,8,null,1,"unrouted","s","t","p","w"],["bootstrap","chatgpt-web",1,4,null,0,"bootstrap","s","t","p","w"],["beta","codex-local",1,7,"b",1,"traced",null,null,null,null],["bootstrap","codex-local",1,3,"z",0,"bootstrap",null,null,null,null],["beta",null,1,5,null,0,"exempt",null,null,null,null],["__test_foo","chatgpt-web",0,99,"x",1,"traced",null,null,null,null],["metrics_regression","chatgpt-web",0,99,"x",1,"traced",null,null,null,null]
 ])put.run(...row,epoch,baseline);
 put.run("alpha","chatgpt-web",0,100,"old",1,"traced",null,null,null,null,"old",baseline);
 const v=compactTelemetry({sqlitePath:file,epoch,baseline});
 const where="tool NOT LIKE '__test_%' AND tool <> 'metrics_regression' AND observability_epoch=? AND started_at>=?";
 const expected=d.prepare("SELECT tool,COUNT(*) AS calls,SUM(CASE WHEN ok=0 THEN 1 ELSE 0 END) AS error_calls,ROUND(AVG(duration_ms),2) AS avg_duration_ms FROM tool_calls WHERE "+where+" GROUP BY tool ORDER BY calls DESC,tool ASC LIMIT 8").all(epoch,baseline).map(x=>({...x}));
 assert.deepEqual(v.summary,expected);
 assert.deepEqual(v.surfaces,[{caller:"chatgpt-web",calls:4,error_calls:1,mssr_trace_coverage:50,mssr_routed_chain_coverage:100},{caller:"codex-local",calls:2,error_calls:0,mssr_trace_coverage:100,mssr_routed_chain_coverage:0},{caller:"other",calls:1,error_calls:0,mssr_trace_coverage:null,mssr_routed_chain_coverage:null}]);
 console.log("PASS: exact tool aggregate parity, active epoch and excluded tools, traced/untraced chain hooks, orphan hook and null coverage");
}finally{d.close();await fs.rm(dir,{recursive:true,force:true})}
