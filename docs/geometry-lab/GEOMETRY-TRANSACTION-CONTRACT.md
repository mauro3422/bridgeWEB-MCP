# Geometry Lab — contrato de transacciones (diseño v1)
Estado: diseño aprobado como dirección de trabajo; implementación de almacenamiento/transacciones y adaptador Blender pendientes. Base visual B1 congelada en B1/. Owner: bridge-mcp para UI, transporte, almacenamiento de propuestas/recibos; blender-mcp para extracción, operaciones, validación de malla y escritura real; proyecto consumidor para archivos de producto.

## Invariante
B1 es la referencia de apariencia e interacción, no una restricción al formato futuro. No sobrescribir B1. Versionar nuevas vistas y comparar capturas en dimensiones/cámara equivalentes. La demostración del chat y el recurso MCP son artefactos diferentes: chat-preview.html solo orbita, zoom, selección y profundidad; viewport.mcp.html tiene edición XZ, validación y envío. El usuario confirmó que no editó la demostración 3D. La edición 3D fue una prueba Edge automatizada; la edición 2D anterior sí fue una interacción del usuario.

## Unidad de intercambio
Una transacción opera sobre una revisión identificada de un modelo, componente o región, no sobre una captura ni un índice efímero aislado. Un snapshot debe incluir:
- ownerProject, provider, assetId, objectId, meshRevision/hash, coordinateSpace, units, objectTransform y schemaVersion.
- selectionMode, regionId, stableVertexIds, edges, oriented face loops, boundary constraints (locked/welded/mirror/seam); vecindad necesaria, atributos y materiales aplicables. Si los IDs son estables solo dentro de una revisión, declararlo y rechazar reutilización sobre otra.
- camera/view settings, screenshots with SHA-256 and provenance, diagnostics with validator identity/version, bounds and limitations. Exact 3D coordinates are authoritative; image is evidence/communication.
- Transport bounded, no arbitrary filesystem path/URL from UI. Large data stored as opaque artifact IDs and scoped reads/chunks; return only selected region where possible. Real model files and copies use owner-approved targets, hashes, and existing Bridge file ingest/export ownership gates. Initial format canonical JSON mesh/region; glTF/GLB for viewing, BLEND for Blender-native editable artifact, STL/3MF only for appropriate manufacturing workflow. Format conversions never silently replace topology or attributes.

## Transaction lifecycle
OPEN -> DRAFT -> VALIDATED -> PREVIEWED -> APPROVED -> APPLIED -> VERIFIED -> COMMITTED.
Alternative: REJECTED, CONFLICT, CANCELLED, ROLLED_BACK, RECOVERY_REQUIRED.
- OPEN: immutable snapshot + transactionId, baseRevision and source hashes, explicit scope. New source revision conflicts with old proposals.
- DRAFT: ordered typed operations (move vertices first; later edge split, extrusion, topology replacement, create/combine parts), stable operation IDs, author human/agent/provider, undo/redo local. Human and agent proposals have parent revision and operation IDs; no hidden mutation of source.
- VALIDATED: provider-independent structural checks; provider geometry checks (connectivity, orientation, degeneracy, intersections, boundary continuity, manifoldness as relevant, transforms, modifier evaluation, tolerances) separately. Validation result binds exact proposal hash, no claim of validation beyond actual checks.
- PREVIEWED: before/after overlay and rendered capture, proposed coordinates, selected elements and metrics. User can reopen the same transaction, edit again or discard; a change invalidates old approval/validation. No Blender write.
- APPROVED: explicit approval of transactionId + exact base/proposal hashes + target/effect. Invalid or stale proposals cannot be applied. Approval is not transferable to unrelated operations.
- APPLIED: Blender owner tool creates a separate candidate artifact or uses an explicitly authorized scene edit; idempotency key, durable intent and result receipts. Never silently overwrite original or apply twice after disconnect.
- VERIFIED: inspect actual artifact/scene in owner provider, compare geometry/hashes to planned result, preserve evidence and rollback. COMMITTED: record immutable result reference and promote consumer pointer only after verification. Do not conflate application with persistence or project acceptance.
- RESTART: recover journal by ID, reconcile actual provider state and artifact; incomplete effects stay RECOVERY_REQUIRED. No arbitrary replay.

## Assembly / collaboration
Model comprises components with independent IDs, coordinate frames, transform and revisions; compose a scene/assembly through references to committed parts. Each edit targets an explicit model, part, or region. Agent-generated candidates may be opened next to human edits, with selectable comparison and annotations. Same core can display slicer layer/toolpath regions read-only with domain-specific provider validators, never assume the mesh validator proves extrusion or printer safety. Printing and other side effects need separate explicit operations.

## Catalog and UI evolution
Runtime discovery currently uses bridge_connector_catalog_compare, bridge_tool_schema and bridge_tool_query (read-only fallback). These cannot make an absent direct MCP Apps tool render or bypass host tool metadata, and are not generic write dispatchers. Official ChatGPT documentation requires Refresh of plugin metadata after descriptor changes. MCP list_changed notification support is client/transport dependent; stateless connection cannot assume unsolicited notifications. No supported ChatGPT refresh API was located in current tooling/docs. Do not restart the server merely to refresh the host.

Design one stable workspace UI descriptor (future geometry_workspace_open, exact schema to review) with bounded typed artifact/transaction ID inputs and a stable set of reviewed read/validate/stage/commit tools. Load regions, models, cameras and capabilities as versioned data, not new tool registrations for each model/part. Keep application schema/version compatibility explicit; avoid arbitrary server-side code, paths or hidden mutation via generic dispatch. For UI changes use versioned resources and explicit release verification; host metadata refresh may still be required if resource URI, schemas or annotations change. Existing geometry_viewport_open and B1 remain untouched. Do not claim automatic host refresh until demonstrated.

## Acceptance sequence
1. Preserve B1 exact resource and visual reference + manifest/hash. Done in current slice.
2. Certify direct geometry_viewport_open in actual ChatGPT, user camera/vertex interactions (separate from Edge fixture), image+data delivery. Current blocker: host catalog 201/202; missing geometry_viewport_open.
3. Implement bounded synthetic persistent transaction store, schema tests for stale revision, locked boundary, invalid geometry, duplicate commit/restart, and image/data pairing.
4. Read-only extraction of a real Blender mesh/region from exact authorized workspace, stable IDs and transform, compare preview against Blender; no writes.
5. Plan/apply a candidate on a copy or authorized target, verify independently and persist receipt, then promote. Test rollback, concurrent changes and re-open.
6. Compose multiple parts; expand provider-agnostic viewer and Bambu layer/path inspection without weakening domain-specific checks.

References: https://developers.openai.com/plugins/deploy/connect-chatgpt ; https://developers.openai.com/plugins/build/app-quickstart ; https://ts.sdk.modelcontextprotocol.io/v2/servers/notifications .
