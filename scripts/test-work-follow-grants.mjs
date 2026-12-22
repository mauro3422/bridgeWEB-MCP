import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomBytes} from "node:crypto";
import {processToolModule} from "../dist/tools/process-tools.js";
import {verifyWorkFollowGrant,issueWorkFollowGrant} from "../dist/work-event-grants.js";

const root=mkdtempSync(path.join(tmpdir(),"bridge-work-follow-live-"));
process.env.BRIDGE_MCP_METRICS_DIR=root;
const run=processToolModule.handlers.work_begin;
const revoke=processToolModule.handlers.work_follow_revoke;
const command='node -e "process.stdout.write(\'ok\')"';
try {
  const untracked=await run({command,cwd:process.cwd(),traceId:"follow-test-trace"});
  assert.equal(untracked.completionWatch,undefined);
  const result=await run({command,cwd:process.cwd(),traceId:"follow-test-trace",watchCompletion:true});
  assert.equal(result.receiptPersisted,true);
  assert.equal(result.completionWatch?.status,"granted");
  const {id,completionWatch:{followGrant,expiresAt}}=result;
  assert.equal(await verifyWorkFollowGrant(id,followGrant),true);
  assert.equal(await verifyWorkFollowGrant(untracked.id,followGrant),false);
  assert.equal(await verifyWorkFollowGrant(id,randomBytes(32).toString("base64url")),false);
  assert.equal(await verifyWorkFollowGrant(id,followGrant,Date.parse(expiresAt)),false);
  await assert.rejects(issueWorkFollowGrant(id,"follow-test-trace",new Date().toISOString()),/Work receipt not verified|UNIQUE/);
  const data=readFileSync(path.join(root,"work-follow-grants.sqlite"));
  assert.equal(data.includes(followGrant),false);
  const cancelled=await revoke({jobId:id,followGrant});
  assert.equal(cancelled.revoked,true);
  assert.equal(await verifyWorkFollowGrant(id,followGrant),false);
  assert.equal((await revoke({jobId:id,followGrant})).revoked,false);
  console.log("PASS real work_begin opt-in, receipt-bound proof, no plaintext, expiry and revocation");
} finally {
  rmSync(root,{recursive:true,force:true});
}
