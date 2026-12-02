# B9 topology transactions — proposed contract and verified first gate
B8 accepted baseline remains immutable. Owner Blender MCP; Bridge coordinates immutable snapshots, proposals and explicit approval. See GEOMETRY-TRANSACTION-CONTRACT.md.
## V1 target (not yet registered)
A separate topology proposal schema, never reuse geometry-workspace-draft-v1 for connectivity changes. Pin source blend SHA, snapshot SHA/ID, revision, object, operation, exact selected element IDs, proposed boundary policy, and canonical proposal SHA. First supported operation to qualify: delete one face, retain vertices/edges, explicitly allow its new boundary; no mixed coordinate moves. Reject stale IDs, duplicate IDs, protected boundaries, incomplete mesh, unsupported attributes/dependencies and unsupported operation. No source overwrite; prepare new candidate, verify all surviving coordinate and oriented connectivity invariants, expected boundary and unrelated inventory, cold reopen. Publish receipt with source/candidate/snapshot SHA and new revision; old IDs not reusable. Preview new candidate; distinct explicit approval binds exact proposal/base/candidate before any production promotion. Do not claim manifold/printability when a hole is intentionally created. X in B8 remains TOPOLOGY_REQUEST_ONLY.
## Evidence
Owner tests/test-geometry-lab-b9.mjs exit0 term_1796236300166_16. Owner receipt D:/Dev/blender-mcp/.mssr/runtime/geometry-lab-b9-FieyjQ/receipt.json SHA256 503453da5640901f6d7540d272bb677958af300404fc7c057acaca22e18c7281. This is a synthetic fixture experiment, not generalized topology validator.
| Fixture | Snapshot ID | V/E/F | Locked |
|---|---|---|---|
| CubeGrid | 190bd4a2d940add8fe91e8501f4cc071b1ee54412caf5e27b9de9076bf65100b | 56/108/54 | 0 |
| Sphere | d8e44ef51bd9d36064294b95edbc41ca74dcab22e5fc6f00f715d700f3c4838e | 114/240/128 | 0 |
| Torus | e1d6bc0b51a6e01fc95f6426fe7e5f708f5b8fb946ce4749e398e08e5baaaea5 | 192/384/192 | 0 |
| CubeGrid-delete-face | 1f577be547fc875ade2565309f98020fb8c967655094155a1aeed8024641d539 | 56/108/53 | 4 |
All imported immutable; cube opened via actual MCP. No new UI, restart, release or source mutation. Next gate implement and test general SHA-pinned owner candidate (including partial-region/locked/stale snapshot rejection, attribute and inventory preservation), then Bridge proposal persistence, explicit preview/approval integration. Edge/vertex delete, dissolve, merge and fill are subsequent contracts.
