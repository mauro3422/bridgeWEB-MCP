# B9.3 perspective and spatial cues — ACTIVE
Trace: mssr-20261202194859-90bd16cd-5d0

User reported apparent concavity in B9.2; B9.3 introduces perspective orbit, signed lighting, depth-aware grid, top Z convention (+Y up), projection button/Numpad5, signed mouse rotation and Shift precision. B9.2 live artifacts backed up in .mssr/runtime/geometry-workspace-b93-rollout-20261202/backup. Four-file overlay only; no Blender mutation.

Evidence: check/build and B3–B8 actual Edge regressions exit0 (term_1796241805278_21); mouse R 90.000011976°, Shift 9.000001198°, scale 1.49999986. Prior render-only tests: 168 perspective views, 688128 pixel comparisons zero errors; 144 browser views p95 14ms. Dual-era MCP Apps isolated HTTP PASS against exact overlay, HTML SHA256 a459fc53e2d8fea439dbed300794056c3465f5a018049fe6e7b9ff0f14b018be. Z convention tests versioned; rotation pointer target now inside canvas.

Activation receipt: .mssr/runtime/geometry-workspace-b93-rollout-20261202/activation-result.json; active, probePassed true, ACK b7190e78-81f9-40f8-9156-86d8fe2380aa; PID 25584, boot 1c4a9c8c-5c77-4119-9ae8-d0fc717c86b5; tunnel PID 14788 retained. Activated 2026-12-02T20:05:32.9667809Z. User refreshed connector and accepted the cube visually on 2026-12-02; see B93-STABILITY-CONTRACT.md and B93/manifest.json. Dense mesh acceptance remains unverified; no commit or push. No claim of complete Blender parity.
