# Stable baseline checklist — 2026-12-02
- [x] D1/D2 data-only panel runtime; D3 CAS publish/rollback; D4 V2 components.
- [x] D5 cold recovery, explicit retention, concurrency tests and live dry audit.
- [x] D6.1 authoring library, D6.2 typed forms, D6.3 native receipt/replay.
- [x] D6.4 registry, D6.5 MCP integration, backup/recovery.
- [x] D6.5 native display/interaction user-confirmed; connector 226/226.
- [x] Final 11-entrypoint suite term_1796250606311_7 exit0.
- [x] Backup verification, read-only receipt count, active manifest audits; no production quarantine.
- [ ] Native V2 explicit user submission and receipt/replay (deferred until real use; do not fabricate).
- [ ] Coordinated Git integration/publication (shared transport, registry, manifest dependencies; see handoff).
- [ ] Full repo release test gate on coherent staged candidate; direct remote ref readback after authorized push.
- [ ] Review ignored stage evidence and archive superseded compile-only folders, after checking references and owner; keep active backups and rollback receipts.
- [ ] Optional features only on demand, no speculative build.

For any change: project_context_load → structured MSSR bootstrap → minimal change → generation --check, npm run check, isolated npm run build -- --outDir <new isolated dir>, focused suite and dual-era regressions; Edge fixture if UI changes; old resource/tool descriptor parity; guarded rollout only after current boot/CAS and owner checks; native acceptance if affected; persist docs and close trace. No blanket git add/clean/reset. Do not run live mutation tests in production.

Final suite command from repo root (with verified current dist):
```sh
node integrations/app-runtime/d6/registry/build-v2.mjs --check
node integrations/app-runtime/d6/forms/build.mjs --check
node integrations/app-runtime/d6/test-library.mjs dist
node integrations/app-runtime/d6/forms/test-contract.mjs
node integrations/app-runtime/d6/forms/test-receiver.mjs dist
node integrations/app-runtime/d6/registry/test-registry.mjs
node integrations/app-runtime/d6/registry/test-backup.mjs
node scripts/test-app-forms-v2-isolated.mjs dist
node scripts/test-app-forms-isolated.mjs dist
node scripts/test-app-runtime-v2-isolated.mjs dist
node scripts/test-app-runtime-isolated.mjs dist
```
Earlier D5/D6.5 suites and reproducible operator commands in existing handoffs.
