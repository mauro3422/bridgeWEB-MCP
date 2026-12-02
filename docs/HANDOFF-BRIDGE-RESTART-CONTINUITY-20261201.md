# Bridge startup and restart continuity — 2026-12-01

Status: watchdog policy deployed and verified; MCP Apps rollout remains staged; full power-cycle and ChatGPT-host UI rendering not yet verified. Owner: bridge-mcp. Trace mssr-20261201231422-b46b7562-43a.

## Evidence and cause boundary
- Prior rollout readiness diagnostic term_1796166708669_5 completed exit 0, first ready at 41.333 s; old 200-attempt test prematurely failed.
- Isolated instrumented startup term_1796166968040_6 completed exit 0: 16.19 s to ready; first module-body marker 16.0548 s, main through listen call ~23 ms. Bottleneck is initial module loading/evaluation; exact dependency/filesystem cause not established. Do not attribute to antivirus or MCP Apps without additional profiling.
- Historical tunnel automatic recovery ACK 019decf9-66f1-468b-bf20-cf8976c5ad3e: six failed readiness probes, alive process replaced; root cause unknown. Existing tunnel policy lacked sustained grace unlike Bridge.
- Canonical source tree already heavily dirty. No unrelated file cleanup, build replacement, commit or push.

## Implemented and verified
- scripts/start-bridge-http-watchdog.ps1: shared recovery decision, immediate recovery for exited process; running tunnel requires count threshold AND 90-second continuous readiness failure by default. Reset tunnel failure epoch on ready/restart; include age/grace in recovery evidence. Same policy for HTTP preserves existing defaults.
- scripts/test-bridge-tunnel-readiness-policy.ps1: seven boundary cases, both components use shared policy; PASS.
- scripts/test-mcp-apps-isolated.mjs: monotonic 90s startup budget, bounded 1s readiness probes, distinguish child exit/signal, timeout diagnostics and measured latency.
- scripts/install-bridge-watchdog-task.ps1: current user interactive limited principal, logon trigger, RestartCount=999 at PT1M, execution limit PT0S, IgnoreNew.
- term_1796167127815_7 exit 0: policy seven scenarios; isolated watchdog lifecycle recovered HTTP exit 23 and tunnel fixture exit 1; intentionally failing Node fixture emits MODULE_NOT_FOUND (not production error); recomposed MCP Apps candidate started in 7.977s and both 2026-07-28/2025-06-18 HTTP smoke tests passed.
- Scheduled task "BridgeMCP Watchdog" installed with user consent. term_1796167340723_8 exit 0: supervisor transition 26640 -> 1056; HTTP 21392 and tunnel 14956 unchanged, task Running. Startup duplicate retired ONLY after new watchdog and both ready endpoints readback. Task settings verified. No HTTP/tunnel restart occurred during transition.
- Current live version Bridge 0.6.205; boot 20ed958f-eeb1-4af5-8318-686ae3b68b8b; current MCP modern 2026-07-28; 225 requests, 0 errors at final observation; tunnel ready.
- Previous MCP Apps trace mssr-20261201224821-5fcadb3f-d1c evidence read back from current boot after original 258f1422-e2e7-4dcb-9592-9e489cc3cec3. Historical events accessible, but queried bounded projection did not surface final outcome/verification/persistence; no claim of complete cross-boot workflow restoration. In-memory terminal registry is not guaranteed to survive Bridge restart. Never replay lost mutation blindly.

## Rollback and next gate
Original Startup launcher backup: .mssr/runtime/mcp-apps-rollout-20261201-2309/BridgeMCP-Watchdog.pre-scheduler.cmd; SHA256 23039F98A02830EBE5C962619AAABF9FAF7FD5E0E331ECBEDFFEB7C5680A1A44. To revert, verify and disable/stop ONLY the scheduled watchdog (not service children), restore backed up Startup entry, verify singleton, both endpoints, profile and PIDs. The transfer script in the same runtime folder is evidence, not a repeatable operation without fresh preflight.
- On PC reboot after user login, scheduler starts watchdog; machine powered off/offline or pre-login remains unavailable. Restart-on-failure configuration verified, real OS reboot and scheduler failure-restart not forced.
- Next: profile module load costs and consider import/compile cache only with paired tests; align other isolated transport test budgets using observed readiness data. Full transport and broader regression suite not yet complete. MCP Apps live deployment and tunnel v0.0.21 activation still pending; preserve staged candidate and separate rollout/rollback. No editor visual or Blender changes.
- Cross-restart work: persist versioned handoff, exact trace ID, source/target/hash and last verified gate before restart; after reconnect, read MSSR evidence and actual state/process receipts; uncertain side effects must reconcile, not auto-repeat. Full automatic recovery of terminal jobs and host-side ChatGPT calls remains a separate improvement.
