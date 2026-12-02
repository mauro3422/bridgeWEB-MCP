# D6.2 — typed forms and explicit proposals (isolated)
Owner: bridge-mcp / integrations/app-runtime. Trace mssr-20261202203112-73db8c69-e9a (2026-12-02).

## Contract
- Independent form schema `mauroprime-form-v1` and proposal envelope `mauroprime-form-proposal-v1`. Five fields: text, number, slider, select, checkbox. Strict known properties, unique stable IDs, bounded strings/arrays/UTF-8 bytes, numeric finite range and step, exact selection membership. Required text validated on review; draft can be incomplete.
- Form binds appId, formId and 64-character revision. `validateProposal(raw, expectedForm)` verifies all identity and value fields against the current trusted definition. The expected definition/revision comes from the owner, not the proposal. No execution authority is inferred from a proposal.
- Draft/edit -> review -> explicit confirm -> sending -> accepted or uncertain. Cancel returns to editing; reset restores initial values. Review snapshots are isolated from mutation. Concurrent confirmation and stale revision submission are rejected. Invalidation while sending ignores late completion; does not retract an already posted message. Uncertain delivery permits explicit retry with identical proposal ID and values, or abandonment without pretending delivery was canceled. No automatic retry.
- `renderer.mjs` constructs DOM using textContent, native controls and explicit confirmation; no HTML interpolation, no localStorage. `transport.mjs` requires caller-established host readiness and filters responses by source, JSON-RPC and request ID. Posts only ui/message with a data envelope marked intent=review-proposal, writes=false. Matching host success acknowledges delivery, not agent execution. Receiver must use proposalId to recognize duplicate attempts; persistent deduplication is not implemented. No direct tools/call, filesystem writes, publication or execution.
- Limits: 16 fields; 32 select options; 1200 characters per text field; 32768-byte form/proposal; 24576-byte values. Number/slider finite values bounded to +/-1e9, step >=1e-6. Transport timeout 12s default (350ms in fixture).

## Test commands
From Bridge root:
```powershell
node integrations/app-runtime/d6/forms/test-contract.mjs
node integrations/app-runtime/d6/forms/test-browser.mjs
node integrations/app-runtime/d6/test-library.mjs dist
node integrations/app-runtime/d4/test-mcp-browser.mjs
```
All four passed in terminal term_1796243669594_30 exit 0. Edge at 320px verified actual native controls, blank and invalid input, literal text rendering, review/cancel, no pre-confirm message, wrong-ID timeout, identical retry with different RPC ID, matching host acknowledgement, stale rejection. Contract tests include strict shape, bounds, all five field types, preview isolation, concurrent send, late completion after invalidation, wrong proposal ID, abandonment. Initial browser fixture failed due to iframe readiness race; test guard corrected and full suite rerun. Existing D4/V2 manifest, shell and compiled runtime SHA unchanged, both readiness checks passed; live boot 1c4a9c8c-5c77-4119-9ae8-d0fc717c86b5 unchanged.

## Files
contract.mjs — definition, values, proposal validators and state machine.
renderer.mjs — reusable DOM form.
transport.mjs — bounded message adapter.
fixture.json / fixture.html — synthetic isolated fixture; not an MCP production resource.
test-contract.mjs / test-browser.mjs — deterministic and actual Edge tests.

## Next D6.3
Versioned MCP resource integration: keep existing immutable UI URIs and V2 schema/renderer unchanged; validate a trusted form source, bundle audited module with new resource URI, make host lifecycle/teardown and revision updates explicit, test both protocol eras and actual host acceptance. Confirm receiver deduplication and stale checks before any action adapter. No deployment, no new tool registration, no production manifest changes, no restart, no commits. No live ChatGPT ui/message delivery claim: browser tests use simulated MCP host.

## D6.3 — active backend (2026-12-02)
Supersedes the D6.2 deployment status above. Versioned resource `ui://mauroprime/app-forms/v1.html`, read-only `app_forms_open` and MSSR-routed `app_forms_receive` with persistent metadata-only SQLite deduplication. Final dual-era HTTP and V1/V2 regression term_1796244464585_51 exit0; bundled Edge term_1796244231546_45 exit0; isolated compile term_1796244365280_47 exit0. Guard receipt active, probePassed, 212 tools/9 resources, old resource hashes and descriptors exact, tunnel unchanged. Native host acceptance pending direct connector refresh (210/212); wrapper read works. No production proposal recorded. [Handoff and contract](../../../../docs/HANDOFF-APP-FORMS-D63-20261202.md). Trace mssr-20261202203945-4d1f4cfa-ee6.

## Native ChatGPT host acceptance — 2026-12-02
Direct connector refreshed to 212/212; app_forms_open rendered native form and explicit user ui/message arrived. Routed receiver accepted proposal, identical retry returned duplicate=true with unchanged fingerprint/timestamp. Read-only SQLite verification found exactly one receipt row and only proposal_id/fingerprint/revision/received_at columns. Both readiness endpoints ready. No action authorized/executed, no restart/code change, no raw form values stored in project docs. Native end-to-end gate PASS; D6.3 complete. Next D6.4 trusted versioned dynamic form registry. Acceptance trace mssr-20261202205712-271873d6-b2b.
