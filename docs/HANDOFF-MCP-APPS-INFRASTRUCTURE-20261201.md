# MCP Apps infrastructure — 2026-12-01

Status: SOURCE IMPLEMENTED / ISOLATED HTTP PASS / NOT DEPLOYED. Geometry Lab visual implementation deliberately deferred. Canonical owner: bridge-mcp for static UI delivery and remote host integration; blender-mcp for mesh extraction, operation plans, validation and geometry mutation. No Blender session was modified.

## Baseline
Active Bridge 0.6.205, HTTP 3001, boot 258f1422-e2e7-4dcb-9592-9e489cc3cec3, PID 4092; /readyz 200. /status streamable-http-dual-era: modern 2026-07-28 stateless (3439 requests, 0 errors at observation), legacy 2025-era sessionful (23 requests). OpenAI tunnel /readyz 200; active binary tools/tunnel-client/tunnel-client.exe, v0.0.16+5f99daabd4aa4a77049e6d81d54a0d8c18335397. Installed MCP SDKs core/server 2.4.0, node 2.1.2, SDK 1.32.2. The latest stable tunnel release located is v0.0.21 (2026-11-14); MCP core revision already current. Blender legacy adapter is unrelated to MCP protocol version.

## Implemented
- src/mcp-app-resources.ts: bounded immutable-in-practice exact allowlist of versioned ui:// resources, MIME text/html;profile=mcp-app, empty external CSP domains; read-only bridge_mcp_apps_probe with static fixture and explicit structured result. No arbitrary HTML or file serving through this resource surface.
- src/tool-registry.ts: register probe through normal catalog and dispatch.
- src/bridge-server.ts: expose static resources in both protocol eras; preserve session-only private file registry and reject unregistered UI URIs; narrowly opt in structuredContent for the probe.
- scripts/test-mcp-apps-isolated.mjs: registry negative tests, real isolated HTTP tools/list, resources/list/read, tools/call, structuredContent, unknown/private URI rejection and unchanged ordinary result format for modern and legacy.
- No external frontend SDK added yet; no JS iframe handshake, client-side tool calls, editor, render claim or mesh bridge operation implemented.

## Evidence
Trace mssr-20261201224821-5fcadb3f-d1c.
Isolated TypeScript build term_1796165453719_75 exit 0, output .mssr/runtime/mcp-apps-candidate-20261201/dist.
First smoke term_1796165532547_76 rejected missing per-request envelope protocolVersion/clientCapabilities (expected server guard); corrected test fixture, term_1796165553623_77 exit 0 for both 2026-07-28 and 2025-06-18. Three unknown/private URI negatives per era, metadata/HTML/structured result positive, ordinary output preserved.
Official tunnel package staged: .mssr/runtime/mcp-apps-candidate-20261201/tunnel-v0.0.21/tunnel-client-v0.0.21-windows-amd64.zip, SHA-256 2faf80ae62b58485fcef534cd3f78cd8b82e71cb04d14c2a5c73dbb4eb6c575a, matches GitHub releases/latest digest, term_1796165609684_80 exit 0. Not extracted, executed or installed. Current working tree already heavily dirty; exact small patches were made in canonical checkout, not a branch switch. No commit, push, runtime restart, tunnel config or live dist replacement. Full regression suite and production rollout not performed.

## Next gate
1. Coordinate with other Bridge/Blender agents; revalidate source diff/owners, build release candidate, run broader regression suite/catalog docs checks. Do not publish or overwrite unrelated changes.
2. Use supported watchdog and a rollback snapshot for controlled Bridge activation; confirm /readyz, /status, boot ID, live tools/list and resources/read in both eras. Refresh connector catalog if stale; generic tool fallback is not proof that the host sees UI metadata. Call dedicated bridge_mcp_apps_probe from ChatGPT and obtain user-visible render evidence.
3. Treat tunnel upgrade as separate maintenance: verify official release checksums/provenance per release instructions, preserve current executable/config, validate new binary/version and flags, controlled restart/rollback, readback /readyz and actual ChatGPT tool calls. Never expose localhost Blender port or credentials.
4. Future Geometry Lab: use @modelcontextprotocol/ext-apps client, stable versioned UI resources and data-first/render-tool split. Pointer/touch drag, tool-result notifications, explicit state/payload revision, model-context submission and safe preview; no direct arbitrary file or shell access from UI. Blender MCP owns geometry graph and candidate validation. User requested postpone visual editor for now.

## Sources
- https://developers.openai.com/plugins/build/chatgpt-ui
- https://developers.openai.com/plugins/reference
- https://blog.modelcontextprotocol.io/posts/2026-07-28/
- https://github.com/openai/tunnel-client/releases/tag/v0.0.21
- https://github.com/openai/tunnel-client/blob/master/docs/protocol.md
