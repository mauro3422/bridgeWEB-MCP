import { strict as assert } from 'node:assert';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { dotAlerts } from '../src/dot-alerts.ts';

const tmp = mkdtempSync(join(tmpdir(), 'dot-tests-'));
process.env.BRIDGE_MCP_METRICS_DIR = tmp;
process.env.BRIDGE_MCP_LOGS_DIR = tmp;
const cli = (...args) => JSON.parse(execFileSync('python', ['-I','-B','scripts/dot_avisos.py',...args], { encoding:'utf8' }));
const trace = 'mssr-00000000-0001';
const iso = ms => new Date(ms).toISOString();
const now = Date.now();
const log = join(tmp,'bridge-events.jsonl');
function event(id, seconds, tool, operationSubject) {
  const ms = now-seconds*1000;
  writeFileSync(log, JSON.stringify({type:'tool_call',caller:'chatgpt-web',traceId:id,
    startedAtMs:ms,startedAtIso:iso(ms),taskKey:'pilot',ok:true,tool,operationSubject})+'\n',{flag:'a'});
}
function job(seconds, exitCode, t=trace) {
  const time=now-seconds*1000;
  const id='term_'+(time-5000)+'_1';
  writeFileSync(join(tmp,'work-receipts',id+'.json'),JSON.stringify({
    schema:'bridge-work-receipt-v1',id,traceId:t,startedAt:iso(time-5000),completedAt:iso(time),exitCode
  }));
  event(t,seconds+5,'terminal_start');
}
try {
  mkdirSync(join(tmp,'work-receipts'));
  job(30,1);
  assert.equal(cli().pendientes,0);
  job(500,1,trace+'b');
  job(400,1,trace+'b');
  job(450,0,trace+'c');
  event(trace+'d',1000,'skill_bootstrap');
  assert.deepEqual(cli().avisos.map(x=>x.tipo).sort(),[
    'dos_ejecuciones_fallidas','ejecucion_exitosa_sin_reporte_observable',
    'fallo_sin_consulta_observable','traza_sin_actividad_observable'
  ]);
  event(trace+'b',25,'terminal_read');
  assert.equal(cli().pendientes,3);
  for (const n of ['b','c','d']) event(trace+n,5,'mssr_trace_record','outcome');
  assert.equal(cli().pendientes,0);
  const id = cli('--mensaje','privado de Mauro').guardado;
  assert.equal(cli().avisos[0].texto,'privado de Mauro');
  assert.equal(await dotAlerts(trace),undefined);
  cli('--vincular',trace);
  assert.equal(await dotAlerts(trace+'b'),undefined);
  const result=await dotAlerts(trace);
  assert.equal(result.avisos[0].id,id);
  assert(!JSON.stringify(result).includes('privado'));
  assert.equal(await dotAlerts(trace),undefined);
  assert.equal(cli().pendientes,1);
  cli('--acuse',id);
  assert.equal(cli().pendientes,0);
  cli('--desvincular');
  console.log('OK: cinco tipos, cierre, consulta, vínculo, aislamiento, privacidad, deduplicación y acuse');
} finally { rmSync(tmp,{recursive:true,force:true}); }
