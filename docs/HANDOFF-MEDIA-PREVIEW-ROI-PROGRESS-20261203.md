# Handoff — IMG MCP: recortes derivados y progreso sin interrumpir revisión
03/12/2026. Owner: Bridge Media Viewer (stable 1.0.0 / V14). Requested by Mauro during Los Tíos FC review. This is a proposed implementation contract, not shipped behavior.

## Reproduction
Original full reference + Blender top render were presented; while Mauro was zooming/annotating, the agent presented four detail crops and the viewer changed unexpectedly. Preserve original view and its interaction state. Evidence in Auro-3D/pedidos/los-tios-fc/referencias/diseno-01/blender/qa-v14: V14E-top-review-20261203.png, ref-aguila-balon-cola-20261203.png, V14E-aguila-balon-cola-20261203.png, ref-parte-inferior-20261203.png, V14E-parte-inferior-20261203.png. Reference is diseno-01-escudo-recortado.png in parent design folder. Existing crops are real source pixels, not generated art.

## Desired workflow
1. Capture and persist originals; show the initial gallery immediately with stable image IDs and source hashes.
2. If an actual crop/analysis job starts, show compact header status "Capturas listas · preparando recortes…" with indeterminate spinner (no fake percentage). Original images stay navigable; pan, zoom and annotation remain enabled.
3. Derive non-destructive ROIs with source ID/hash, original pixel bounds, output size/hash, transform, purpose and job ID. Label crop vs original. Preserve aspect ratio, never disguise crop as original.
4. On completion, append a comparison group or display "Comparación lista" with explicit open action; never force selection, reset zoom/pan or overwrite annotations. Coordinate transforms map pins back to source; reject stale hash.
5. Completion/error/cancel are real job states; out-of-order updates must not overwrite newer jobs. Errors preserve old gallery and allow retry. If host cannot mutate an existing panel across calls, deliver a separate explicitly labeled comparison without pretending persistent loading or replacing the active view.
6. Existing portable sessions, shared zoom/pan, comparison/wipe and image-local annotations remain intact. Immutable UI resource/version rules; no change to stable V14 URI contents.

## Acceptance
- Open 2 originals, zoom/pan and annotate image A; start crop job; original selection and all state remain.
- Loading visible only while actual job pending, completion appends or offers opening; no unsolicited focus.
- Compare crop to original, roundtrip annotation coordinates, preserve original hashes, cancel/failed/stale/concurrent jobs.
- Host lifecycle capability probe, standalone tests and real ChatGPT Web review. New resource version, regression suite and isolated rollout, do not modify unrelated Geometry or Blender tooling.
- Handoff only: no UI changes shipped by this task.
