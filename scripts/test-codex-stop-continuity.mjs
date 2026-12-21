// Policy fixture only. Ledger is host-owned, never populated from event text.
import assert from 'node:assert/strict';
function stop(input, ledger) {
  if (input.hook_event_name !== 'Stop' || input.stop_hook_active !== false ||
      !input.turn_id || !input.session_id) return {};
  const key = JSON.stringify([input.session_id,input.turn_id]);
  const job = ledger.get(key);
  if (job?.authorized !== true || job.cancelled !== false || job.blocked !== false ||
      job.state !== 'completed' || job.pendingReview !== true || job.claimed !== false) return {};
  job.claimed = true;
  return {decision:'block',reason:'Review the completed job receipt once within the authorized task. Stop if blocked.'};
}
const input = {hook_event_name:'Stop',session_id:'s',turn_id:'t',stop_hook_active:false};
const job = {authorized:true,cancelled:false,blocked:false,state:'completed',pendingReview:true,claimed:false};
const ledger = new Map([[JSON.stringify(['s','t']),job]]);
for (const patch of [{stop_hook_active:true},{turn_id:'wrong'},{session_id:'other'},{hook_event_name:'SubagentStop'}])
  assert.deepEqual(stop({...input,...patch},ledger),{});
for (const patch of [{authorized:false},{cancelled:true},{blocked:true},{state:'idle'},{state:'running'},{pendingReview:false}])
  assert.deepEqual(stop(input,new Map([[JSON.stringify(['s','t']),{...job,...patch}]])),{});
assert.equal(stop(input,ledger).decision,'block');
assert.deepEqual(stop(input,ledger),{});
console.log('PASS Stop policy: one authorized review, no replay, idle, cancellation or cross-session continuation');
