# D6.4 — trusted dynamic form registry candidate

Owner: Bridge App Runtime. Trace mssr-20261202210337-b57c3bb6-ec2. Date 2026-12-02.
Status: implemented and verified in isolation, not deployed to MCP. Existing D6.3 form and production receipt remain intact.

## Contract and ownership
The operator owns a strict JSON catalog (mauroprime-form-catalog-v1). The local SQLite registry owns the current head, immutable version snapshots and receipt metadata. The renderer reuses D6.2 unchanged. No arbitrary HTML, executable fields, tool names, paths from a form proposal, dispatch or execution authority. The CLI is local operator tooling, not exposed as an MCP write tool.

- catalog.mjs validates UTF-8, bounded bytes, 1–16 unique app/form identities and existing D6.2 typed field constraints; draft revisions forbidden. Canonical object key order and identity-sorted catalog, preserving field/option array order. Canonical SHA256 snapshots. Each initialized registry has its own UUID; changed/recreated forms receive a new generation-bound revision, unchanged forms preserve revision. Returning to a previous definition cannot resurrect a stale proposal.
- registry.mjs uses explicit exclusive initialization and SQLite transactions. Publish requires current expected catalog SHA (CAS); equal normalized catalog is a no-op. Publish and receive use BEGIN IMMEDIATE so current form validation and receipt insert share the write transaction. Read operations open an existing DB read-only. No auto-initialization or fallback on missing/invalid data. Current head/digest/count and immediate predecessor link checked; history() additionally checks full lineage and generation reconstruction. Receipt dedup checks canonical proposal fingerprint and ID; stale form rejected even if formerly received. Receipts store only ID, fingerprint, revision, timestamp, no submitted field values; fingerprint is not anonymization. No action authorized/executed.
- Limits: catalog/snapshot 128 KiB (snapshot overhead may make near-limit drafts too large), 16 forms, 128 versions, 10000 receipts; quotas fail closed, no automatic deletion. SQLite busy timeout 3s, synchronous FULL, foreign keys ON. Initialization failure can leave an unusable file requiring operator review. Hash checks detect mismatches, not a malicious local operator rewriting the DB and hashes. Full historical audit is explicit, not performed by each read. No power-loss durability claim, restore/migration/retention tooling, external authorization adapter, or production service registration.
- author.mjs commands (from repo root, use a dedicated operator-owned candidate DB, not the existing D6.3 receipt database): validate FILE; init DB FILE; publish DB FILE EXPECTED_REVISION; list DB; open DB APP FORM; history DB; export DB [REVISION]. JSON stdout, only init/publish write. To restore old definitions, export old catalog and publish using current SHA, producing new generations rather than reverting history. Never redirect over DB/input.
- catalog.example.json: synthetic print quote, Blender bevel, Neural Lab experiment, no actual project mutations.

## Verification
Final combined suite term_1796245738458_23 exit0:
  node integrations/app-runtime/d6/registry/test-registry.mjs
  node integrations/app-runtime/d6/registry/test-registry-browser.mjs
  node integrations/app-runtime/d6/forms/test-contract.mjs
  node integrations/app-runtime/d6/forms/test-receiver.mjs dist
  node integrations/app-runtime/d6/forms/build.mjs --check
  node integrations/app-runtime/d6/test-library.mjs dist

Registry suite validated strict schemas, UTF-8/size, no-op, unchanged revision, stale/ABA/recreated/cross-registry rejection, cross-process replay, one winner among competing publishers, publish/receive race (stale rejected in final run), seven historical versions, quotas, tamper fail closed, metadata-only DB and CLI. Edge actual browser at 320px used loopback test-only host, three real catalog definitions with the same renderer, explicit preview/confirm, three persisted synthetic receipts, refresh invalidates changed draft and reopen loads new definition. Not a native MCP app test for D6.4. D6.3 compiled form receiver, resource and contract SHA unchanged, production receipt count remains one. Shared resource registry and boot changed externally during Geometry Lab B10-B12 activation (trace mssr-20261202211638-b6acc55f-557); observed boot 916c9ff7-9944-4eec-b94a-d7f70a2b14ef PID20372, 222 tools, both readiness endpoints ready. D6.4 did not restart, alter production data, register tools or commit.

## Next gate — D6.5
Integrate a distinct immutable versioned MCP resource, explicit appId/formId selection, fixed owner-configured registry database, list/open/read and proposal receipt adapter with MSSR persist metadata. Keep D6.3 V1 URI, schemas, receiver and receipt DB intact. Reuse validators, test exact current catalog and stale races, Edge fixture + dual-era HTTP and prior resource regression; guarded activation only with current ownership/boot and CAS. Native ChatGPT acceptance with an explicitly submitted synthetic proposal. Do not expose arbitrary filesystem paths or tool execution. Add operator backup/recovery policy before relying on production registry; verify performance and history limits.
