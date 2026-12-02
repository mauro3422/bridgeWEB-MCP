# App Runtime D5.3/D5.4 — operational contract and handoff

Date: 2026-12-02. Trace: mssr-20261202200236-5a61c554-a00. Owner: bridge-mcp / integrations/app-runtime.
Status: implemented locally and verified with isolated processes and exact existing dist; no production retention operation, no restart or publication.

## D5.3: reversible retention
- Audit is read-only and produces a SHA-256 plan over the exact inventory, ISO UTC as-of, policy, active revision and last-good pointer. Retain latest 10 complete publications, all within 30 days and every referenced protected revision. Any unknown, incomplete or inconsistent evidence blocks candidates.
- The operator explicitly selects a version, reviewed plan hash and exact as-of. Quarantine acquires the existing publish.lock, audits again under that lock, verifies all independent archived copies before unlinking candidates, then verifies the remaining inventory and writes a hash-addressed receipt. Active manifest and last-good bytes must not change. No automatic archival or permanent deletion.
- Archive location: retention-archive/<UUID>/ beside the manifest. Archive contains plan, candidate bytes and receipts. Restore requires archive ID and exact quarantine receipt hash, no intervening inventory changes, all archive hashes valid and no target collisions. Archived copies are preserved after restoration.
- retention-pending.json is a fail-closed interlock for publication, reconciliation and retention. Recovery needs the exact marker SHA and reconstructs the original inventory; it never overwrites mismatched evidence or automatically clears stale locks. For an interrupted process, inspect the PID/nonce and confirm the lock is abandoned before separately authorized operator remediation; do not delete the marker to bypass recovery.
- Exclusive hard-link publication of fsynced staged files requires filesystem hard-link support. No fallback to in-place overwrite. Process interruption was tested, not sudden power loss or arbitrary filesystem failure. Restore after subsequent publication deliberately rejects and requires review.

## Operator commands (from Bridge root; substitute reviewed values)
```powershell
node integrations/app-runtime/audit-history.mjs dist v1 <ISO-UTC-as-of>
node integrations/app-runtime/retention.mjs dist v1 quarantine <planSha256> <same-ISO-as-of>
node integrations/app-runtime/retention.mjs dist v1 restore <receiptSha256> <archiveId>
node integrations/app-runtime/retention.mjs dist v1 recover <markerSha256>
```
Use v2 for the other manifest; never run a mutating command just because an audit returned a plan. Explicit review and authorization are required.

## D5.4: load and Windows sharing fix
Real isolated HTTP contention reproduced EPERM on atomic rename. atomic-replace.mjs retries only Windows EPERM/EACCES/EBUSY using 10 bounded delays (1,560ms total sleep), rechecks active CAS before each attempt, and never removes the destination or writes in-place. Exhaustion and permanent/non-Windows errors remain explicit failures. Prior publication/recovery contracts stay intact.

Final suite term_1796242158421_9 exit 0: test-atomic-replace, test-publish, test-recovery, test-audit-history, test-retention, test-load, test-http-load and both isolated HTTP app runtime scripts. Three actual process-exit windows per version; exact recovery; tamper, collision, interlock, stale CAS and publication conflicts tested. Direct load per version: 1024 concurrent reads, 128 competing attempts, 32 wins/96 expected conflicts, 68 quarantined/restored files. Final p95 direct read V1 27.88ms, V2 4.13ms (first run 15.36/1.81ms; timing varies by workload). HTTP 128 concurrent reads + 16 post-publication reads + 16 publications per era, no torn data; modern p95 V1 124.71/V2 109.28ms, legacy 68.06/60.47ms. Same isolated boot/catalog/resources within each test. These are observations, not SLAs or tunnel timings. Prior HTTP rerun term_1796242143193_8 exit0. Durable logs .mssr/runtime/app-runtime-d5-final.log and app-runtime-d54-http-retry.log.

Production read-only audit at 2026-12-02T20:10:00.000Z: V1 4 completed/2 history, V2 1 completed/1 history, both zero issues/pending/candidates. V1 active d26f6cfc655a08c4dd9c022c4336a617fe5035b6eb2052f6ee5f7f7b42747502, V2 769a40c13535033e79a2d01ad0156a846cc47704c2e02a7e73248502eb0363e6 and last-good intact. No actual history moved, no production data writes or compiled-server changes. Source CLI ready; no commitment to autonomous cleanup. No commits/push.
