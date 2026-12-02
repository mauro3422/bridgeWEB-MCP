# B9.3 stability checklist — 2026-12-02
Trace mssr-20261202201818-48049e56-6b5. Human cube visual acceptance: confirmed in ChatGPT. B9.3 active and unchanged. Contract B93-STABILITY-CONTRACT.md; archive B93/manifest.json.

- [x] 22 archived artifacts, B8 and B1 integrity, seven compiled modules and exact resource parity.
- [x] TypeScript isolated check/build.
- [x] 816 ortho / 168 perspective views, zero classification errors; 688128 perspective pixel comparisons, zero discrepancies.
- [x] Marker clipping, exact front pick, X-ray, signed illumination and perspective axis math.
- [x] Existing real owner fixture SHA pinned with source .blend SHA; structural/draft idempotency, five negative cases.
- [x] Actual local Edge 144 orbit frames, min contrast 20, p95 16.4ms; projection toggle, Numpad5, four A/B captures.
- [x] B3–B8 browser regressions, mouse rotation/precision, selection, protection, message/draft, responsive and fullscreen.
- [x] MCP isolated HTTP dual-era PASS (2026-07-28 / 2025-06-18), live geometry bytes unchanged.
- [x] MSSR module indexed and retrieved with structured intent.
- [ ] Fresh Blender headless extraction: default full gate exited 1 on 60s Blender startup timeout, no stdout/stderr. No evidence of geometry defect; do not change owner or timeout without diagnosis. Replay command exited 0 with replayPassed:true, freshOwnerExtraction:false, ok:false. Not a full gate pass.
- [ ] Dense/nonplanar geometry and additional perspective modal coverage, independent future qualification.

Evidence: term_1796242782602_19 default gate; .mssr/runtime/geometry-workspace-b93-stable-20261202.log. term_1796242934280_22 replay; .mssr/runtime/geometry-workspace-b93-replay-20261202.log; stage .mssr/runtime/b93-stability-5ZW8t7. Default gate: node scripts/test-geometry-workspace-b93-stable.mjs. Replay diagnostic: same command --replay-owner-fixture. Both ready endpoints and same boot 1c4a9c8c-5c77-4119-9ae8-d0fc717c86b5 observed; no restart, no commit/push. Next: diagnose headless owner startup, then B10 single-face topology owner candidate under separate contract. No change to live renderer or original Blender model.
