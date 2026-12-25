# Bridge project state

## HTTP readiness and MSSR ingest activation — 2026-12-21
Bridge 0.6.217 is active on local `bridge-local-http`; Git publication remains pending. The prior incident boot `817a7027-4af5-4b4e-94e6-eaee745a1018` (HTTP PID 20136) was replaced at 94 seconds by the old fixed 90-second grace (ACK `4caf3dd2-b396-4d16-bee8-33fd1414b714`) while HDD contention delayed real startup to roughly 86–99 seconds. The active watchdog task PID 1496 loaded the updated script and adopted HTTP plus tunnel PID 16788 without interrupting them. Explicit HTTP restart ACK `2cf6ef69-2241-42b5-b8af-990777396d92` replaced HTTP with PID 23364, boot `b2510ab6-3893-4b5d-8570-ac770e7d839e`; `storage-ready` was logged at 1,830 ms uptime, both 3001 and 8081 reported ready, and tunnel PID 16788 stayed unchanged. Active behavior: 180-second startup grace before first readiness, 90-second alive-process grace after readiness, immediate replacement after process exit, in-memory validated MSSR ingest token (rotation requires HTTP restart), and duplicate detection limited to real `-File`/`&`/`.` watchdog invocations. Verified with `npm run check`, build, regression/policy suites, MSSR HTTP telemetry, v060 tools, lifecycle and dry-run tests. Structural `D:` HDD pressure (~94% used; SQLite >1 GiB) remains pending backup and approval; no logs or DB were deleted or rotated.

## Current local release (2026-11-25)
Local integration candidate 2026-12-09: 0.6.209; isolated check/build + 14 focused suites passed; 264-tool catalog regenerated. Context health WATCH (48 active, 0 REVIEW). Six additional regression suites wired into npm gate and passed; provider schema parity 21+6 passed. Full suite and activation pending. Live HTTP observed ready PID12344, boot e2ea085a-418e-4a13-a0f4-f917ea3e60c1; no restart/push. See changelogs/0.6.209.md.
**Local runtime/source 0.6.209 (2026-12-04 local), scoped G-Code Workspace V3 — G01 MVP accepted.** HTTP boot `cadda073-972b-46b1-bf3d-4c894e6ba43a` PID28492, 228 tools/16 resources, tunnel14788 unchanged, both ready at activation. ACK `0981a768-9892-4175-bfa4-9f76a7f2401a`, receipt SHA `b64da64203fa973833d2d8385a6e868a84b5f6dbf3a2c7bc84d88409e319b09a`. Five compiled files scoped,157 unchanged; all prior 15 resource bytes exact. Bambu provider 115 tools, source current. Connector refreshed; native V3 open returned real enriched snapshot and user accepted initial visual appearance. Full native interaction coverage and physical validation not claimed. [Roadmap](../docs/GCODE-WORKSPACE-ROADMAP.md): next G02 ordered motion/replay and reproducible capture, then G03/G04. [Handoff](../docs/HANDOFF-GCODE-WORKSPACE-G01-20261203.md), [release notes](../changelogs/0.6.209.md). Last formally published baseline 0.6.206; 0.6.207–209 local only. No restart or printer action for documentation closure. Trace `mssr-20261204041255-0e57c3e5-339`.

## Previous local release and recovery (2026-11-14)
**Source:** Bridge 0.6.192 is published at `origin/main` commit `fe2666f5963e805c863a01378ef2d036b34c0522`. It adds a one-time migration refresh for legacy Project Health snapshots missing `referenceCandidates`.
**Runtime:** HTTP-only restart acknowledged by watchdog PID `19504` (request `93e13e41-f439-44cc-bf26-4ee05685f2d0`). Bridge 0.6.192 PID `38780`, boot `822ea8d2-6181-4575-bf50-df9e0d9ce8fd`, is ready; 0 stalls, 38 ms maximum lag and 0 HTTP client errors. `/readyz` passed on 3001 and 8081. Tunnel PID `19000` remained unchanged.
**Adoption verified:** `/api/mssr/project-health` has snapshot `2026-11-14T14:33:42.196Z`, 54 projects and candidate arrays for all 54; the largest candidate list is capped at 12 with path, priority and reasons. A fresh `/api/dashboard/snapshot` carried that data, including 24 findings for `elemental-frontier` with codes, targets and recommendations. `/dashboard` returned 200 with the expandable Project Health detail renderer. Policy remains `watchesNotify=false`, `reviewsNotify=true`; operational-notice regression confirms WATCH silence and REVIEW delivery. Direct browser inspection was unavailable because CUA could not initialize its kernel assets; endpoint payload, served renderer, and UX tests passed.

## Other open work
- Resolve a safe Codex-local MSSR reload; investigate historical 0.6.188 stalls/client errors and per-probe tunnel readiness; profile an isolated SQLite snapshot; finish the authorized generic-MIME import/hash/no-overwrite check; refresh ChatGPT Web catalog; review 10 reference candidates (4 medium, 6 low). Historical `traceId=null` is reproduced; ambiguous writes remain blocked.

## Current MSSR learning state
Jev and semantic-experience proposals remain shadow evidence: they do not become training truth, change routing, or rewrite project authorities. Reliability evaluation still needs independent owner-labeled holdouts and separate retrieval, selection, exact-fetch, abstention and synthesis measurements.

## Project knowledge migration
Bridge project control is canonical under `.mssr/`. The September migration snapshot is preserved in `docs/archive/`; use current Project Context Health instead of archived module counts.

## Bambu lifecycle candidate 0.6.203 (2026-11-24)
Candidate 0.6.203: source freshness covers sibling bambu_*.py modules; selective replacement defers when asynchronous LAN worker state is unknown or active. Check/build and isolated Bambu proxy fixture passed (term_1795561946386_43). Bambu MCP generation 7 reloaded; provider source status current, zero local LAN workers observed. Bridge 0.6.203 active PID25300 boot 68f09a5d-c15d-4dcc-8223-7714a9bab7a5; watchdog ACK 8cfe84dc-76cc-4149-8cbc-6b1be4635449; ready and tunnel 200. Isolated HTTP PASS term_1795562244777_47; Bambu source current after restart. No print receipt or authorization changed. See changelogs/0.6.203.md and docs/HANDOFF-BAMBU-MCP-SELECTIVE-RECONNECT-2026-11-12.md.

## Native reuse checkpoint (2026-11-25)
P1 opt-in native batches verified MSSR/direct Blender/Bambu; same-task continuity and clean cross-process MSSR recovery, fixed read-only contracts, workspace-write/auto_review; Blender 2x6/6, Bambu 2x7/7 unchanged sources. Cross-process prepare/resume exact owner/task/prefix/usage, single-use claims; real Luna term_1795644601141_19 / term_1795644619623_20 exit0. Windows UUID cancel-file/owned cleanup/crash fail-closed. P4 policy v2 reserve1GiB (user), tentative640MiB/job, max2, commit<85%, existing snapshot<=360s and immediate free bound. Real Luna term_1795646477891_23, 79 samples peak tree WS455.85MiB/private258.83MiB, MSSR WS109.89MiB/private111.98MiB; two verified turns, clean slot retirement. Evidence `.mssr/runtime/native-queue-calibration-20261125/` summary SHA9f47d18a, receipt SHAe880819b. Queue wait0..120s high/normal/low max16, owner/task dedup; E2E actual Windows fixture processes/simulated Codex+resources. Receipt-bound slot reconciliation: durable terminal proof, explicit `codex-native-reconcile.mjs --cwd --run-id --receipt [--apply]`; 11 suites PASS term_1795647316160_28. P2 cross-owner dependencies opt-in `--native-reuse-dependencies`: 1..4 completed MSSR receipts, exact consumer manifest and producer owner/manifest/receipt hashes, verified gate/ledger/cleanup, before inventory/reservation/launch and postflight. 11 suites PASS term_1795664548831_30. Typed handoff opt-in `--native-reuse-project-results`, dependency v2 exact name/kind bindings, bounded projection from final reconciled MCP action. 11 suites PASS term_1795714285899_31. Real sequential producer/consumer term_1795714316056_32/term_1795714379679_33 exit0, four verified turns, two typed bindings, clean retirement; receipts `.mssr/runtime/native-typed-handoff-20261126/` SHAfe97460c/08128f5e. Finite sequential dispatch `scripts/codex-native-dispatch.mjs` max4 explicit DAG jobs with typed input refs, existing launcher admission/projection, exclusive claims, pinned receipts, no retry. 11 suites PASS term_1795742202805_35 / term_1795742237529_37; three-owner/six-turn simulated Codex Windows E2E with fan-in, dry-run, cycle/missing/defer/replay negatives. Actual automatic dispatch PASS term_1795746404519_45 exit0: two isolated owners, four verified real Luna turns, two automatically resolved typed bindings, clean retirement/no owned processes. Graph receipt SHA09ead4dd under `.mssr/runtime/native-dispatch-real-20261126/`; both readyz. Zero live slots, 0.6.205 ready. Details `docs/CODEX_SCOPED_DELEGATION.md`. Next bounded concurrent DAG scheduling, dispatcher-level cancellation/crash/drift regressions; generic artifacts pending. Real queue promotion/parallel subject to resources. Abrupt pre-proof launcher death, stale mutex/orphans, real cancellation, startup/exit1 and shared-tree publication review open. No age/PID-only reclaim, automatic ambiguous retry, default change, new telemetry or release. P0 closed; P2/P3/P4 partial.

## Godot Editor Sync Guard — live activation 2026-12-01
2026-12-01: parche local activo sobre Bridge 0.6.205, compilación aislada produjo exactamente un archivo cambiado (dist/tools/godot-tools.js), test-godot-tools.mjs PASS; rollback .mssr/runtime/godot-sync-rollback-20261201/godot-tools.js. Watchdog ACK ab27d9c9-aa1a-4224-8ae2-f9710b9a2481 restart-http 18:43:45Z. Notice de recuperación real mx51pnzo-lnxnjzi2 y advertencia divergente mx51r44a-qiskvxz2 registrados; godot_mcp_action rechazó escritura sin ejecutar durante conflicto. Fixture restaurado y cerrado, SandToSingularity conectado limpio. Entrega contextual: notices de fixture quedaron en historial (scope distinto); bloqueo directo sí retornado al agente. Sin publicación ni cambio de versión de paquete. Contexto/autoridad de proyecto sin cambio; estado actualizado.

Evidence and rollback: docs/GODOT_EDITOR_SYNC_GUARD.md.

## Bridge continuity / MCP Apps — 2026-12-01
Live 0.6.205 remains ready; scheduled watchdog supervised by Windows (recovery grace deployed). Combined five-file candidate PASS receipt recovery across independent boots, dual-era MCP Apps, private resource isolation, capacity, framing and isolated HTTP. Staged `.mssr/runtime/bridge-continuity-release-20261201`; tunnel 0.0.21 installed side-by-side, doctor PASS, old binary still active. HTTP activation blocked by live Auro Neural Lab terminal; reconcile owner and full release gate before restart. Receipt retention/discovery, interactive reattachment, actual host UI rendering and full reboot QA remain open. Evidence/rollback: [continuity release handoff](../docs/HANDOFF-BRIDGE-CONTINUITY-RELEASE-20261201.md). Trace mssr-20261201232543-4a3ddc9b-166.

## Bridge continuity activation — 2026-12-01 23:40:55 UTC
Combined five-file candidate ACTIVE, Bridge 0.6.205 PID19504 boot 8ce4feb0-77b5-4b1e-b18b-e3cea68678a0, watchdog ACK 56251593-2fd6-4e91-8797-55747b1988e8. Both endpoints ready, tunnel PID14956 unchanged. Runtime catalog 198; live probe PASS via wrapper, live completed work receipt term_1796168514142_1 verified on disk. Connector recovered after HTTP restart. Host dedicated UI discovery/render, tunnel upgrade and full reboot QA remain pending. Pre-restart job identities and rollback preserved; no old job replay. [Handoff](../docs/HANDOFF-BRIDGE-CONTINUITY-RELEASE-20261201.md). Trace mssr-20261201233834-54efaf03-50f.

## OpenAI tunnel activation — 2026-12-01
Tunnel-client 0.0.21 ACTIVE PID14788, watchdog4896 enabled/Running, original binary retained, HTTP PID19504 boot unchanged. ACK 67c6e114-5792-4742-8db9-54fbe8ef4afd. ChatGPT connection recovered; host catalog still 197/198 (probe absent); refresh connection in ChatGPT Plugins and start new conversation before UI certification. Scheduler action update cleared enabled flag; corrected and read back. Rollback/evidence in continuity release handoff. Trace mssr-20261201235118-49304af7-2a3.

## Geometry and watchdog historical checkpoints (2026-12-02)

See [archived live checkpoints](../docs/history/mssr-checkpoints/bridge-geometry-live-checkpoints-20261202.md). Exact historical sections retained; current release and active contracts remain authoritative.

## Preview IMG B3 / V14 rollout checkpoint — 2026-12-02
**Media Viewer 1.0.0 stable — ACTIVE/CLOSED** (user approved V14 overall). One active resource `ui://mauroprime/media-viewer/v14.html`, approved HTML SHA unchanged `4534592594ffe22a3fd204842b33d061f5a3514710e2262fad6ffdcc6d8a0722`; V1–V13 retired and ZIP-archived with per-file hashes, old chats may not resolve old URIs. Full regression `term_1796239016834_6` exit0, exact stage `term_1796240940670_8` exit0 both MCP eras. New stable manifest/build --check/test-stable. Generated module 491093→56073 bytes. Scoped stage 137/139 unchanged, all remaining resources/tools identical. Watchdog ACK `e2ec67cb-28f5-4c76-b8ef-b0f88e9eb7fc`, boot `03569c29-1302-4db3-82ed-69facda6a286` PID15504, tunnel14788 unchanged, both ready, receipt probePassed, task removed, exact rollback retained. Individual host subcases not separately attested. [Stable handoff](../docs/HANDOFF-MEDIA-VIEWER-STABLE-1-20261202.md). Trace `mssr-20261202191444-78f3e875-6d5`. No commits/publication or Geometry/Blender/D5 mutation.

## App Runtime D5.3/D5.4 — 2026-12-02
Historical milestone; superseded by the stable baseline below. Exact original in [state archive](../docs/APP-RUNTIME-STATE-HISTORY-20261202.md); selectable evidence: `bridge-app-runtime-retention-load`.

## App Runtime D6.1 — 2026-12-02
Historical milestone; superseded by the stable baseline below. Exact original in [state archive](../docs/APP-RUNTIME-STATE-HISTORY-20261202.md); archived checkpoint: [bridge-app-runtime-component-authoring](../docs/history/mssr-checkpoints/bridge-app-runtime-component-authoring.md).

## App Runtime D6.2 — 2026-12-02
Historical milestone; superseded by the stable baseline below. Exact original in [state archive](../docs/APP-RUNTIME-STATE-HISTORY-20261202.md); archived checkpoint: [bridge-app-runtime-typed-forms](../docs/history/mssr-checkpoints/bridge-app-runtime-typed-forms.md).

## App Runtime D6.3 — 2026-12-02
Historical milestone; superseded by the stable baseline below. Exact original in [state archive](../docs/APP-RUNTIME-STATE-HISTORY-20261202.md); [archived V1 evidence](../docs/history/mssr-checkpoints/bridge-app-runtime-form-integration.md).

## App Runtime D6.4 — 2026-12-02
Historical milestone; superseded by the stable baseline below. Exact original in [state archive](../docs/APP-RUNTIME-STATE-HISTORY-20261202.md); archived checkpoint: [bridge-app-runtime-dynamic-form-registry](../docs/history/mssr-checkpoints/bridge-app-runtime-dynamic-form-registry.md).

## App Runtime D6.5 — 2026-12-02
Historical milestone; superseded by the stable baseline below. Exact original in [state archive](../docs/APP-RUNTIME-STATE-HISTORY-20261202.md); selectable evidence: `bridge-app-runtime-dynamic-form-deployment`.

## App Runtime stable baseline — 2026-12-02
**D1–D6.5 active / CLOSED for current scope by user; no speculative feature work.** Native V2 form display/interaction accepted, connector 226/226, actual V2 submission/replay deferred (DB0, D6.3 DB1 actual receipt verified). Final 11-entrypoint suite `term_1796250606311_7` exit0, backup verified, V1/V2 retention audit zero issues/pending/candidates, both ready. [Stable contract](../integrations/app-runtime/REGRESSION-CONTRACT.md), [checklist](../integrations/app-runtime/CHECKLIST-STABLE.md), [roadmap](../integrations/app-runtime/ROADMAP.md), [handoff/Git plan](../docs/HANDOFF-APP-RUNTIME-STABLE-20261202.md), indexed `bridge-app-runtime-stable-baseline`. Git pre-doc baseline 55 tracked modified/301 untracked/0 staged, 92 app-owned paths; shared registry/transport/media/geometry requires coordinated dependency-aware release. Detached Blender audit worktree one dirty file identical to main; preserve until owner review. No commit/push/deletion/restart. Trace `mssr-20261202222916-0fca3600-326`.

## Bridge Git consolidation checkpoint — 2026-12-02
**0.6.206 published, activated and verified.** Qualified source `49e733f9c9b891228b21048efe993ed4d6ff1605`, 373 paths, full83/83 regressions, 227 tools/13 resources. Duplicate audit worktree retired with archive; only canonical worktree remains. Guarded HTTP activation ACK `7da5e4b7-397b-4127-abcc-cfd695184ce1`, new boot `d3eab736-5669-4c22-8a2d-d3bbb3658c6b`, both ready, same tunnel, connector227/227. Rollback preserved, no new feature work; native domain submission/save QA deferred on demand. [Handoff](../docs/HANDOFF-BRIDGE-CONSOLIDATION-20261202.md); indexed `bridge-consolidation-checkpoint-20261202`. Trace `mssr-20261203014758-3479ad0b-e2f`.

## QuietDesk capture-view candidate — 2026-12-05
See `docs/HANDOFF-QUIETDESK-CAPTURE-VIEW-20261205.md`; archived checkpoint [bridge-quietdesk-auto-capture-candidate-20261205](../docs/history/mssr-checkpoints/bridge-quietdesk-auto-capture-candidate-20261205.md). Compile, focal tests and actual candidate capture+attach+release passed. Active dist still lacks `quietdesk_capture_view`; prior explicit release and cooperative tools remain active. Activation/release gates pending. No restart, commit or publication in this documentation checkpoint.


### QuietDesk scoped local runtime update (2026-12-05)
Current local 0.6.209 HTTP boot a7911140-63e9-4a56-bc4f-5bf61593466f PID24360 at verification, 231 tools. `quietdesk_capture_view` live direct/delegated 2/2 actual fixture, exact PNG integrity and automatic deletion verified, both readiness endpoints HTTP200. Dedicated connector cache not refreshed; exact fallback available. See docs/HANDOFF-QUIETDESK-CAPTURE-VIEW-LIVE-20261205.md; prior release version unchanged.


### Headless QA scoped local activation
Current live Bridge0.6.209 HTTP boot 50db6fd9-5dbe-46d9-a6b0-08da31efef9f PID5016, 232 tools. quietdesk_headless_qa active, isolated MCP4/4, actual web delegate4/4 and21 actions, zero runner temp/processes; LAN PID10824 listener8765 preserved. See docs/HANDOFF-QUIETDESK-HEADLESS-LIVE-20261205.md. Direct connector exposure and formal release pending.

## ContentNotes STAB02 candidate
STAB02 LIVE scoped activation verified 2026-12-06, Bridge 0.6.209 PID 17712 boot e928fd30-2436-4876-ab3c-881dc91a7189, restart-http ack 5d86a532-e404-489e-a797-b201626d0959, tunnel ready. 237 candidate/runtime catalog tools, five new read-only ContentNotes schemas verified live and actual delegated summary r27 18/15 write false. Dual-era isolated HTTP 4/4, manifest verified all 163 active dist files (161 unchanged); rollback .runtime/contentnotes-stab02-scoped/rollback. Canonical source four registry insertions + adapter/test, TOOLS generated; no formal Git publication/version bump or complete release suite. Preserve other dirty work. See docs/HANDOFF-CONTENTNOTES-STAB02-20261206.md.

## QuietDesk on-demand recovery active - 2026-12-06
Verified scoped active Bridge 0.6.209 boot ad0b86d1-ede2-4598-9659-4cf38d0dcda1 PID32496, watchdog HTTP ACK 8f424500-744a-4d73-81d7-04af50d72b37. Cold actual connector status from zero listeners started daemon PID2804, live HTTP 8/8 concurrent requests one listener, capture direct/delegate2/2 hash verified zero owned PNG. Isolated 14/14 and headless receipt19/19 + three compatibility groups. 162 unchanged dist files, one modified two new, verified rollback; live tool count237, QuietDesk12. No formal release, full verify:all or 10min real idle soak. See `docs/HANDOFF-QUIETDESK-ON-DEMAND-20261206.md` and live receipt.

## Portability preparation
Source candidate 0.6.216: concurrent telemetry and fresh source clone verified; transport context budget regression fixed by dedicated contract priority, project-context-module suite passed. Full release regression and public privacy/history review pending. No further installer work. Live 0.6.209 unchanged. See [0.6.216](../changelogs/0.6.216.md).

## Handoff: MCP Events y recuperación de agentes
2026-12-21. Prioridad autorizada: estabilizar Bridge y MSSR antes de implementar eventos. Evidencia: Bridge main 21343b7 observado ahead 18 con numerosos cambios concurrentes; MSSR codex/mssr-stabilization-roadmap 58089a3 ahead 3 con cambios locales. No reset ni staging global. MSSR event-trigger.ts ya implementa evaluación portable; node scripts/test-event-trigger.mjs PASS. Bridge usa SDK MCP 1.32.2 y dependencias 2.x, @mssr/core 0.2.163, openai/session hasheado, handlers en bridge-server.ts y transporte http.ts. Aviso idle real observado tras 180s, no prueba fin de turno. DOT-AVISOS.md, DOT-SALA-OPERACION.md, SALA-MCP.md y dot-alerts.ts revisados: Sala/acuses/monitor existentes, entrega in-band, no wakeup. Reutilizar sin duplicar bandeja. Fuente oficial a verificar: https://developers.openai.com/plugins/build/mcp-events .

Checklist pendiente:
- [x] Clasificar diffs y propietarios concurrentes en ambos repositorios; excluir runtime, secretos y datos.
- [x] Ejecutar regresiones, check/build Bridge y gate MSSR; revisar Sala/Dot.
- [x] Consolidar commits coherentes y push autorizado a ramas actuales, verificar origin.
- [x] Revisar SDK y contrato oficial. [Prueba y criterios de aceptación](../docs/HANDOFF-MCP-EVENTS.md).
- [ ] Confirmar elegibilidad de esta conversación y negociación real.
- [ ] Diseñar adaptador Bridge aislado: suscripción autorizada, validación destino, firma, dedupe, recibos, cancelación, límites y reinicio.
- [ ] Probar receptor controlado y luego suscripción real elegible; verificar llamada posterior al turno, sin inferir éxito del HTTP.
- [ ] Integrar notices MSSR sin otorgar permisos ni duplicar Sala.
- [ ] Auditar hooks Codex local y skill nativa de bootstrap; comprobar soporte real por host.
- [ ] Verificar recuperación, privacidad, cancelación, no bucles; versionar y desplegar sólo tras gates.

Trazas de consolidación Bridge mssr-20261221200356-6000050c-6df; MSSR mssr-20261221200406-2b3bf91d-6de. Ningún webhook real probado ni implementación iniciada. Mantener runtime activo hasta candidato verificado.

2026-12-21. MSSR origin/codex/mssr-stabilization-roadmap verificado en 0bf583c. Comparados los 365 archivos de ambos paquetes 0.2.163, solo README.md difiere. Bridge 0.6.217 candidato fuente. Las pruebas HTTP y stdio comprueban 162 herramientas, auditoría Git incluida y cuatro operaciones locales excluidas. Sala, Dot, reutilización y auditoría Git PASS en term_1797885307462_118. Excluidos respaldos locales, evidencia y staging de QuietDesk.

2026-12-21. Build, bootstrap 12000 y recuperación PASS term_1797889796475_1. Suite completa npm run test:regressions PASS term_1797889821686_2. Reuse opcional queda subordinado al contexto y cursor.

Publicación verificada en origin: Bridge main 200040e y MSSR codex/mssr-stabilization-roadmap 0bf583c. Pendiente prueba real de eventos.

2026-12-21. MCP Events and Stop isolated checks PASS. Live events/list -32601. No deployment. See docs/HANDOFF-MCP-EVENTS.md.

Receipt-driven local HTTP PASS term_1797891105357_21. ChatGPT subscription absent. See docs/HANDOFF-MCP-EVENTS.md.

Subscription handler and encrypted SQLite tests PASS term_1797891598002_37. Host wiring pending.

MCP Events 2026-12-21: term_1797892212047_40 PASS. See docs/ROADMAP-MCP-EVENTS.md. HTTP activation pending.

## MCP Events — grant de seguimiento implementado en source, sin activación HTTP (2026-12-21)
Source y pruebas: `src/work-event-grants.ts`, `src/tools/process-tools.ts`, `src/mcp-events.ts`, `scripts/test-work-follow-grants.mjs`, `scripts/test-mcp-subscriptions.mjs`. `watchCompletion:true` en lanzamiento nuevo emite una capacidad de solo aviso cuyo SHA-256 queda asociado a id/traceId/startedAt del recibo. Caduca a la hora, es revocable por la herramienta `work_follow_revoke` y se valida en cada suscripción. Build y pruebas focalizadas verificados en candidato, HTTP y túnel activos no reiniciados, no hay suscripción externa ni despertar de chat. Seguir `docs/ROADMAP-MCP-EVENTS.md` etapas 1-4; no usar `openai/session` como principal.

## MCP Events — transporte HTTPS de fuente aislada (2026-12-21)
`src/validated-webhook-transport.ts` y `src/mcp-event-host.ts` implementan política de IP pública/DNS fijado/TLS y adaptador personal de grant a suscripción. `scripts/test-validated-webhook-transport.mjs` y `scripts/test-mcp-personal-host.mjs` PASS aislados. No existe aún publicador activo ni endpoint de suscripción en HTTP; no confundir simulación con webhook real. Siguiente: cola persistente e integración HTTP apagada por defecto; roadmap en docs/ROADMAP-MCP-EVENTS.md.

### Central US: ingreso de assets ChatGPT — 2026-12-22
Bridge 0.6.217 HTTP PID 20720, boot `090aa4ef-629b-4dc8-b620-66ccd44626b8`, watchdog ACK `1461596e-57c0-46f7-8028-a221a85a345e`, catálogo 270 y ambos readyz. Se añadió únicamente `sdmntprcentralus.oaiusercontent.com`: capacidad firmada de lectura vigente + SHA/tamaño esperados; HTTPS, DNS pin público, sin redirect, límites/rutas/no overwrite intactos y sin override del entorno. 5/5 Library→Windows verificados por SHA/tamaño (ZIP + PNG + tres STL). Fuente, dist, pruebas y guías reconciliados sin otro restart. Recibo y rollback en `.bridge-evidence/centralus-asset-candidate-20261222/`; ver `changelogs/0.6.217.md`. No push ni reinicio de Godot. Candidato MCP Godot import/sync en staging independiente, no activado.

### C East US 3 / owner intake — 2026-12-23 activo
Bridge 0.6.217 HTTP PID15432 boot `75a6b596-49b2-4752-bce4-98d0ad99fd7b`, ACK HTTP-only `f3f33d3e-9635-4b73-9cc6-3b1175f1d22c`; catálogo270, dos probes, túnel y editor23436 preservados. Fuente C local `00d449fd`, runtime tool+helper exactos. Sólo East US 3 hostname exacto añadido a defaults; capability firmada de lectura vigente + bytes/hash exigidos como Central. Owner opt-in v1 visible/validado aislado y legacy real V07 465510 B SHA exacto (manifest schema1, hostname no reportado). No print, no push; próxima transferencia útil owner opt-in schema2, no duplicar. Rollback A retenido; R1 rollback auténtico verificado, R2 no-arm y R3 éxito. Checkpoint `.bridge-evidence/owner-intake-eastus3-candidate-20261223/RELEASE-CLOSE-EASTUS3-R3-20261223.md`. El candidato Godot import/sync permanece separado, no activado por este restart.

## Asset intake D HTTP — 2026-12-24 19:35 ART
- Activo local Bridge 0.6.217 PID2920 boot 9fc74b0e-0c08-4615-9451-0d02d4ce50ca, ACK HTTP-only 6c9cc4ed-4f81-4e67-85bc-773d60f2f9ea, túnel start 1798124192 intacto, catálogo 270 (strict opt-in y fileParams). Exacto D dist 630857e4d34e146ca3b270778043778f2a43641c837de566ea31572931036ce8, C backup 51d969edc918ecc13fd24dc3509151cd8c561241862544239195e9350a698c63; OUTCOME SHA df4a52d872acdab8e643a5087d1da0e53c0c7794e3c493fa0b3a0b06eb4fdca4. TSC + 33/33 + legacy/HTTP + rollback5/5. Nuevo host único Italy North con guard regional mismo.
- P051 transferencia reintentada por Arte: nuevo North Central US rechazado predownload (my255kzs-rjhhyeur). Transferencia parcial/bloqueada; ningún asset perdido y no prueba descarga Italy. No nuevo host sin autorización, no relajar seguridad. Ver docs/ASSET_FILE_INGEST.md. Recibos .bridge-evidence/owner-intake-italynorth-candidate-20261224/. Sin push.
## MCP Events branch status
0.6.220 adds local opt-in after native discovery proved events/list and one blocked subscription. 0.6.219 includes regional intake, HTTP event handlers and dispatch. Verify live limits.events at /status. Discovery only rejects subscriptions. No ChatGPT callback or post-turn response verified.
