# Historical local release record — 2026-11-25

Exact source section from PROJECT_STATE.md before consolidation; historical links retain original location context.

## Current local release (2026-11-25)
Bridge 0.6.205 ACTIVE locally with MSSR `pkg:0.2.162#b3be2576`. HTTP ACK `b2837460-5663-4c28-a4c5-a87f39db7f77` at 19:41:42Z; PID24580, boot `8488691d-533e-40a4-a387-8f075b3409b2`; ports3001/8081 ready. Check/build/docs197, isolated HTTP PASS. No remote publication.

**Context economy:** bootstrap 13,647→9,884 chars; command budget 12k; list_dir 6846→404 bytes. Catalog schema stale, live wrapper works. Evidence: `changelogs/0.6.194.md`, `0.6.198.md`, `0.6.199.md`.

**Task identity/performance:** 0.6.196 explicit keys preserved, historic 455 traces/0 keys not backfilled. 0.6.197 recovery median 26.60→3.55ms; isolated liveness p95 4.44ms, zero stalls. Prior live 0.6.197 had 49 stalls, max1239.46ms, zero client errors, cause unproven; see `changelogs/0.6.196.md` and `0.6.197.md`.

**Parallel extension:** Bambu gen3/246 tests PASS; Blender 72-tool native/headless PASS; scoped Luna inventories 52/124/143, matched search input 90225→64685 (different cache). Native auto-review full-access receipt `term_1795531936338_18`; qualified discovery retry PASS `term_1795533953697_46`. Details/limitations: [handoff](knowledge/operations/codex-scoped-delegation-20261124.md), `docs/CODEX_SCOPED_DELEGATION.md`.

**Luna/host:** native startup cause open. Resources/history0.6.205 active, 20 distinct samples, disk/API match. User limits telemetry to summary/history; next native session reuse and agent coordination. `docs/CODEX_SCOPED_DELEGATION.md`.

**0.6.200 verification:** 269 MSSR dist files match artifact; owner-switch PASS; isolated HTTP `term_1795535591150_68`; regression prefix `term_1795535595830_69`, stale provider-first fixture corrected (read-only negative), tail PASS `term_1795535828074_73`. Handoff section-scoped into 3 modules; health WATCH. Rollback `.mssr/runtime/rollback-0.6.199-20261124`.
