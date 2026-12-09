# Bridge MCP incidents

Registro durable de fallos observables del Bridge, sus herramientas y su lifecycle. No contiene cadena de pensamiento ni transcripciones completas.

## Formato

Cada incidente debe incluir:

- fecha y estado;
- capa y owner;
- síntoma observable;
- reproducción mínima o evidencia exacta;
- causa demostrada, o `No resuelta`;
- corrección aplicada;
- prueba de regresión;
- seguimiento pendiente.

Registrar aquí los defectos propios de `bridge-mcp`. Los incidentes de routing/skills pertenecen a `D:\Dev\mssr\docs\skill-routing\INCIDENTS.md`; los defectos exclusivos de un proyecto pertenecen a su `.mssr/PROJECT_STATE.md`, `docs/INCIDENTS.md` o `BUGS.md`. MSSR project knowledge es canonical-only bajo `.mssr/`; cualquier viejo artefacto MSSR bajo `.bridge/` es sólo evidencia de cleanup/migración y nunca autoridad activa.

---

## 2026-11-24 — Delegated observatory trace filter lost

**Estado:** resolved in live 0.6.202. **Owner:** Bridge delegated query transport. Live 0.6.201 `bridge_tool_query` with nested `arguments.traceId=mssr-20261124165421-c8d89632-00e` and explicit outer control trace returned all 3 observations; direct HTTP `mssr_observatory_query(kind=codex,traceId=...)` and local CLI both returned exact 2, 134035 input/105600 cached/28435 uncached. No database loss. Root cause: `mssr-trace-context.ts` stripped an explicit nested filter when equal to the control ID because observatory queries are deliberately excluded from lifecycle-aware targets. 0.6.202 candidate preserves nested target filter and never injects outer ID as filter. `bridge-server.ts` also excludes delegated historical filter from owner/metric correlation and result fallback. Isolated failure term_1795539737659_4; repaired same/distinct/nested-only/no-filter cases and SQLite metric trace IDs PASS term_1795539849688_6; candidate HTTP PASS term_1795539899039_8. Live 0.6.202 verified after watchdog ACK: Web same/distinct outer control exact2, no filter3. Direct query behavior unchanged.

## 2026-11-24 — Scoped launcher inventory preflight intermittent

**Estado:** diagnostic improved; root cause unresolved. **Owner:** Bridge launcher / native Codex startup. Pair02 expanded failed before model with generic inventory error (term_1795540983005_1); cmd & allowed scoped to run, so pair is incomplete. Version0.171 readback and instrumented dry-run term_1795541050315_2 PASS. Launcher now reports bounded base/effective stage, timeout/output-limit/spawn/signal/nonzero/invalid-json, elapsed time and byte counts without raw payload; fake CLI and classification regressions PASS. Sequential && pair03/04 both strict7/7; no blind retry into failed cohort. Follow-up trace mssr-20261124173259-78cf130c-752: actual base timeout15032ms/0 bytes (term_1795541705501_5); isolated45s probe succeeded21346ms/9 rows (term_1795541776467_7). Optional bounded timeout flag added; underlying startup slowness remains unresolved. Native rollout audit identifies a distinct broad-discovery cost: 41385-byte response missing target, extra request and repeated larger context. Exact-name synthetic prompt validated in scoped run term_1795541835680_8: 773-byte discovery, 3 requests, strict7/7. No global overrides. Next: replicate exact-name outcome across scopes and isolate slow startup; distinguish preflight timeout from model no-call. No global config changes.

## 2026-11-24 — Native MSSR namespace absent despite configured inventory

**Estado:** failure localized; underlying cause unresolved. **Owner:** native Codex host availability / Bridge launcher diagnostics. Isolated CLI0.171, MSSR profile, verified exact-name prompt: term_1795542349811_10 had base/effective preflight success (1998/131ms), native world_state.tools absent, exact discovery132B no target, zero native calls, child exit0/wrapper exit2. Fresh ephemeral app-server term_1795542450936_11 lists52 MSSR tools twice and exact target (zero model turns); single qualified retry term_1795542470728_12, same prompt hash, namespace present, strict3/3, discovery420B and one native call. Blender exact6/6 also PASS, base10074/effective557ms. Direct thread identity and request token sums verified; local logs SQLite has no exact-thread rows for failing/successful Blender session. Fresh probe is a different session; do not equate config list or probe with exec readiness. Follow-up mssr-20261124180537-5066a91d-0c6: same-thread app-server prototype verified MSSR3/3 (v2) and Bambu7/7 (v3), connected missing-target negatives blocked with zero turn/start requests. First prototype adapter rejected agentMessage; fixed using native schema, preserved failed receipt. Reusable gate unit tests PASS. Not deployed in production launcher; original namespace/startup cause remains unresolved. Follow-up mssr-20261124181556-2fc7056a-b3e: byte-bounded reader v4 rejected native versionless response before turn; verified shape and fixed, v5 Blender73 tools same-thread strict6/6 PASS, sandbox/cwd readback. v6 stricter final ledger thread/items/list RPC failed despite completed turn; actual child exit0/no force. Follow-up mssr-20261124183009-3f28f7f3-4ae: no-turn probe term_1795545040574_23 confirms ephemeral history rejection -32600 and items/list unsupported -32601. Explicit persistent synthetic thread/read full ledger MSSR5/5 strict3/3 and Bambu4/4 strict7/7 PASS, action digests reconcile, child exit0. Bounded shutdown helper synthetic tests PASS. Follow-up mssr-20261124183502-a7cec121-513: persistent Blender full ledger4/4 strict6/6 PASS; disposable real native interruption ACK414ms/same turn interrupted/exit0. Explicit --native-audit experimental launcher MSSR full ledger5/5 strict3/3 PASS; fake transport negative tests PASS. Follow-up mssr-20261124184127-5173ce20-064: real launcher Blender6/6 ledger6/6 and Bambu7/7 ledger4/4 PASS; AbortSignal preturn/active cancellation tests PASS, scoped SIGINT/SIGTERM handlers added. Windows OS delivery untested; bounded pending RPC may delay cancellation, forced kill may lose receipt. Follow-up mssr-20261124184807-65d661e1-a5b: separate typed native SQLite/CLI storage implemented, two live MSSR strict3/3 full-ledger runs recorded unavailable: term_1795546157735_31 forced exit1; term_1795546243425_32 unforced exit1 despite grace3000ms/elapsed3182ms. Functional success is not process success; no further model retries. Follow-up mssr-20261124193258-c9afa7df-8ea: four no-model probes exit0/no force; same app-server startup error hash in failed sessions and successful ephemeral probe. Exit1 not reproduced before turn; cause unknown. Stdio close and phase-byte diagnostics added/tested. Follow-up mssr-20261124194000-4eadec9f-326: instrumented attempt term_1795549214666_34 failed preturn (initialize25.125s, thread/start30s timeout, zero turn starts, forced exit1, stdio closed); native row persisted with unknown usage. Distinct from earlier unforced post-turn exit1. Bounded RPC timing projection added, tests PASS; no common root cause proven. Follow-up mssr-20261124220909-953641ed-d2a: serial ABBA zero-turn matrix with exact effective0/1 providers reproduces initialize and thread/start30s timeouts in both conditions, all owned processes forced exit1/stdio closed. Base inventory39.378s, effective4.152/0.527s. MSSR not necessary for reproduction; cause unknown. Follow-up mssr-20261124231149-d019c749-acd: normal-home direct/wrapper both timeout; fresh-home both initialize/thread/status succeed (direct73/56/5ms, exit0; wrapper forced1). SQLite-only override with normal home init30s timeout; isolated backfill running with watermark, original complete. Neither wrapper nor MCP necessary. Large history and host paging observed, causality not proven. Next isolate history/config/auth/cache, no original DB modifications. Qualify clean stored success before observatory projection. Default exec unchanged. Preserve failed receipts. Original startup cause unresolved. No global config, blind retries or fallback. See `docs/CODEX_SCOPED_DELEGATION.md` and native-extension-audit JSON.

## 2026-11-24 — Scoped Luna zero-exit without required native tool

**Estado:** host-side detection corrected; upstream discovery cause unresolved. **Owner:** Bridge scoped launcher; native Codex discovery cause not established. Prior successful qualified search was not a reliability guarantee. Native 0.159 `term_1795536528001_7` returned process exit0, completed turn, zero MCP events, input68649/cached41472. New opt-in JSONL gate returned exit2. Isolated 0.171 `term_1795536590738_8` passed with one exact MSSR capability search, input64965/cached42624, result1744 serialized bytes. Different cache/outcome; no causal version inference. `scripts/codex-scoped-evidence.mjs` and parser/fake CLI fixtures verify exact provider/tool, negative zero-exit/no-call, errors, bounded evidence, and privacy. Next: repeat matched native discovery cohorts and inspect actual host discovery events without storing raw content; no blind retries, global overrides or Bridge fallback. See `docs/CODEX_SCOPED_DELEGATION.md`.

## 2026-11-24 — Non-start route retains foreign owner

**Estado:** corrección local verificada, no desplegada. Owner: Bridge dispatch.

**Reproducción:** load A, start workflow, load B with same workflow, resume with explicit B. Previous dispatch returned A trace; new test failed `term_1795534535367_52`. Root cause: activeTraceProject precedence on non-start routes even with observed owner. Explicit observed owner now wins for context-load and routing operations; explicit trace mismatch guard unchanged. Check/build, named/unknown regression, owner isolation, 196-tool docs PASS `term_1795534665996_54`; also passes isolated exact MSSR 0.2.162 `term_1795534698885_56`. Implicit mutation failure from earlier handoff not independently reproduced. Next: version candidate, full/HTTP gate, safe activation and live readback.

## 2026-11-14 — Bridge MSSR vendor rejected `curationScope`

**Estado:** corrección y regresión verificadas; Bridge 0.6.189 está publicado en `origin/main` en `d267d32`. El runtime 0.6.188 conserva MSSR 0.2.147 hasta una ventana segura de activación. Owner: adaptador MSSR de `bridge-mcp`.

**Síntoma y evidencia:** al evaluar el manifest canónico de MSSR 0.2.158 con Bridge 0.6.188, la copia vendorizada 0.2.147 rechazó `curationScope` como clave desconocida; `project_change_consistency` informó manifest inválido y no quedó listo para persistencia. El package local MSSR 0.2.158 contiene la clave opcional con los valores `active` y `research`; su release receipt pasó `npm run verify` y `npm run release:gate` en el commit `762f0e79eef1bf97fea837072ad027f66c8c0597`.

**Causa y corrección:** Bridge 0.6.188 vendorizaba 0.2.147, que rechazaba `curationScope`. Al corregir la dependencia, el gate real encontró un segundo problema: la sección core `bridge-current-release` de `.mssr/PROJECT_STATE.md` medía 3,472/2,500 bytes por acumulación de observaciones runtime y adopción. El snapshot base `eec2eff` medía 2,169 caracteres para esa sección. Se revisó y compactó el estado actual a 1,702 bytes; los detalles históricos permanecen en changelogs/incidentes. El health real queda `WATCH` sin hallazgos `REVIEW`. El candidato aislado `codex/bridge-mssr-0.2.158` actualiza Bridge a 0.6.189 y fija el artefacto local exacto de 0.2.158 por SHA-256 `7a76c13c4f287221be8ce4395d2861a88210a480872b03a4d2767abf5f13cb8d`. La regresión comprueba 55 módulos (32 activos +23 investigación), manifest válido, nivel `WATCH` y persistencia no bloqueada por ese advisory.

**Verificación:** `npm ci --ignore-scripts --offline`, `npm run check`, `npm run build`, `node scripts/test-project-change-consistency.mjs`, `npm run test:mssr-bridge-integration`, `npm run test:project-context` y `npm run test:mssr-consistency` pasaron con MSSR 0.2.158. En el repo candidate, `project_context_health` quedó `WATCH` sin findings `REVIEW` y `project_change_consistency` devolvió `publishReady=true`, sin issues. El paquete publicado no se intentó: el registro público devuelve 404. El runtime no se reinició: a 05:35Z Bridge seguía ready con 196 herramientas y sin fallas de transporte, pero reportó 15 sesiones (7 requests activos, 8 idle), 148 stalls (máximo 11,303 ms) y 14 errores cliente. El watchdog detiene el proceso Bridge para `mode=http`, por lo que se pospuso la activación para no interrumpir esos requests; la causa de los stalls/errores sigue sin resolver.

**Seguimiento:** activación completada a 06:04Z. Tras liberar el addon bloqueado, `npm ci --ignore-scripts --offline`, `npm run check` y `npm run build` pasaron en el main checkout; Bridge 0.6.189 / MSSR 0.2.158 está ready en 3001 y 8081. El watchdog reinició HTTP y conservó el túnel (PID 19000). A 06:11Z había 1 sesión activa, 5 stalls del event loop (1,671 ms máximo; último 403 ms) y 0 errores cliente. Queda adoptar MSSR 0.2.158 en el MCP local de Codex cuando exista reload soportado e investigar las métricas del boot anterior.

---

## 2026-11-14 — HTTP runtime and tunnel recovered; probe cause unlogged

**Estado:** Bridge HTTP y túnel listos; recuperación del túnel confirmada; causa interna de los probes no resuelta. Owner: watchdog HTTP/runtime Bridge.

**Síntoma y evidencia:** Bridge 0.6.188 permaneció activo como PID `27836`, boot `7fcaceaf-6275-42f0-8bea-303d2de23b12`. En el arranque del watchdog, el cliente de túnel PID `11120` llegó al umbral tras 9 fallos y fue reemplazado por PID `14704`; éste llegó a 3 fallos y fue reemplazado por PID `19000` a `2026-11-14T02:53:13Z`. El ACK `6afd9ef7-04f7-4e56-be38-c9b4c2cfae72` confirma `auto-restart-tunnel-readiness-threshold`, sin request pendiente. La lectura actual confirmó `/status.ready=true`, readiness HTTP 200 en `3001/readyz` y `8081/readyz`, y cero fallos de transporte del túnel. No se reinició de nuevo.

**Readback de seguimiento (2026-11-14 05:44Z):** Bridge continúa `ready` en 3001 y túnel 8081. `/status` informa 8 sesiones, las 8 con requests activos, 156 stalls acumulados, máximo 11,303 ms y último stall de 1,001 ms a las 05:42:06Z; 14 errores cliente, último a las 05:35:23Z. El contador aumentó desde la observación de 05:35Z, pero no se demostró causa. No existe un archivo de restart request. El watchdog HTTP detiene el proceso Bridge al ejecutar un restart; no se pidió reiniciar mientras seguían activos los requests.

**Causa:** No resuelta. El ledger registra conteo, PID y reemplazo, pero `Test-HttpText` descarta status y excepción del probe; no hay evidencia para asignar causa al proceso del túnel o al Bridge.

**Corrección/verificación:** No se cambió código de transporte ni se debilitó el umbral. `npm run check`, `npm run build` y `node scripts/.test-mssr-lifecycle-host-adoption.debug-local.mjs` pasaron; la regresión cubre el aviso de fricción, historial, aislamiento, `executed=false` y transacción cross-repo. Métricas de persistencia: 0 fallos/drops y WAL passive checkpoint exitoso; `/status` acumuló 3,065 ms de lag máximo y 18 stalls, observación de rendimiento que no demuestra causalidad con el arranque.

**Seguimiento:** añadir evidencia acotada de status/categoría de excepción por probe en una futura corrección con su regresión. La lectura worker de 120 s contra la DB viva no se repitió. El snapshot previo interrumpido (605,941,760 bytes y journal de 1 KiB) no se valida ni se modifica; obtener una copia SQLite consistente aislada antes del perfil frío. Bridge continúa fijando MSSR 0.2.147 en su vendor tarball; el test cross-repo pasó con ese paquete. MSSR 0.2.158 pasó localmente `npm run verify` y `npm run release:gate`, pero el registry público responde 404 y no se intentó publicar. El MCP local conectado sigue en 0.2.157 y su adopción 0.2.158 queda pendiente por separado.

---
## 2026-11-13 — `blender_asset_review` omitida en el registro de Bridge

**Estado:** causa localizada, corrección pendiente. Capa y owner: adaptador/registro Blender de `bridge-mcp`. `blender-mcp` conserva la implementación de la operación. Caso: revisión de costura de nervaduras del soporte de casco V3 de Auro-3D.

**Síntoma y reproducción:** desde ChatGPT Web, `blender_asset_review` no aparece como herramienta directa. La consulta delegada y la consulta del esquema para el nombre exacto devuelven `Unknown modular tool: blender_asset_review`. El catálogo vivo de Bridge 0.6.185 (PID 26100, boot `af13f224-3575-43d3-a9c2-984cd889f941`, entrada `D:\Dev\bridge-mcp\dist\http.js`, 195 herramientas, hash `e75cad017b93c6e6`) tampoco contiene el nombre. Bridge 3001 y túnel 8081 respondieron `ready`.

**Causa demostrada:** una conexión MCP por stdio al build de `D:\Dev\blender-mcp\dist\src\index.js` completó `initialize` y `tools/list`. El standalone `mauro-blender-mcp` 0.1.0 publicó 52 herramientas, incluida `blender_asset_review`. La implementación está registrada en `src/tools/index.ts` del standalone. En el checkout de Bridge 0.6.186, `src/tools/blender-standalone-proxy-tools.ts` registra explícitamente solo `blender_viewport_capture` y `blender_session_snapshot`. El registro vivo 0.6.185 tampoco publica Asset Review. Refrescar el catálogo web o activar por sí solo el candidato 0.6.186 no aporta el adaptador ausente. Como control independiente, `blender_viewport_capture` sí figura en el runtime y faltó en el catálogo directo web de esta sesión: ese caso sí es una diferencia de exposición entre cliente y servidor.

**Corrección aplicada:** registro y diagnóstico de esta incidencia. Sin cambio de código ni reinicio. Para vistas múltiples, el runtime y el conector web de la sesión sí anuncian `blender_review_bundle`, con esquema resuelto en vivo y puerto predeterminado 9877. Admite vistas ortográficas y oblicuas, filtrado por objeto/colección, hoja de contacto y manifiesto; conservar sus guardas de sesión y actividad. Esta investigación no ejecutó una captura. En el host, 9877 estaba escuchando y 9878 no; es una condición de ejecución separada del registro, que deberá comprobarse si se delega a la sesión standalone.

**Prueba de diagnóstico:** presencia en `tools/list` standalone, ausencia en catálogo vivo de Bridge, fallo de resolución por nombre, guardas y esquema del alternativo inspeccionados. Regresión automatizada pendiente: tras implementar el adaptador, verificar anuncio y schema en `tools/list`, dispatch web hasta el proveedor, ruta de salida y guardas de identidad/actividad; cerrar con un smoke sobre una copia de escena, con PNGs/manifiesto y verificación de que la sesión original queda intacta.

**Seguimiento:** decidir si exponer `blender_asset_review` con un adaptador explícito o cubrir la necesidad desde `blender_review_bundle`. Mantener el diagnóstico de costuras (malla evaluada frente a base, secciones, IDs y profundidad) en `D:\Dev\blender-mcp\docs\HANDOFF-INSPECCION-MALLA-BOOLEANA-20261113.md`. Verificar catálogo web por separado después del registro en Bridge.

---

## 2026-11-13 — Rechazo de bootstrap cross-repo sin aviso de fricción

**Estado:** corrección y mecanismo de `traceId=null` reproducidos en fixture aislado; Bridge 0.6.187 publicado y activo. Owner: Bridge lifecycle y Operational Notice Plane.

**Evidencia histórica:** las métricas de `auro-3d-web` (PID 26100, sesión fingerprint `2b43087b`) muestran dos `skill_bootstrap` distintos: `2026-11-13T04:09:38.850Z` (`mssr-20261113040759-98dd755d-bd2`) y `04:10:03.945Z` (`mssr-20261113041003-0fba5d0f-97c`), separados por 25.095 segundos. Luego `project_context_load` a `04:14:59.451Z` y `write_text_file` a `04:17:39.423Z` figuran con `traceId=null`. El resolver sólo domina una ruta si es el único candidato reciente o si la ruta más nueva aventaja a la segunda por al menos 90 segundos. En ese historial la diferencia era menor a 90 segundos; al llegar las llamadas posteriores, ninguna ruta era reciente. El resolver conservó los candidatos compatibles y se abstuvo, en vez de elegir una traza. La evidencia identifica el mecanismo de ambigüedad; no conserva la conversación para reconstruir qué quiso hacer el host con cada bootstrap.

**Reproducción aislada:** el fixture crea dos trazas distintas para el mismo owner/workflow, las envejece cinco minutos y hace la continuación desde otra sesión del host. La operación mutante vuelve con `status=mssr-lifecycle-preflight-required`, `executed=false`, `traceId=null`; el archivo no aparece y el aviso pendiente queda correlacionado sólo por owner+workflow. La regresión separada verifica que, cuando sí hay una única ruta compatible persistida, esta se recupera después de resetear la memoria del coordinador. El caso sin ninguna ruta también se bloquea sin side effect. En consecuencia, la duplicidad ambigua sí explica el patrón observado; el fixture no inventa una traza ni debilita el preflight.

**Corrección:** la intercepción conserva el bloqueo original y emite fricción deduplicada al Notice Plane. Con `traceId`, el aviso queda en esa traza; sin ella, sólo se correlaciona por owner+workflow si ambos están observados; sin ese par queda en historial sin entrega global. Un rechazo no se registra como escritura ejecutada.

**Protección cross-repo:** Bridge reemplaza el paquete local MSSR 0.2.134 por el tarball revisado 0.2.147 (SHA-256 `007951A27E409F4F3B0CA872FDE54294F4DBB96E296D40FA85AA413B0E9295D3`); el contrato portable aparece desde 0.2.142. El wrapper genérico bloquea writes declarados cross-repo. `bridge_cross_repo_transaction` limita la copia a un sourceRef y targetRef revisados, confirma owner/raíces/referencias/trazas, evita sobrescribir, conserva journal íntegro, valida staging y readback SHA-256, hace replay idempotente y exige actualizar un puntero del consumer antes del commit. Recuperación revalida bytes; rollback elimina sólo destinos/temporales creados y coincidentes con el hash de la transacción. Esto es compensación durable de una transferencia acotada, no ACID distribuido.

**Verificación:** suite aislada cubre bloqueo, historial, dedupe, entrega al bootstrap compatible, aislamiento entre `Auro-3D`/`auro-3d-web`, silencio en operación sana, ambigüedad vencida, `executed=false`, transferencia, hash/readback, replay, recuperación, commit tras cambio del puntero y rollback conservador. Pasaron `npm run check`, `npm run build`, integración MSSR, continuación, project health/context, `docs:tools:check` y la suite completa de regresiones (segunda corrida; el primer tropiezo transitorio pasó aislado y en la repetición). El runtime 0.6.187 PID `44544`, boot `d46f4001-fc63-4dbd-8258-70923e6d7e7b`, reporta `/status` ready; Bridge y túnel `8081` devuelven readiness HTTP 200; runtime-health projection `ok`; watchdog PID `15424` confirmó request `10261244-2fbc-48fc-88ba-b4d1d6f6654d`; `tools/list` confirmó las herramientas de transacción, historial de avisos y reinicio. La verificación corta del catálogo pasó.

**Anomalía observada durante el smoke:** el smoke HTTP completo se interrumpió mientras esperaba la consulta MSSR summary/dashboard. La última lectura local acotada de `/status` mostró Bridge ready; almacenamiento observability estaba listo y el read worker PID `44220` estaba ready con `pendingCount=0`. El máximo acumulado de event-loop sigue en `45,617ms`; el contador llegó a 87 stalls y el último observado fue `374ms` a `2026-11-13T21:55:52.941Z`. `clientErrors` permanece en 73 y su último evento fue `2026-11-13T21:34:48.824Z`. Estos contadores no son evidencia de una respuesta HTTP 500 ni identifican la causa del máximo histórico. No está demostrado que la consulta dashboard causara el stall; el resumen queda pendiente de perfilado aislado antes de otro smoke amplio.

**Límites y continuidad:** el nuevo tool protege su ruta declarada; no intercepta cualquier operación manual hecha por shell. MSSR evalúa y valida el contrato pero no autoriza filesystem. La transferencia requiere una revisión explícita y una confirmación exacta del transactionId. La activación runtime está verificada; la fricción/latencia del smoke queda como seguimiento separado. Los handoffs propietarios están en `D:\Dev\mssr\docs\HANDOFF_FRICTION_LIFECYCLE_BOOTSTRAP_CROSSREPO_2026-11-13.md` y `D:\Dev\mssr\docs\CROSS_REPO_OWNERSHIP_TRANSACTION_HANDOFF_2026-11-12.md`.

## 2026-10-27 — Missing standalone Blender capture tools in active Bridge catalog

**Estado:** Bridge 0.6.181 desplegado y verificado con 214 herramientas; refresco del catálogo de ChatGPT y validación real en Blender pendientes. No cerrado hasta esos dos controles.

**Capa:** Bridge registry + standalone Blender MCP. Bridge 0.6.180 (212 tools) omitía `blender_viewport_capture` y `blender_session_snapshot` pese a estar implementadas en el MCP independiente. Refrescar el cliente no resolvía una omisión upstream.

**Corrección:** Adaptador explícito y seguro en `D:\Dev\bridge-mcp-mssr-0.2.112-query-variants`, verdadero worktree que ejecuta el Bridge. El directorio `D:\Dev\bridge-mcp` aloja el binario del túnel, pero no la fuente del Bridge activo. Véase [changelog 0.6.181](../changelogs/0.6.181.md).

**Verificación:** check + build, contrato de ambos schemas y guardas, HTTP MCP dual-era (214 herramientas anunciadas), PASS en build aislado. No se reinició producción ni se modificó la máscara Kitsune.

**Pendiente:** el host ChatGPT aún presenta 212 nombres frente a 214 herramientas del runtime: se requiere refresco del conector. La prueba Blender PNG/snapshot requiere escena descartable y addon standalone 9878 activo; en este momento no escucha. Un dispatch real de captura llegó hasta ECONNREFUSED y no generó archivo. Reinicio HTTP watchdog 96720654-b325-4f29-b3cd-cccb7fe526eb confirmado a las 05:56:22Z; smoke HTTP sobre 0.6.181 PASS, 214/214 entradas de auditoría.

---

## 2026-10-14 — Release state edit temporarily removed a required project-context selector

**Estado:** Resuelto durante el cierre documental de 0.6.180; no cambió el runtime.

**Capa/owner:** Selector modular de proyecto (`.mssr/project-context.json`) y su sección fuente en `.mssr/PROJECT_STATE.md`.

**Síntoma observable:** Al relevar el estado previo de 0.6.179 como histórico, `skill_route_plan` y `skill_bootstrap` devolvieron `Expected one project-context heading '## Current release', found 0` antes de cargar el contexto.

**Reproducción y causa demostrada:** Se renombró `## Current release` a `## 0.6.179 previous release`, aunque el manifest selecciona esa sección por su encabezado exacto. El contenido seguía presente, pero el selector dejó de encontrarlo.

**Corrección:** Se restauró `## Current release`, se ubicó 0.6.180 como versión activa y 0.6.179 como subsección histórica. La ruta y el bootstrap posteriores volvieron a cargar el manifest válido y el módulo de estado.

**Verificación/regresión:** La ruta/bootstrap de verificación pasó; también `npm run check`, `npm run build` y `project_change_consistency` en modo persistencia. No hubo cambio de código ni se añadió una prueba automatizada para este contrato documental.

**Prevención:** Preservar encabezados exactos declarados por el manifest. Si un cambio requiere renombrarlos, actualizar el selector y validar de nuevo `skill_route_plan`/`skill_bootstrap` en el mismo cambio.

---

## 2026-10-13 — Bridge 0.6.178 gate exposed stale MSSR package bytes and lifecycle test races

**Estado:** Corregido en el candidato 0.6.178; verificación completa aprobada. Activación live pendiente.

**Capa/owner:** Dependencia local MSSR y consistencia de release (`package.json`, `package-lock.json`, `src/release-consistency.ts`); fixtures MCP/WAL aislados.

**Síntoma observable:** Tras regenerar MSSR 0.2.131, `npm install` dijo `up to date` con el mismo path/version, pero el paquete instalado difería del tar vendor en `changelogs/0.2.131.md`. Al probar un path con sufijo `-689affca`, el parser C2e trató ese hash como prerelease semántico. El fixture MCP podía perder el evento `exit` al instalar el listener después de `kill`, generando `unsettled top-level await`; el test WAL usaba una espera fija de 650 ms.

**Causa demostrada:** La identidad local de npm no cambió con el mismo path/version y se reutilizaron bytes viejos; el sufijo `-hash` es sintácticamente indistinguible de prerelease para el parser existente; el orden del listener/kill dejaba una carrera, y el sleep fijo asumía un tiempo del scheduler.

**Corrección:** El Bridge vendor usa `mauroprime-mssr-0.2.131+sha.689affca.tgz`; lockfile y regresión fijan tamaño, SHA-256, integridad, prefijo de nombre y ruta exacta. C2e separa el sufijo explícito `+sha.<8 hex>` del semver. El fixture registra el listener antes de SIGTERM, comprueba si el hijo ya terminó y usa un timeout acotado activo. WAL espera por condición con deadline de 5 s; no hubo cambio de producción en el scheduler WAL.

**Regresión/verificación:** Paridad exacta del tar/instalado: 623 archivos, cero diferencias. Pasaron `test:mcp-dual-era`, `test:project-situation`, la prueba de adopción y `verify:all` completo con `failedRequired=0`; regresiones: 219,168 ms. La corrida previa a activación validó HTTP contra 0.6.177. No se cambió ni reinició el servicio durante esta verificación.

**Seguimiento:** Publicar el commit de 0.6.178, solicitar restart HTTP con aviso de mantenimiento y confirmar ACK, versión .178/.131, readiness, catálogo y paquete instalado live; conservar el túnel existente.

---
## 2026-10-12 — Trace-only lifecycle warnings fell through to global delivery

**Estado:** Corregido, publicado y activo en Bridge 0.6.175 desde 2026-10-12T14:11:18.273Z; commit `2c9378ab532bfab0a2418acfeca6f496ac27ad91` está en la rama remota de release.

**Capa/owner:** Entrega contextual de avisos Bridge (src/notices.ts, noticeRelevance).

**Síntoma observable:** Dos avisos distintos de ciclo de vida MSSR, cada uno limitado a una traza chatgpt-web, se incluyeron una vez en respuestas MCP sin una traza Bridge activa comparable. El historial confirmó IDs distintos y deliveryCount=1 en ambos; no fue un reintento del mismo aviso.

**Reproducción/evidencia:** La regresión añadida reproduce la condición con un aviso de warning que solo trae traceId: antes del arreglo, drainBridgeNoticesWithinBudget(..., {}) entregaba su cuerpo y la aserción fallaba. Otra variante incluye contexto de proyecto no comparable para asegurar que tampoco caiga a global. bridge_notice_history conserva los cuerpos para inspección explícita.

**Causa demostrada:** noticeRelevance comparaba identidades de traza sólo cuando ambas estaban presentes. Sin context.traceId, el aviso trazado seguía hacia project/workflow y finalmente devolvía global; deliveryPriority admitía warnings globales.

**Corrección:** Tras probar ámbitos de proyecto/workflow realmente comparables, un aviso que todavía tiene traceId y carece de cualquier ámbito comparable retorna other. Se mantienen el exact match de trace, las coincidencias de proyecto/workflow, los avisos globales sin scope y el historial global read-only.

**Regresión/verificación:** La prueba focal reprodujo el leak antes del fix y pasó después. `bridge_verify_all` job `bridge_verify_1791814331331_1` terminó `failedRequired=0` en 356,199 ms; full isolated regressions pasaron en 204.8 s. HTTP smoke leyó 0.6.175/189 tools y healthz/readyz live/ready; MCP moderno/legacy, routing, WAL, HTTP liveness, skill-routing y docs de tools también pasaron.

**Seguimiento:** No quedan acciones técnicas para este incidente. El watchdog reconoció restart-http `e03ddb7c-94f6-4f0a-b6e4-1e472a6a6f8e`; la llamada devolvió el aviso de mantenimiento al chat solicitante. Los cuatro pares 502/noStatus coincidieron con la ventana de reinicio; no hubo nuevos desde el baseline 2026-10-12 14:11:25.532 UTC.

---

## 2026-10-10 — Candidate observability reads intermittently exceeded execution window

**Estado:** No resuelto como causa; las rutas pasaron las repeticiones y el gate integral posterior.

**Capa/owner:** Child read-only de observabilidad HTTP (`src/http.ts`, `src/dashboard-mssr-worker.ts`) y agregaciones MSSR/métricas sobre SQLite.

**Síntoma observable:** En dos smoke manuales contra el candidato activo 0.6.165, un resumen MSSR y después una lectura de métricas `scope=all` devolvieron HTTP 500. `/status` mostró cada petición aceptada por el read worker, con `pendingCount=1`; `/readyz` siguió disponible. El worker fue detenido al vencer el timeout de ejecución. No se conservó el body HTTP exacto de esos dos primeros fallos.

**Reproducción/evidencia:** En el mismo runtime y base real, las llamadas aisladas posteriores devolvieron HTTP 200: resumen MSSR activo en 2,26 s (15.438 eventos, 1.253 trazas) y métricas `all` en 4,40 s (209.815 llamadas). El smoke HTTP dentro de `scripts/verify-all.ps1` también pasó en 10,1 s y el gate terminó con `failedRequired=0`. La regresión aislada de liveness con 30.000 eventos y 30.000 tool calls mantuvo `/readyz` por debajo de 34,37 ms en concurrencia y registró cero stalls.

**Causa:** No resuelta. Las llamadas aisladas y el gate integral contradicen una lentitud determinista de esas agregaciones; no demuestran por qué dos requests previos tardaron más que el límite.

**Corrección/cobertura:** 0.6.165 distingue aceptación de cola y ejecución, usa 5 minutos para esperar aceptación y 120 segundos para trabajo aceptado, separa snapshot y read workers y expone diagnóstico acotado en `/status`. `verify-all` completo pasó. No se atribuyen los dos 500 a la corrección del timeout.

**Seguimiento:** Si reaparece, capturar body/status exacto y transición de pending/accepted del worker en el momento del fallo; conservar una regresión con las mismas condiciones de carga y revisar si se trata de lock, cola o ejecución antes de cambiar los límites.

---

## 2026-10-08 — Controlled restart request used BridgeCodeRoot instead of ProjectRoot

**Estado:** Resuelto durante la activación de Bridge 0.6.162; no hubo interrupción del servicio por el primer pedido.

**Capa/owner:** Solicitud de restart MCP y watchdog HTTP (`bridge_request_restart`, `scripts/start-bridge-http-watchdog.ps1`).

**Síntoma observable:** El pedido `5c263914-4cea-4960-a152-a6897df34ef5` se escribió en `D:\Dev\bridge-mcp-candidate-0.6.160-mssr-0.2.109\.bridge-restart-request`; el watchdog seguía vigilando `D:\Dev\bridge-mcp\.bridge-restart-request`, por lo que no podía consumirlo.

**Causa demostrada:** El watchdog resuelve `RestartRequestFile` y `RestartAckFile` contra `ProjectRoot`; pasar `BridgeCodeRoot` como `cwd` a la herramienta cambió el destino del archivo.

**Corrección:** Se preservó el JSON del primer pedido fuera del checkout, se retiró sólo ese archivo no consumido y se repitió `bridge_request_restart` sin `cwd`. El pedido `75f10456-7612-4e4e-9404-d20aaf8bbbe3` fue reconocido por el watchdog; Bridge 0.6.162 quedó ready en PID 39780 y el túnel conservó PID 23336.

**Regresión/verificación:** Readback de `/status`, `/readyz`, `bridge_health`, acuse del watchdog y catálogo live de 187 tools. No se modificó el runtime/data root ni se reinició el túnel.

**Seguimiento:** En topologías separadas, omitir `cwd` para que la herramienta use el `ProjectRoot` del proceso; confirmar `requestPath` en la respuesta antes de esperar un restart.

---

## 2026-10-05 — Cold HTTP dashboard worker opened observability SQLite before schema creation

**Estado:** Corregido y cubierto en la candidata Bridge 0.6.158; activación en el runtime HTTP principal pendiente del handoff controlado.

**Capa/owner:** Inicialización de las bases compartidas de métricas y MSSR (`src/metrics.ts`, `src/mssr-observatory.ts`, `src/http.ts`) y el worker de solo lectura del dashboard.

**Síntoma observable:** En un runtime nuevo y aislado, el primer `GET /api/dashboard/snapshot` fallaba con HTTP 500 (`no such table: mssr_events`; tras crear esa tabla por separado, `no such table: tool_calls`). Las rutas `/api/metrics/status` y `/api/mssr/summary` ocultaban la carrera porque inicializaban sus propios esquemas antes de que el dashboard se consultara.

**Reproducción/evidencia:** `scripts/test-observability-http-liveness.mjs` ahora consulta el snapshot antes de cualquier otra ruta. Falló antes de la corrección y pasa con una base vacía después de inicializar ambas tablas en el host. La misma prueba drena 64 escrituras, completa un checkpoint WAL y atiende seis llamadas MCP sintéticas concurrentes sin stalls del event loop.

**Causa demostrada:** El worker del dashboard se inicia en modo read-only y no puede crear tablas ausentes. La primera corrección movió el DDL al host antes de `listen`, pero la revisión de arquitectura detectó que eso hacía depender readiness/primer paint del coste SQLite y violaba `.mssr/PROJECT_CONTEXT.md`.

**Corrección:** Un hijo de bootstrap efímero crea ambos esquemas después de que HTTP empieza a escuchar; el event loop principal no espera DDL. El worker del dashboard y todas las rutas HTTP respaldadas por SQLite esperan el mismo resultado; MCP tampoco despacha mientras el esquema no esté listo. El host conserva liveness y puede servir el snapshot persistido durante el bootstrap. Un lock SQLite reconocido recibe un solo reintento tras 200 ms. Si la inicialización falla de forma persistente, health sigue vivo, pero readiness/status y las rutas DB/MCP fallan cerrados con 503; el snapshot last-good continúa disponible. Al apagar HTTP, el bootstrap pendiente también se detiene.

**Regresión/verificación:** la regresión de liveness retarda cinco segundos el bootstrap, solicita primero dashboard y luego varias rutas HTTP/MCP concurrentes, exige liveness/readiness rápida y comprueba que las rutas DB esperan el esquema sin causar stalls. La prueba de persisted seed valida primer paint stale inmediato. `test-observability-bootstrap-retry.mjs` induce un lock real sobre SQLite temporal, confirma exactamente un reintento y una consulta posterior 200; `test-observability-bootstrap-failure.mjs` confirma readiness/MCP/metrics 503 y snapshot stale tras fallo persistente. `npm run verify:all` pasó con `failedRequired=0` usando Bridge 0.6.158 aislado en 3018 y runtime externo v6; recibo y SHA del transcript están en el changelog `.158`. El HTTP productivo `.155` y el túnel `8081` permanecieron intactos.

**Seguimiento:** completar el cambio controlado de código del runtime principal a `.158`, verificar que conserva `ProjectRoot=D:\Dev\bridge-mcp` y confirmar readiness/MCP/túnel antes de cerrar la adopción.

---

## 2026-10-03 — Streamable HTTP responses had invalid chunk framing

**Estado:** Corregido y cubierto en el candidato Bridge 0.6.147; no publicado ni adoptado por el runtime live.

**Capa/owner:** Adaptación HTTP del transporte MCP de Bridge (`src/http.ts`). El transporte conserva la gestión de sesiones del SDK; `@modelcontextprotocol/node` escribe la respuesta HTTP de Node.

**Síntoma observable:** `POST /mcp` con protocolo `2025-06-18` devolvía `Transfer-Encoding: chunked`, pero el cuerpo SSE empezaba por `event: message` sin tamaño de chunk. Clientes HTTP interpretaban `Invalid character in chunk size` y la inicialización no terminaba.

**Reproducción/evidencia:** captura TCP cruda y regresión reproducible en `scripts/test-mcp-streamable-http-framing.mjs`. La regresión exige que initialize tenga framing chunked válido y chunk terminal, que el GET SSE entregue headers de inmediato y permanezca abierto, y que reciba `notifications/tools/list_changed`. El problema se reprodujo antes en Bridge 0.6.146/0.6.147 y en un servidor mínimo SDK 1.30.0 + Hono node-server 2.0.11 bajo Node 24.19.0.

**Causa demostrada:** la ruta de respuesta del adaptador Node basado en Hono no preservaba framing HTTP válido para las respuestas SSE del transporte MCP. No se atribuye el defecto a un cambio del contenido MCP ni se afirma un defecto general del SDK.

**Corrección:** Bridge usa `WebStandardStreamableHTTPServerTransport` con `@modelcontextprotocol/node` `toNodeHandler` para escribir directamente la respuesta Node. Un wrapper limitado a `text/event-stream` fuerza el envío inmediato de headers, manteniendo el stream abierto y el lifecycle de sesiones. No se agrega framing manual ni cambia el contrato de herramientas.

**Regresión/evidencia:** pasan `npm run check`, `npm run test:mcp-dual-era` (incluye la prueba TCP) y `npm run test:regressions`. Esta última también reveló una aserción de adopción fijada en MSSR 0.2.100; ahora valida dinámicamente la versión, tarball e integridad exactos del lockfile. Se acortó el resumen del Librarian en `PROJECT_CONTEXT` para que Project Context Health pase. `npm run verify:all` no se ejecutó: requiere un endpoint activo en puerto 3001.

**Seguimiento:** revisar y publicar el branch candidato; cualquier adopción live necesita su propio gate controlado. Live permanece Bridge 0.6.144.

---

## 2026-10-01 — An unknown explicit MSSR trace ID inherited the active task identity

**Estado:** Corregido en la rama candidata Bridge 0.6.144; el runtime live no fue reiniciado ni adoptó este cambio.

**Capa/owner:** Bridge trace coordinator (`src/mssr-trace-context.ts`); portable MSSR continues to own task-identity compatibility.

**Síntoma observable:** after loading project context while one trace remained active, `skill_bootstrap` with a new explicit `traceId` and a different `taskKey` returned `mssr-trace-task-identity-mismatch` naming the old trace.

**Reproducción/evidencia:** the exact-ID lookup returned no state for the requested ID, but the route path then called `localState(false, !explicitTrace)`. With an explicit ID, owner-scope filtering was disabled and the coordinator's old `localTraceId` was used for task compatibility. The prior trace timer could also be cleared by that fallback. Luna's read-only source review independently confirmed this path. The regression now exercises a fresh explicit task, a same-task child with its parent ID, and preservation of mismatch rejection for an existing ID.

**Causa demostrada:** Bridge treated the explicit ID as a lookup hint in the route path instead of as the authoritative identity selected by the caller.

**Corrección:** route/task and lifecycle checks now use only the exact state found for an explicit ID; an unknown ID has no prior state. A local-trace mismatch can still be surfaced as diagnostic evidence for ordinary trace-aware calls, without borrowing that trace or clearing its timer.

**Regresión/evidencia:** `npm run check`, `npm run build`, and `node scripts/test-mssr-trace-contract.mjs` pass on the candidate. The test asserts the requested fresh trace ID is returned, same-task parent lineage works, and an existing trace still rejects an incompatible task key.

**Seguimiento:** run the complete candidate verification and review the pushed branch before any controlled runtime adoption.

---

## 2026-09-30 — HTTP smoke pinned to obsolete dashboard copy

**Estado:** Corregido en `scripts/test-bridge-http.ps1`; el smoke HTTP completo pasó después de reiniciar y adoptar MSSR 0.2.89.

**Capa/owner:** Bridge owns the HTTP dashboard smoke assertion and current dashboard markup.

**Síntoma observable:** después de un reinicio sano, el smoke pasó readiness, health, readyz y status, pero falló al inspeccionar el dashboard aunque todos los IDs requeridos estaban presentes.

**Reproducción/evidencia:** `powershell -NoProfile -File .\scripts\test-bridge-http.ps1` fallaba sólo en la aserción de copy del bloque MSSR. El dashboard servido contenía `Su uso correcto se demuestra...`, no el literal anterior `cargarla no demuestra`. El literal actualizado con acentos también falló bajo Windows PowerShell 5.1 al leer el script UTF-8 sin BOM; la subcadena ASCII estable pasó.

**Causa demostrada:** el smoke fijaba una redacción anterior del dashboard y dependía de un literal acentuado que Windows PowerShell 5.1 interpretaba distinto al texto servido.

**Corrección:** la comprobación conserva los IDs y etiquetas estructurales existentes y valida la frase ASCII `Su uso correcto se demuestra`, alineada con el copy actual.

**Regresión/evidencia:** el smoke post-restart pasó el dashboard MSSR (`2357` rutas, `230` outcomes), telemetría autenticada/idempotente, tools portfolio (`180` registradas), métricas activas, y lifecycle MCP (`initialize/initialized/delete`, sesión liberada).

**Seguimiento:** volver a ejecutar el smoke HTTP tras cambios futuros de copy; no se requiere cambiar dashboard UI por esta discrepancia.

---

## 2026-09-25 — `DatabaseSync(path, undefined)` rompió el arranque aislado en Node 24

**Estado:** Corregido y verificado en Bridge 0.6.141; runtime live adoptado por restart controlado.

**Capa/owner:** Bridge posee `src/metrics.ts`, `src/mssr-observatory.ts` y el proceso aislado que arma snapshots del dashboard. `node:sqlite` define el contrato de `DatabaseSync`.

**Síntoma observable:** después de introducir el modo read-only del analytics child, el smoke aislado de HTTP/liveness dejaba de llegar a readiness o devolvía `500` en métricas. Un probe mínimo contra una base temporal reprodujo `ERR_INVALID_ARG_TYPE` al construir `DatabaseSync`.

**Causa demostrada:** Node 24 no acepta pasar explícitamente `undefined` como segundo argumento. La rama normal había quedado como `new DatabaseSync(path, readOnly ? { readOnly: true } : undefined)`, por lo que el modo write fallaba aunque semánticamente pretendiera usar el constructor de un argumento.

**Corrección:** ambos owners usan dos ramas explícitas: read-only construye con `{ readOnly: true }`; modo normal usa `new DatabaseSync(path)` sin segundo argumento. El dashboard child sigue siendo read-only y el runtime normal conserva su inicialización/escritura habitual.

**Regresión/evidencia:** `logs/dashboard-final-gates-4.log` pasa TypeScript/build, HTTP liveness, seed persistido, worker reutilizable, Human Cockpit y `git diff --check`; liveness registró cero event-loop stalls. El restart live posterior quedó healthy y el primer snapshot real volvió en ~234 ms desde el last-good seed mientras el refresh frío seguía en background.

**Seguimiento:** mantener el constructor de un argumento para el modo normal y conservar el smoke aislado; no usar `undefined` como placeholder de options al envolver APIs nativas que distinguen aridad.

---

## 2026-09-25 — `tools:list sanity` exigía una tool Blender eliminada deliberadamente

**Estado:** Corregido en `scripts/verify-all.ps1`; gate integral final de Bridge 0.6.141 verificado con `ok=true`, `failedRequired=0` y exit `0`.

**Capa/owner:** Bridge posee su release verifier y la lista mínima de tools que `tools:list sanity` exige. El catálogo runtime y los contratos/regresiones de imágenes/Blender determinan la exposición vigente; el verifier no debe revivir herramientas retiradas intencionalmente.

**Síntoma observable:** el primer gate integral de 0.6.141 pasó doctor, check/build, smoke HTTP, dual-era, regresiones, routing latency, WAL, liveness, skill routing y docs, pero terminó `failedRequired=1` porque `tools:list sanity` reportó `missing tools: blender_store_reference_image` aunque el catálogo live/documentado tenía 175 tools coherentes.

**Causa demostrada:** `scripts/verify-all.ps1` conservaba una expectativa legacy. El incidente vigente del 2026-09-23 documenta que `blender_store_reference_image` fue eliminado completamente para evitar un segundo camino Base64, mientras `image_asset_import_files` quedó como transporte primario y `test-v060-tools.mjs` exige explícitamente la ausencia de la tool eliminada.

**Corrección:** la sanity list dejó de requerir `blender_store_reference_image` y ahora requiere `image_asset_import_files`; `image_asset_save` permanece sólo como fallback de compatibilidad. No se restauró ninguna tool Base64 ni se modificó el catálogo runtime para satisfacer el verifier.

**Regresión/evidencia:** la comprobación focal `verify-mcp-tools-list` pasó con `image_asset_import_files`, `image_asset_save` y `blender_setup_character_references`. Después, la ejecución durable `data/bridge-0.6.141-final-verify.log` completó todos los gates con exit `0`, `ok=true`, `failedRequired=0`; `tools:list sanity` pasó con el contrato corregido.

**Seguimiento:** cuando una tool se elimina deliberadamente, actualizar en la misma tanda las expectativas de sanity/release que la enumeran. La regresión de catálogo debe seguir distinguiendo transporte canónico y fallbacks, en vez de forzar compatibilidad con una superficie retirada.

---

## 2026-09-25 — Context Message receipt en 255 bloqueó `skill_route_plan` y `skill_bootstrap`

**Estado:** Corregido en MSSR 0.2.75, adoptado y verificado en el runtime live de Bridge 0.6.141.

**Capa/owner:** portable MSSR posee el schema y la transición del receipt de Context Messages; Bridge posee el host/control-plane que consume ese estado y expone route/bootstrap. La recuperación del inbox se realizó únicamente mediante la superficie host `mssr_context_ack`.

**Síntoma observable:** el receipt durable de `incident:docs-incidents.md` quedó con `selectedCount=255`. Tanto `skill_route_plan` como `skill_bootstrap` fallaban antes de abrir una ruta con `Number must be less than or equal to 255` en `deliveries[0].selectedCount`. Como las mutaciones normales requieren lifecycle MSSR, el host quedaba en un deadlock de control plane: no podía abrir la traza necesaria para ejecutar la adopción correctiva.

**Reproducción/evidencia:** `.mssr/runtime/context-inbox.json` mostraba el receipt exacto en 255. Cada nueva selección intentaba el siguiente conteo y 0.2.74 rechazaba el estado resultante. `mssr_context_ack` reconoció sólo `incident:docs-incidents.md`; inmediatamente después `skill_bootstrap` volvió a completar y permitió abrir la traza `mssr-20260925054833-988c28fd-699`, sin editar el inbox manualmente.

**Causa demostrada:** MSSR 0.2.74 permitía persistir `selectedCount=255` pero su schema validaba el mismo campo con máximo 255 después de incrementar. La transición válida de uso `255 -> 256` convertía por lo tanto un receipt previamente aceptado en un estado rechazado por el propio loader.

**Corrección:** MSSR 0.2.75 amplía el contrato portable para permitir el crecimiento del contador y saturarlo de forma segura en `Number.MAX_SAFE_INTEGER`. Bridge adopta el tarball exacto `mauroprime-mssr-0.2.75.tgz` (780,931 bytes; SHA-256 `3d7ea50a795b3eaf1ade3fe00be0f497c7891e46608e0d2efb6e7e1fafe1fec9`) y mantiene `mssr_context_ack` como recuperación explícita; no se añadió una segunda autoridad ni un fallback léxico.

**Regresión:** `scripts/test-mssr-context-receipt-count.mjs` ejecuta contra `node_modules/@mauroprime/mssr`, exige `255 -> 256` y saturación segura en `Number.MAX_SAFE_INTEGER`. También pasa `scripts/test-mssr-semantic-r4-adoption.mjs`. Tras el restart controlado del Bridge, un `skill_bootstrap` real volvió a completar sin el error del receipt.

**Seguimiento:** conservar la regresión en la cadena global de Bridge y la cobertura portable en MSSR. Si reaparece un bloqueo semejante, usar superficies control-plane explícitas para recuperación y verificar el receipt exacto; no editar `.mssr/runtime/context-inbox.json` a mano ni relajar R2 para saltar lifecycle.

---

## 2026-09-19 — `skill_context_next` no actualizaba el lifecycle RAM usado por R2 preflight

**Estado:** Corregido y cubierto por regresión en source/dist 0.6.138; adopción live pendiente al registrar esta entrada.

**Capa/owner:** Bridge posee la proyección host-local en RAM de una traza MSSR y el preflight previo a side effects. Portable MSSR sigue siendo la autoridad semántica del lifecycle; el Bridge sólo debe mantener su proyección sincronizada con resultados observables del mismo trace.

**Síntoma observable:** una traza podía mostrar evidencia durable con `routeCount > 0` y `missingRequiredSkills=[]` después de completar páginas de `skill_context_next`, mientras una mutación posterior era bloqueada por R2 como si no existiera una ruta/lifecycle completo. El fallo apareció al continuar R4: la evidencia de la traza era completa, pero el snapshot RAM del dispatcher conservaba obligaciones de la primera página.

**Causa demostrada:** `mssr-trace-context.observe(...)` actualizaba el lifecycle para `skill_route_plan`/`skill_bootstrap` y `skill_load`, pero no consumía los `loaded[]` devueltos por `skill_context_next`. La continuación quedaba persistida por MSSR, pero el coordinador RAM del Bridge no aplicaba esos skill loads; el preflight consultaba esa proyección incompleta.

**Corrección:** 0.6.138 procesa `skill_context_next` sólo cuando el resultado contiene una `traceId` válida y aplica cada `loaded=true` mediante `reduceMssrSkillLoadLifecycle(...)` sobre esa traza exacta. No se relaja `routePresent`, no se infiere completion desde historia y no se migra ownership.

**Regresión:** `scripts/test-mssr-trace-contract.mjs` crea dos required skills, verifica que la primera página deje una pendiente, prueba que una continuación con otra `traceId` no cambie la obligación, y luego exige que la continuación matching —incluido el forwarding del wrapper control `traceId`— deje `missingRequiredSkills=[]`. Además pasan `test:mssr-lifecycle-host-adoption`, `test:mssr-trace-owner-isolation` y `test:mssr-context-continuation`.

**Seguimiento:** completar gate integral, publicación y restart controlado de 0.6.138; después reintentar la mutación R4 que originalmente expuso el defecto.

---

## 2026-09-18 — El restart ack podía quedar vacío durante su publicación

**Estado:** Failure mode corregido y cubierto por regresión en source/dist 0.6.133; adopción live y readback del ack nuevo pendientes al registrar esta entrada.

**Capa/owner:** coordinación de restart del watchdog externo de `bridge-mcp`. El ack es evidencia host-owned de que el watchdog procesó una solicitud; no prueba por sí solo qué bytes/versiones quedaron adoptados.

**Síntoma observable:** después de la adopción controlada de Bridge 0.6.132, `.bridge-restart-request` había sido consumido y el nuevo PID/boot/version estaban probados de forma independiente, pero `.bridge-restart-ack` quedó en 0 bytes. `bridge_restart_status`/`bridge_health` lo proyectaban como `parseError` con texto vacío.

**Evidencia/reproducción:** el writer canónico `Write-RestartAck` serializaba el objeto y publicaba directamente sobre el destino con `Set-Content`. Ese patrón permite un estado intermedio observable con el archivo destino truncado antes de completar la escritura. La forma de fallo observada —archivo existente de 0 bytes— coincide exactamente con esa ventana; no existe evidencia retroactiva suficiente para demostrar qué interrupción concreta ocurrió durante el restart de 0.6.132.

**Causa demostrada:** la publicación directa no era atómica ni validaba/readbackeaba el JSON antes de reemplazar el ack anterior. Ese defecto de robustez sí está demostrado aunque el instante exacto que dejó vacío el archivo histórico no pueda reconstruirse.

**Corrección:** 0.6.133 escribe primero un archivo temporal UTF-8, lo parsea y exige `id`, `action` y `acknowledgedAt`; sólo entonces reemplaza el ack publicado, vuelve a leerlo, rechaza contenido vacío o identidad distinta y limpia cualquier temporal en `finally`.

**Regresión:** `scripts/test-bridge-regressions.ps1` conserva la prueba de lectura con BOM y añade `restart ack publish is non-empty, validated, and temp-clean`, que ejecuta el `Write-RestartAck` real extraído del watchdog, reemplaza un ack previo, valida JSON/id/action y exige cero temporales residuales.

**Seguimiento:** el restart controlado de 0.6.133 debe producir un ack parseable/no vacío cuyo `id` coincida con la request, además de verificar por separado package/source/dist/live, MSSR instalado, health y catálogo.

---

## 2026-09-17 — HTTP child exited y la recuperación carecía de evidencia externa suficiente

**Estado:** Hardening implementado y cubierto por regresión en 0.6.128; causa del exit original no resuelta. Adopción live pendiente al momento de registrar este incidente.

**Capa/owner:** lifecycle/supervisión del Bridge HTTP y watchdog externo. MSSR no posee ni debe reinterpretar el estado del proceso Node del host.

**Síntoma observable:** durante la investigación de cortes recurrentes, el watchdog detectó que el Bridge HTTP administrado había salido realmente (`process-exited`) y lo reemplazó. El túnel se recuperó después de alcanzar su propio umbral de readiness. No apareció un evento de crash de Node/Bridge correspondiente en Windows Application Event Log.

**Evidencia/reproducción:** rutas sospechadas por costo no reprodujeron starvation: Project Situation sobre 29 repositorios completó en ~136 ms con ~10,6 ms de gap máximo de timer; exploración agresiva de archivos se mantuvo alrededor de 13 ms. La regresión HTTP aislada con seis callers MCP sintéticos concurrentes (`project_context_load`/`skill_bootstrap`) mantuvo `/readyz` sin fallos, cero stalls nuevos y p95 ~1,3 ms. Por lo tanto no se atribuye el exit a MSSR, routing ni a esas rutas sin evidencia causal.

**Causa demostrada:** no resuelta. La debilidad demostrada era diagnóstica: `/status` comparte el event loop del HTTP sospechado y podía quedar inaccesible justo cuando el watchdog necesitaba evidencia antes de un restart; si el child ya había salido tampoco se conservaba explícitamente su exit code en el recovery evidence.

**Corrección:** 0.6.128 añade `scripts/bridge-process-diagnostics.ps1` y captura, desde el watchdog externo y antes de detener/reemplazar el HTTP, metadata acotada independiente del event loop: PID/parent, start/uptime, muestra CPU, memoria working/private, threads/handles y ownership del listener. `/status` pasa a ser evidencia suplementaria. Si el proceso administrado ya terminó, se intenta conservar su exit code. Se excluyen command-lines, output crudo, prompts y secretos.

**Regresión:** `test-v060-tools.mjs` valida wiring, orden pre-kill, ejecución del helper y ausencia de command-line metadata. `test-observability-http-liveness.mjs` somete un child aislado a persistencia + seis callers MCP sintéticos mientras sondea readiness y exige boot/PID estables, cero fallos y cero stalls adicionales. La suite aislada completa también pasa antes del versionado final.

**Seguimiento:** observar una futura recurrencia con el watchdog actualizado. Un recovery exitoso demuestra restauración del servicio, no la causa raíz. No ampliar timeouts ni culpar MSSR/ChatGPT/túnel sin correlacionar exit code, evidencia externa, event-loop diagnostics y métricas de transporte.

---
## 2026-09-16 — `bridge_verify_all` dejó descendientes vivos tras timeout y restart

**Estado:** Lifecycle de background jobs corregido en source/dist 0.6.124; adopción live y gates finales pendientes. La inestabilidad HTTP/readiness recurrente observada durante la investigación permanece como incidente separado no resuelto.

**Capa/owner:** Bridge posee procesos, terminal/job manager, timeout/termination, host observability y Bridge Notices. MSSR no posee ni debe reinterpretar estado de procesos del host.

**Síntoma observable:** un `bridge_verify_all` cruzó `timeoutMs=600000` y quedó `timedOut=true` mientras un descendiente `node scripts/test-delegated-mssr-route-project.mjs` continuaba consumiendo CPU. Tras un auto-restart HTTP por readiness, el job manager en RAM desapareció pero el árbol de regresiones sobrevivió como huérfano. Se observaron además 502/restarts posteriores sin ese huérfano, por lo que no se atribuye toda la inestabilidad HTTP a este incidente.

**Evidencia:** se reconstruyó la ascendencia exacta del viejo árbol desde el leaf PID 7716 hasta el subtree de regressions y se cerró sólo ese árbol con readback de cero procesos restantes. El mismo `test-delegated-mssr-route-project.mjs`, ejecutado luego de forma aislada, pasó en ~4 s con exit 0.

**Causa demostrada:** el timeout de `bridge_verify_all` marcaba `timedOut` y enviaba `SIGTERM` sólo al wrapper/root. En Windows eso no prueba terminación del árbol. Además, un restart del runtime pierde el registry de jobs en memoria, por lo que descendientes supervivientes dejan de ser direccionables por `jobId`.

**Corrección:** 0.6.124 separa deadline de terminación. `bridge_verify_all` y `work_begin` usan `timeoutAction=observe` por defecto; el deadline emite Notice y conserva el proceso para inspección. `terminal_start` conserva `terminate` por compatibilidad. `work_peek`/`terminal_read` exponen progreso, contadores y árbol sanitizado; stop/terminate explícito usa terminación de árbol. Notices/telemetría no guardan command-lines crudas ni output.

**Regresión:** `scripts/test-background-job-observability.mjs` prueba timeout-alive, árbol sanitizado, finalización exit 0 después del deadline y timeout duro explícito. `scripts/test-v060-tools.mjs` y el delegated-route fixture aislado pasan.

**Seguimiento:** investigar por separado los reinicios HTTP/readiness recurrentes que continúan ocurriendo sin el árbol huérfano; no asumir causa por correlación.

---
## 2026-08-22 — `skill_bootstrap` desbordaba el sobre y omitía contexto aceptado

**Estado:** Corregido y verificado en source/dist; adopción live pendiente de restart coordinado.

**Capa/owner:** MSSR portable posee el orden, las obligaciones y el cursor de paginación; Bridge posee el sobre de respuesta, estado efímero, herramienta `skill_context_next`, observabilidad y contrato ChatGPT Web.

**Síntoma observable:** una selección de varias skills podía superar el contexto útil del host. `maxContextChars` limitaba sólo el texto procedural, mientras la ruta, metadata y contexto de proyecto agrandaban la respuesta total. ChatGPT Web podía recibir una respuesta incompleta sin una obligación determinista de continuar y terminar una tarea habiendo omitido partes aceptadas.

**Reproducción/evidencia:** la regresión crea cuatro skills descubiertas con cores exactos de 5.000, 6.504, 5.298 y 6.508 caracteres: 23.310 seleccionados contra un sobre de 18.000. También altera un cursor, reutiliza uno consumido y cambia bytes seleccionadas para probar stale detection. No se almacena texto procedural ni el cursor en telemetría.

**Causa demostrada:** el planner anterior era one-shot, confundía el presupuesto procedural con el tamaño total serializado y, en `host-gated`, Bridge relabelaba como requeridas todas las skills elegibles. Los notices podían advertir overflow, pero no eran un canal capaz de entregar las unidades faltantes.

**Corrección:** MSSR 0.2.53 aporta páginas deterministas con obligaciones `required|accepted`, cursor opaco ligado a bytes/orden/presupuesto, bloqueo explícito para unidades indivisibles y deduplicación core/módulo preservada. Bridge 0.6.114 adopta ese paquete, devuelve `partial|complete`, `mustContinue`, `remaining`, tamaño exacto de respuesta y `nextAction`; `skill_context_next` consume el cursor en RAM con TTL, revalida fuentes y encadena hasta completar. Los notices quedan como recuperación de una continuación abandonada. El dashboard agrega presupuesto/continuidad por traza sin cursores ni contenido.

**Regresión:** `scripts/test-mssr-context-continuation.mjs` exige respuesta total <=18.000 por página, entrega exacta sin duplicados, separación required/accepted, rechazo tampered/stale/consumed y finalización en una llamada cuando contexto y envelope lo permiten. Las pruebas portables de MSSR cubren además una unidad indivisible mayor que la página.

**Seguimiento:** regenerar catálogo/documentación y ejecutar verificación Bridge completa antes de proponer restart. Un restart o publicación live requiere autorización separada y readback de versión/tools.

## 2026-08-20 — Sesiones MCP legacy rotativas se acumulaban hasta el hard cap

**Estado:** Corrección de source/dist implementada y verificada de forma aislada; adopción live pendiente de una ventana de restart coordinada. El runtime HTTP actualmente cargado no fue reiniciado durante esta corrección.

**Capa/owner:** lifecycle del transporte HTTP legacy de `bridge-mcp` (`src/http.ts`), usado por ChatGPT Web. La continuidad/capacidad de otros hosts como Codex pertenece a MSSR y a sus adapters locales; no se resuelve en este lifecycle HTTP.

**Síntoma observable:** ChatGPT Web inicializaba un transport legacy nuevo por operación y luego no reutilizaba esa sesión. En live se observó `39 requests / 13 sessions`, luego `48 / 16` y `57 / 19`, con casi todas las sesiones inactivas; el patrón era exactamente ~3 requests por sesión. Con `SESSION_IDLE_MS=30 min` el pool terminaba clavado en 64 y el reclaim sólo reaccionaba al hard cap. Durante presión de memoria concurrente el watchdog registró tres timeouts de `/readyz` y reinició correctamente sólo el child HTTP; esa coincidencia no demuestra que las 64 sesiones fueran por sí solas la causa del timeout.

**Causa demostrada:** el lifecycle asumía que una sesión inicializada podía merecer 30 minutos de retención aunque el caller la abandonara. El reclaim de 15 s existía sólo como reacción cuando `MAX_SESSIONS=64` ya estaba lleno: se cerraba una sesión vieja y la siguiente inicialización volvía inmediatamente a 64. Además, inicializaciones concurrentes podían comprobar capacidad antes de reservar `transportsCreating`, dejando una carrera potencial sobre el hard cap.

**Corrección:** política de dos niveles para el adapter HTTP de ChatGPT Web: `BRIDGE_MCP_HTTP_SOFT_SESSION_LIMIT=16` como objetivo estable, `MAX_SESSIONS=64` como margen de ráfaga, y reclaim sólo de sesiones inactivas que superen la gracia existente de 15 s. Sesiones activas o recientes no se recuperan; sin presión se conserva la compatibilidad idle de 30 min. La reserva de capacidad de transports nuevos se serializa sólo durante admisión para que inicializaciones paralelas respeten estrictamente el hard cap. `/status` expone límites y contadores de reclaim. No se añadió ninguna heurística por Edge/Chrome; Codex queda fuera de este contrato y continúa bajo MSSR/adapters locales.

**Regresión:** `npm run check` y `npm run build` pasan. `scripts/test-mcp-dual-era.mjs` conserva el protocolo moderno sessionless, demuestra que una sesión legacy genuinamente reutilizada sigue válida tras superar la gracia bajo baja presión, y que 8 sesiones rotativas se reducen al soft limit de prueba 4 con 5 reclaims preventivos y 0 hard-cap reclaims. Un segundo servidor aislado recibe 12 `initialize` concurrentes con `max=4`: admite exactamente 4, rechaza 8 con `503` y termina con 4 sesiones; el resultado fue repetible. El watchdog PowerShell parsea y `git diff --check` pasa.

**Seguimiento:** en la próxima ventana controlada de adopción, reiniciar sólo el Bridge HTTP y verificar `/status` live: el pool debería mantenerse cerca del soft limit bajo tráfico rotativo en vez de permanecer en 64. Si reaparecen timeouts de readiness con el pool acotado, investigar event-loop/recursos como causa independiente.

---

## 2026-08-20 — Workspace snapshots llenaban el límite global por falta de retención

**Estado:** Resuelto y verificado en Bridge `0.6.112`. El runtime live adoptó la versión mediante restart coordinado del watchdog y la verificación integral cerró con `failedRequired=0`.

**Síntoma observable:** `workspace_snapshot` empezó a fallar repetidamente durante trabajo paralelo en varios proyectos. El almacén real llegó a **125 snapshots** y **1,071,863,843 / 1,073,741,824 bytes (99.83%)**, dejando ~1.8 MiB libres.

**Causa demostrada:** `workspace_snapshot` serializaba creación y aplicaba una cuota global de 1 GiB, pero no existía ninguna política de retención. Cada snapshot guarda copias reales de archivos además del manifiesto, por lo que generaciones históricas válidas se acumulaban indefinidamente entre repositorios.

**Corrección:** la creación de snapshots agrupa historial por `sourceRoot` normalizado y conserva como máximo los **2 snapshots completos más recientes** (rollback-capable) más **1 snapshot truncado diagnóstico**. Los truncados no desplazan fallbacks completos. Sólo manifiestos válidos pueden ser podados automáticamente; directorios inválidos se preservan para revisión. La cuota global se evalúa contra el tamaño estable proyectado tras retención, de modo que un reemplazo nuevo puede verificarse antes de retirar el fallback completo más viejo.

**Regresión:** `scripts/test-workspace-snapshot-storage-quota.mjs` cubre rotación de tercera generación, creación concurrente serializada, reemplazo con pico transitorio sobre cuota pero estado final bajo cuota, aislamiento entre proyectos, truncados y rechazo real de cuota sin pérdida de los fallbacks retenidos. `test-v060-tools` conserva diff/rollback/path-tamper existentes.

**Evidencia live:** la primera creación con la política nueva podó **87 snapshots válidos antiguos**. El almacén pasó de **125 snapshots / 1,071,863,843 bytes (99.83%)** a **39 snapshots / 608,088,558 bytes (56.63%)**, quedó con **465,653,266 bytes libres**, **0 directorios inválidos** y una reducción neta de **463,775,285 bytes (~442 MiB)**. `bridge_verify_all` sobre `0.6.112` pasó doctor, typecheck/build, HTTP smoke, MCP dual-era, regresiones completas, 218 casos de routing, tools-docs, watchdog, métricas y tools/list con `failedRequired=0`.

**Seguimiento:** Git sigue siendo la historia principal de repositorios; los workspace snapshots son fallbacks temporales para working trees, archivos no trackeados y proyectos sin Git. El límite agregado de 1 GiB permanece como última barrera.

---

## 2026-08-19 — Architecture Impact podía omitirse al rotar la instancia MCP de ChatGPT Web

**Estado:** Corregido y verificado en Bridge `0.6.111` con prueba live y regresión cross-instance.

**Capa/owner:** continuidad host de workflow/project root en `bridge-mcp`; las semánticas Architecture Impact siguen perteneciendo a MSSR.

**Síntoma observable:** una mutación estructural real desde ChatGPT Web permanecía en la misma traza/workflow pero no emitía `mssr-architecture-impact-review`. El test original usando una sola instancia MCP pasaba, mientras el flujo HTTP real podía rotar la instancia entre bootstrap y writer.

**Causa demostrada:** `startsNewRoute` borraba `sessionWorkflowKeys` aunque la nueva ruta trajera un `workflowKey` explícito. La misma instancia podía recuperar el workflow desde su traza local y ocultar el defecto; una instancia MCP posterior conservaba la sesión host pero ya no podía resolver el workflow/root scoped, por lo que Architecture Impact no preparaba un plan.

**Corrección:** una ruta nueva conserva su workflow explícito como workflow actual de la sesión; el writer resuelve root en orden `workflow explícito -> workflow process-wide de sesión -> traza activa -> fallback local`. La autorización y la semántica Architecture Impact no cambian.

**Regresión:** `test:architecture-impact-host-adoption` rota deliberadamente entre dos `createBridgeServer()` con la misma host session: la primera instancia hace `project_context_load`/bootstrap y la segunda ejecuta un writer sin `projectRoot`/`workflowKey`; debe emitir REVIEW. Tras revisión explícita del baseline, una restauración exacta no debe emitir un REVIEW nuevo. La misma secuencia fue verificada desde ChatGPT Web vivo.

**Seguimiento:** mantener workflow/root continuity process-wide para rotación HTTP/MCP. Las mutaciones arbitrarias de shell siguen fuera de cobertura hasta disponer de receipts/diffs confiables.

---
## 2026-08-19 — Una traza MSSR mezclaba proyectos/workflows independientes por continuidad de sesión

**Estado:** Corregido, adoptado y verificado en runtime `0.6.109`; restart HTTP controlado ack `66c3d781-4c79-466d-82ca-aa7d5ddf056f`, doctor posterior PASS.

**Capa/owner:** coordinación de trazas, atribución de métricas y recovery persistido de `bridge-mcp`. El contrato portable MSSR no era la causa: el defecto estaba en la semántica host de recuperación implícita.

**Síntoma observable:** la evidencia de una traza podía acumular más de un proyecto/workflow independiente —caso real observado: trabajo MSSR mezclado con Smartwatch— aunque el segundo trabajo debía tener otro owner. `identity.projects`/`workflowKeys` quedaban contaminados y esa atribución podía llegar a métricas, mantenimiento y learning observe-only.

**Causa demostrada:** tres caminos daban demasiado peso a continuidad local/de sesión: `localTraceId` podía reutilizarse sin comprobar owner; el recovery shared-memory aceptaba una única candidata antes de validar proyecto; y `findPersistedMssrTraceCandidates()` dejaba de filtrar por proyecto cuando existía `sessionKey`. Además `MssrTraceHostContext` no transportaba `workflowKey`, por lo que el host no podía usarlo como frontera explícita.

**Corrección:** project/workflow conocidos forman el owner compatible de una traza; `sessionKey` queda sólo como pista de continuidad. Recovery implícito local, RAM y SQLite rechaza mismatches conocidos. `bridge-server` propaga `workflowKey` y un cambio explícito de workflow/proyecto separa la próxima ruta. Un `traceId` explícito conserva la selección deliberada de una traza concreta. Los repos/cwd auxiliares dentro del mismo workflow siguen perteneciendo a la traza activa y se registran como `related_project`, sin reemplazar el owner primario.

**Regresión:** `scripts/test-mssr-trace-contract.mjs` prueba rotación de sesión con mismo owner, rechazo cross-project, rechazo cross-workflow, recovery SQLite con owner exacto y mismatch, y un flujo end-to-end A→B en una misma sesión. El último `npm run build && node scripts/test-mssr-trace-contract.mjs` terminó exit 0 con `correlatedRouteLoadCoverage=100`, `requiredLoadCompliance=100`, `orphanLoadEvents=0` y evidencia A/B aislada por proyecto/workflow.

**Seguimiento:** mantener la misma compatibilidad de owner en cualquier futuro recovery/adapter de trazas. El learning histórico sigue `observe-only`; datos viejos contaminados no se convierten en autoridad ni routing influence.

---

## 2026-08-16 — El watchdog reinició correctamente pero adoptó un `dist` stale

**Estado:** Corregido y verificado en runtime vivo `0.6.102`.

**Capa/owner:** build/release adoption de `bridge-mcp`; la continuidad/restart pertenece al watchdog, pero la identidad de bytes ejecutables pertenece al gate de build/release.

**Síntoma observable:** después del primer restart controlado de 0.6.102, el ack confirmó `restart-http` sin request pendiente, pero `bridge_health` y Runtime Health seguían reportando Bridge `0.6.101`.

**Evidencia causal:** `package.json` y `src/config.ts` declaraban `0.6.102`, mientras una lectura directa de `dist/config.js` devolvió `SERVER_VERSION=0.6.101`. El watchdog no falló: relanzó correctamente el ejecutable disponible.

**Causa demostrada:** `src/config.ts` se corrigió después de un preflight de versión, pero el artefacto compilado no se reconstruyó antes del primer restart. El gate había probado fuente/package y tests previos, no la identidad final de `dist` inmediatamente antes de adopción.

**Corrección:** reconstruir, comprobar explícitamente `package=source=dist=0.6.102`, repetir sólo los gates ejecutable-sensibles y solicitar un segundo restart HTTP. El segundo request `9771a358-210e-4a50-b281-381583d3e1ad` fue reconocido por el watchdog y levantó PID `26820`, boot `d4ce874c-d2bb-4f55-8458-fec3b8a7a719`, versión `0.6.102`, con túnel preservado `live/ready`.

**Regresión:** el preflight `test-bridge-regressions.ps1` valida consistencia de fuentes de versión; además el contrato durable exige ahora comparar package/source/compiled/live antes de considerar adoptada una release. Un 502 transitorio durante el segundo corte no provocó un tercer restart: ack + runtime readback demostraron éxito.

**Seguimiento:** C2c debe generalizar este caso junto con Context Plane freshness y `project_change_consistency` para proyectar mismatches explícitos entre memoria/receipt, autoridad canónica, paquete, artefacto compilado y runtime vivo.

---
## 2026-08-12 — El host de ChatGPT omitió tools con `openai/fileParams` aunque el runtime las exponía

**Estado:** Mitigado y verificado en runtime vivo; metadata operativa corregida para `0.6.80`.

**Capa/owner:** frontera entre catálogo directo del host ChatGPT y runtime MCP de `bridge-mcp`; la mitigación local pertenece a `media_review_ingest`.

**Síntoma observable:** después de publicar y reiniciar `0.6.78`, `bridge_health` mostró 143 tools y `media_review_ingest` estaba presente con `_meta["openai/fileParams"]=["files"]`, pero el catálogo directo observable de la conversación conservó sólo 127/143. Entre las 16 ausentes estaban tanto `media_review_ingest` como la preexistente `image_asset_import_files`, por lo que el adjunto de video no podía cruzar por el mecanismo especial de file parameters aunque los wrappers siguieran viendo la tool runtime.

**Reproducción mínima/evidencia:** `bridge_connector_catalog_compare` con las 127 tools observables reportó cobertura directa 88.81% y listó ambas tools de file parameters como `absentDirectly`. `bridge_tool_schema(media_review_ingest)` confirmó el schema runtime correcto. El wrapper `bridge_tool_action` no puede fabricar un `download_url/file_id` autorizado por ChatGPT, por lo que wrapper reachability no equivale a file-parameter transport.

**Causa demostrada:** la selección/actualización del catálogo directo pertenece al host de ChatGPT y puede quedar detrás del runtime MCP después de un restart. Bridge no puede inspeccionar ni forzar esa selección. No hubo evidencia de un schema `openai/fileParams` incorrecto ni de una falla del procesador multimedia.

**Mitigación aplicada:** `media_review_ingest` acepta exactamente una fuente `files` o `localPath`. `files` conserva el transporte autorizado cuando el host lo expone; `localPath` permite a ChatGPT vía Bridge, Codex y otros clientes procesar el mismo medio si ya existe en MauroPrime, sin Base64 ni fileParams. En ambos casos se crea una working copy verificada antes del análisis. `bridge_connector_catalog_compare` sigue siendo el diagnóstico de drift; reabrir el connector o iniciar un chat nuevo sigue siendo la recuperación para adjuntos que sólo existen en ChatGPT.

**Regresión:** `test-media-review-ingest.mjs` cubre el camino fileParam, el nuevo camino `localPath`, rechazo de doble/ninguna fuente, preservación del archivo original y cleanup de la working copy. El caso real `D:\Grabaciones de pantall\Grabación de pantalla 2026-08-11 205859.mp4` produjo 102.133 s de timeline, 30 ventanas estabilizadas de voz, 31 silencios, 18 cambios visuales, 14 grupos ASR y 1219 caracteres reconocidos sin warnings.

**Verificación runtime:** `0.6.79` procesó el MP4 real por `localPath` a través de `bridge_tool_action` en 15.514 s: source SHA-256 `305cec809f1b2e270784a1b02a316bcfd5d14140a912081d8aac164643184c5b`, 102.133333 s, actividad acústica a 30 ms, 223/224 ventanas crudas sonido/quietud, 30/31 ventanas estabilizadas voz/silencio, 14 grupos ASR, 27 frames periódicos, 18 keyframes visuales, previews adjuntos y cero warnings. `bridge_tool_schema` expuso correctamente `files | localPath`; esa lectura también reveló que `metadata.usage.prerequisites` había quedado stale de v1, por lo que se corrigió en el patch siguiente.

**Seguimiento:** conservar como límite de producto que Bridge no puede garantizar que una tool con file parameters sea seleccionada directamente por cada conversación. No crear un transporte Base64 paralelo cuando `localPath`, `files` o las tools binarias genéricas existentes ya resuelvan el movimiento de bytes.

---


## 2026-08-10 — Un único fallo transitorio de readiness provocaba autorestart y 502 aguas arriba

**Estado:** Corregido y verificado en runtime vivo.

**Capa/owner:** watchdog HTTP/autorecovery de `bridge-mcp`, con endurecimiento adicional del transporte de trabajo y observabilidad.

**Síntoma observable:** ChatGPT Web recibía `502 Bad Gateway` de forma intermitente aunque el Bridge local volvía a responder inmediatamente. El parseo estructurado de `bridge-events.jsonl` para el 8–10 de agosto no encontró respuestas internas `502` ni `Bad Gateway`; sí mostró una etapa con muchos reinicios y llamadas síncronas largas.

**Reproducción mínima y evidencia causal:** durante un `bridge_verify_all` en background se hizo una consulta pequeña de schema. Esa consulta recibió un `502`; inmediatamente después `bridge_health` mostró un ack `auto-restart-http-not-ready` a `2026-08-10T19:52:17.6881537Z`. El túnel permaneció `live/ready`, demostrando que el corte coincidió con la destrucción/recreación del HTTP Bridge y no con el tamaño de esa respuesta.

**Causa demostrada:** `start-bridge-http-watchdog.ps1` reiniciaba destructivamente el HTTP Bridge ante el primer `Test-HttpText /readyz` fallido. Bajo carga, una demora transitoria del probe de tres segundos era suficiente para matar un proceso todavía vivo y abrir una ventana de 502 en el control plane.

**Contribuyentes corregidos:** `work_once` permitía requests síncronas de 77–120 s; `bridge_verify_all` retenía una sola request durante suites de ~100–160 s; `bridge_metrics_summary` no acotaba la cardinalidad de `agentProfiles`; `mssr_trace_evidence` podía devolver hasta 2000 eventos; después de la migración a `D:` el túnel dependía de un profile-dir legacy implícito y los launchers todavía conservaban rutas `C:\dev`.

**Corrección:** el watchdog exige tres fallos consecutivos de readiness mientras el proceso siga vivo y sólo recupera inmediatamente cuando el proceso realmente murió; el ack distingue `process-exited` de `readiness-threshold`. `bridge_verify_all` ejecuta el gate como job background consultable con `bridge_verify_status`; `work_once` queda limitado a 45 s; métricas/evidencia se acotan; Startup y launchers usan `D:\Dev\bridge-mcp`; el túnel recibe `--profile-dir` explícito y la API key User se reinyecta al proceso hijo.

**Regresión:** el mismo full gate que produjo el 502 se repitió durante `160803 ms`, incluyendo `98962 ms` de regresiones pesadas, mientras consultas MCP pequeñas siguieron respondiendo. Terminó `ok=true`, Bridge conservó PID `5640` y boot `caeae28b-837f-495c-a2ea-b5ea2bff1f87`, y no apareció un nuevo ack automático. Un restart controlado sólo del túnel cambió PID `23272 -> 13892`, arrancó desde `D:` con el profile-dir explícito y preservó el Bridge.

**Seguimiento:** conservar el debounce como contrato del watchdog y tratar respuestas enormes o jobs largos como riesgos separados de transporte, no como explicación automática de futuros 502. El catálogo directo del host puede seguir detrás del runtime; los wrappers cubren esa diferencia hasta que el host refresque su catálogo.


## 2026-08-09 — La proyección del Bridge descartaba dimensiones del intent MSSR

**Estado:** Corregido y verificado en source; pendiente de publicación/restart del runtime vivo.

**Capa/owner:** adaptador de observabilidad `bridge-mcp` y contrato portable de telemetría en `@mauroprime/mssr`.

**Síntoma observable:** Codex/OpenCode podían clasificar `domains`, `actions`, `artifacts`, `needs`, `signals`, `risk` y `ambiguity`, pero el Bridge persistía solamente `signals` y `ambiguity`. Las rutas Web directas tenían la misma pérdida, impidiendo agregados confiables por dimensión.

**Reproducción mínima:** emitir una ruta `mssr-telemetry-v1` con `route.intent` completo, ingerirla por `/api/mssr/events` y leer el JSONL aislado; antes de la corrección no existía `details.intent`.

**Causa demostrada:** las funciones de proyección construían manualmente `details` con dos campos del intent aunque el router ya producía el objeto canónico completo.

**Corrección:** MSSR incorpora un intent de telemetría aditivo y acotado más `analyzeMssrTelemetry`; Bridge conserva exclusivamente las siete dimensiones canónicas, omite `summary` y expone `intentAnalysis` con candidatos de revisión por señal recurrente o carga requerida faltante.

**Regresión:** `scripts/test-telemetry-analysis.mjs`, `scripts/test-mssr-http-telemetry.mjs` y `scripts/test-v060-tools.mjs` validan privacidad, compatibilidad legacy, deduplicación, umbrales, persistencia externa y rutas Web directas.

**Seguimiento:** publicar ambos repositorios y verificar el runtime vivo antes de considerar disponibles los nuevos campos en el dashboard/API de producción.

## 2026-08-08 — OpenCode no aparecía en MSSR y Errores perdía cada letra `s`

**Estado:** Corregido, publicado y verificado en runtime vivo `0.6.74`.

**Capa/owner:** transporte HTTP y proyección dashboard de `bridge-mcp`; contrato de host compartido en `@mauroprime/mssr`.

**Síntoma observable:** OpenCode estaba conectado al facade MSSR portable, pero el dashboard tenía cero rutas atribuibles a OpenCode. En la pestaña Errores, la API y SQLite conservaban los mensajes, mientras el DOM quitaba todas las letras `s`.

**Reproducción mínima:** el provider dinámico ejecutaba sólo `tools/list`, por lo que ninguna ruta/checkpoint salía del proceso OpenCode. El HTML servido contenía `replace(/s+/g, ' ')` aunque la fuente TypeScript mostraba `replace(/\s+/g, ' ')` dentro de un template literal.

**Causa demostrada:** no existía un sink persistente entre el adaptador standalone y el observatorio; OpenCode además usaba el caller genérico `other`. En el dashboard, la barra invertida del regex no estaba doblemente escapada para sobrevivir el template literal exterior.

**Corrección:** Bridge recibe `mssr-telemetry-v1` mediante `POST /api/mssr/events`, token local, límite de 64 KiB, schema estricto, validación lifecycle y deduplicación. Proyecta `opencode-local` y conserva sólo metadata acotada. El regex ahora se emite como `/\s+/g`. Ningún idle o exit crea outcomes.

**Regresión:** `scripts/test-mssr-http-telemetry.mjs` prueba proceso fresco, 401 sin token, aceptación/deduplicación autenticada, 0 outcomes antes del checkpoint explícito, superficie OpenCode, outcome explícito y HTML servido. `scripts/test-bridge-http.ps1` repite token y escaping contra runtime vivo.

**Seguimiento:** MSSR y Bridge quedaron publicados; el runtime `affe8242-72df-4d61-8ef8-5d0864107436` pasó el smoke HTTP vivo. La ruta del adaptador OpenCode `mssr-opencode-e0fb7eef-bf3f-4250-aab4-ce23e10c3bb0` llegó al dashboard con caller `opencode-local`, verificación, persistencia y outcome `closed-success`. El proceso de modelo Terra no llegó a ejecutar el agente por credenciales externas (balance OpenCode y API key OpenAI), por lo que modelo y esfuerzo se conservan honestamente como no expuestos.

---

## 2026-08-08 — Studio cerrado degradaba rutas MSSR ajenas a Roblox

**Estado:** Corregido, publicado y verificado en runtime vivo `0.6.73`.

**Capa / owner:** discovery de providers y adaptación MSSR en `src/integrations/roblox-mcp-client.ts` y `src/tools/skill-catalog-tools.ts`.

**Síntoma:** con Roblox Studio cerrado, `skill_route_plan` y `skill_bootstrap` incluían `sourceHealth.roblox.status=degraded` y un warning en tareas Git/código que no requerían Roblox.

**Reproducción mínima:** conservar el catálogo last-known, cerrar Studio y planificar una ruta estructurada con `domains=[git,coding]`. Antes del fix la respuesta incluía salud/warnings Roblox; una ruta explícitamente Roblox y la ruta ajena producían la misma atención de provider.

**Causa:** el discovery no bloqueante reutilizaba metadata cacheada intencionalmente, pero la clasificaba como fallo vivo `degraded`; además todas las rutas consultaban Roblox por defecto aunque un intent estructurado excluyera ese dominio.

**Corrección aplicada:** la metadata last-known usada sólo para discovery se clasifica como `cached` sin warning global. Las rutas estructuradas no Roblox omiten esa fuente opcional; las rutas Roblox conservan el gate vivo y proyectan `catalog-degraded` hasta que Studio responda.

**Regresión:** `test-v060-tools.mjs` exige `cached` sin warning, ausencia total de `sourceHealth.roblox` en una ruta Git/código y ausencia de warnings Roblox. `test-mssr-system-awareness.mjs` exige que `cached` siga siendo degradado dentro de una ruta Roblox. La suite completa pasó.

**Persistencia:** Bridge `c5e15eb4477db496ee5b03f64858a7562ef8ee57`, publicado con HEAD, tracking y ref remota directa coincidentes. Reinicio HTTP `6a07b468-d44e-4359-b37b-5806f0cd5d25` confirmado; runtime `0.6.73` live/ready.

**Seguimiento:** cerrado. Studio cerrado es normal fuera del dominio Roblox; dentro de Roblox debe seguir requiriéndose evidencia viva antes de ejecutar.

---

## 2026-08-07 — Outcome MSSR exitoso aceptado con close/maintenance obsoleto

**Estado:** Corregido, publicado y verificado en runtime vivo `0.6.67`.

**Capa / owner:** lifecycle de trazas MSSR en `src/mssr-trace-context.ts` y reconstrucción observable en `src/mssr-observatory.ts`.

**Síntoma:** una traza podía completar `close -> maintenance`, reanudarse después, persistir trabajo adicional y aun así registrar `status=success` sin repetir `close -> maintenance`. La skill de mantenimiento sí había sido seleccionada; el cierre previo simplemente había quedado obsoleto.

**Reproducción mínima:** `close + maintenance -> resume -> persistence -> outcome(success)`. Antes del fix el outcome era aceptado. Después del fix el mismo intento devuelve `mssr-success-outcome-blocked-stale-close` hasta ejecutar un close/maintenance nuevo.

**Causa:** el coordinador conservaba skills requeridas/cargadas y estado `closed`, pero no una generación de lifecycle que relacionara el último trabajo/persistencia con el último close y maintenance. La reconstrucción desde SQLite/JSONL tampoco preservaba esa frescura.

**Corrección aplicada:** se añadieron `maintenanceRequired`, `lifecycleRevision`, `closeRevision` y `maintenanceRevision`; replans no-close y persistence invalidan cierres previos, mientras un `phase_completed` de maintenance sólo sella la generación del close actual. `partial`, `failed` y `skipped` siguen siendo registrables. El estado se reconstruye desde eventos existentes, sin migración de DB ni hard-codear el nombre de una skill.

**Regresión:** `test-mssr-trace-contract.mjs` cubre el caso rojo, recuperación con close fresco y reconstrucción tras pérdida de memoria del coordinador; `test-delegated-mssr-route-project.mjs` migra el flujo nominal. `npm run test:regressions` pasó completo. En el Bridge vivo, la traza `mssr-20260807175750-4dfea939-84f` fue bloqueada deliberadamente tras la última persistence con `lifecycleRevision=4`, `closeRevision=0`, `maintenanceRevision=0`.

**Persistencia:** MSSR `6669d92f4842ce50a0e4991bd2eb69cffe223519`; Bridge `6eebd2016e68233bd94f61032b2b3045c1bd2a27`; ambos publicados y verificados por HEAD, tracking ref y ref remota directa.

**Seguimiento:** cerrado para `trace-contract-v1`. Mantener la invariancia: cualquier trabajo o persistence posterior al último close/maintenance exige un nuevo close antes de `outcome(success)`.

---

## 2026-07-25 — Guía propuesta aunque existía una skill propietaria

**Estado:** Corregido y verificado en el servicio vivo `0.6.14`.

**Capa / owner:** `src/tools/workflow-guide-tools.ts` y catálogo de skills del Bridge.

**Síntoma:** `project_context_load` y `workflow_guide_recommend` devolvían `propose_new` para una auditoría post-iteración, aunque `skill-maintenance-loop` ya cubría ese objetivo.

**Reproducción mínima:**

```text
Cuando terminemos una iteración larga registra los incidentes, bugs y fricción y arregla la skill propietaria.
```

**Causa:** `recommendGuide()` sólo comparaba workflow guides. La ausencia de una guía de dominio se interpretaba como ausencia de una capacidad reusable, sin consultar el catálogo de skills.

**Corrección:**

- el recomendador consulta skills Codex existentes;
- una coincidencia fuerte devuelve `use_existing_skill` y el nombre de la skill;
- `propose_new` queda reservado para tareas sin guía ni skill propietaria;
- las instrucciones del servidor ordenan usar `skill_load` para esa acción.

**Regresión:** `scripts/test-v060-tools.mjs` crea un catálogo aislado con `skill-maintenance-loop` y exige `use_existing_skill`.

**Seguimiento:** cerrado; `project_context_load` vivo devolvió `use_existing_skill` para `skill-maintenance-loop`.

---

## 2026-07-25 — Snapshot legacy sin manifiesto resoluble

**Estado:** Mitigado y diagnosticado; origen histórico atribuido a drift de versión.

**Capa / owner:** `src/tools/workspace-tools.ts`.

**Síntoma:** `workspace_diff` falló con `ENOENT` al buscar:

```text
C:\dev\bridge-mcp\data\workspace-snapshots\snapshot_1785002749168_19\manifest.json
```

**Evidencia:** el ID usa el formato histórico `snapshot_<timestamp>_<counter>`. La fuente y el servicio actuales generan IDs `YYYYMMDDhhmmss_<uuid>`; un snapshot actual (`20260725184413_e7bbb112-909`) fue creado, listado y comparado correctamente.

**Causa:** drift entre una implementación viva anterior y el contrato actual. No hay evidencia de que el escritor actual elimine manifiestos después de devolver éxito.

**Corrección:**

- `manifest.json` se escribe mediante archivo temporal y `rename` atómico;
- el manifiesto se lee y valida antes de devolver `created: true`;
- la respuesta incluye `verified: true` y `manifestPath`;
- IDs legacy o manifiestos ausentes devuelven una explicación accionable para crear un snapshot nuevo con el Bridge vivo actual.

**Regresión:** la suite exige readback inmediato, diff estable de un snapshot recién creado y error descriptivo para el ID legacy.

**Seguimiento:** cerrado; el servicio vivo creó `20260725191925_4e39507b-e51`, devolvió `verified: true` y produjo un diff estable.

---

## 2026-07-25 — Error de edición lineal detectado por readback

**Estado:** Corregido durante la misma iteración.

**Capa / owner:** operación de edición con `edit_lines`.

**Síntoma:** una sustitución por rangos duplicó `localIntentPatterns` y eliminó líneas vecinas de `skillScore()`.

**Causa:** el rango se calculó con números de línea previos y abarcó más contenido que el bloque previsto.

**Corrección:** lectura inmediata del fragmento, restauración explícita de los bloques afectados y compilación TypeScript antes de continuar.

**Regresión procedural:** para archivos que cambiaron desde la última lectura, preferir `apply_patch` por texto exacto o volver a leer líneas antes de otro `edit_lines`; no encadenar rangos basados en numeración stale.

---

## 2026-07-25 — `work_begin` devolvió éxito sin ejecutar una cadena larga

**Estado:** No resuelta; mitigada mediante ejecuciones individuales verificadas.

**Capa / owner:** terminal persistente `work_begin` / wrapper de comandos Windows.

**Síntoma:** una cadena de tres benchmarks enlazados con `&&` terminó con `exitCode: 0` en aproximadamente 27 ms, sin stdout/stderr y sin crear ninguno de los tres JSON esperados.

**Evidencia mínima:**

```text
session: term_1785011567453_3
running: false
exitCode: 0
duración observada: ~27 ms
archivos validate-*.json: 0
```

**Causa:** No resuelta. No está demostrado si la cadena fue absorbida por quoting/longitud de `cmd.exe`, por el wrapper de terminal o por otra condición de transporte.

**Corrección aplicada:** no se trató el `exitCode: 0` como evidencia. Se comprobó la ausencia de outputs y se ejecutó cada benchmark con `work_once` y timeout explícito.

**Prueba de regresión operativa:** las tres ejecuciones individuales crearon sus JSON y devolvieron código 0 después de 21.9 s, 42.6 s y 78.7 s.

**Seguimiento:** agregar una regresión que ejecute una cadena corta con `&&`, compruebe efectos por paso y haga fallar la tool cuando el comando nominalmente exitoso no alcance un output declarado.

---

## 2026-07-25 — Sesión persistente desapareció después de un 502

**Estado:** No resuelta; lifecycle seguro respecto de procesos huérfanos.

**Capa / owner:** transporte HTTP y almacenamiento de sesiones de terminal.

**Síntoma:** durante un benchmark de tres repeticiones, `work_peek` devolvió primero HTTP 502 y luego `Unknown terminal session`. El output esperado no existía y el proceso `llama-bench.exe` ya no estaba activo.

**Evidencia mínima:**

```text
session: term_1785011693811_4
primer readback: 502 upstream/external service error
segundo readback: Unknown terminal session
output validate-e2b-q40-compact-r3.json: ausente
llama-bench activo después del incidente: ninguno
```

**Causa:** No resuelta. No está demostrado si hubo restart del Bridge, pérdida del registro en memoria o terminación del proceso padre por fallo de transporte.

**Corrección aplicada:** se conservó el log de inicio, se verificó que no hubiera proceso huérfano y se repitió la corrida con `work_once`.

**Prueba de regresión operativa:** la repetición directa terminó en 21.9 s, escribió el JSON y confirmó integridad `unchanged` y cero procesos competidores.

**Seguimiento:** persistir suficiente metadata de sesiones fuera de memoria para diferenciar `proceso finalizado`, `sesión expirada`, `Bridge reiniciado` y `transporte interrumpido`; incluir PID/estado final recuperable tras restart.

---

## 2026-07-25 — Proyecto local obsoleto de Codex sin operación de eliminación

**Estado:** No resuelta; mitigada archivando los tasks asociados.

**Capa / owner:** superficie de proyectos locales de Codex / conector `codex_app`.

**Síntoma:** después de mover `MyceliumFront` desde `D:\Dev\mc-roblox\MyceliumFront` a `D:\Dev\MyceliumFront`, `list_projects` siguió devolviendo dos proyectos con la misma etiqueta. La ruta vieja ya no existe, pero no hay una operación `delete_project` o `remove_project` expuesta.

**Evidencia mínima:**

```text
proyecto actual: 26fd0f10-7a45-4ddd-8f18-2e037e8f1828
ruta actual: D:\Dev\MyceliumFront
proyecto obsoleto: 410d29b5-470c-4eba-9052-ecfae0bd755f
ruta obsoleta: D:\Dev\mc-roblox\MyceliumFront
Test-Path ruta actual: true
Test-Path ruta obsoleta: false
```

**Causa:** capability gap de la superficie conectada; listar proyectos y archivar tasks está soportado, eliminar una entrada de proyecto guardado no.

**Corrección aplicada:** se recuperó el contexto de los dos tasks asociados a la ruta vieja y se archivaron mediante `set_thread_archived`. No se tocó la base interna de Codex ni se automatizó su propia UI.

**Regresión operativa:** `list_threads` dejó de mostrar ambos tasks en la lista activa; `list_projects` continúa mostrando la entrada obsoleta, lo que mantiene visible el límite.

**Seguimiento:** exponer una operación soportada para eliminar o relinkear proyectos locales guardados, con readback por `projectId` y protección cuando la ruta todavía existe.

---

## 2026-07-25 — Interrupción de ChatGPT Web sin telemetría end-to-end

**Estado:** Parcialmente mitigada; el trabajo de archivos pudo recuperarse y verificarse, y Bridge ahora detecta trazas Web sin cierre MSSR.

**Capa / owner:** lifecycle de turno ChatGPT Web + observabilidad Bridge.

**Síntoma:** el chat `Mycelium - Estado visual y Git` dejó como último mensaje del asistente el anuncio de una prueba paralela y no publicó su resultado. El compositor volvió a estado editable y no había generación activa, aunque los outputs esperados sí existían.

**Evidencia mínima:** tres runs contenían `parallel-file-work.json` y `visual-critique-queue.json`; la repetición con el worker endurecido confirmó 39/39 evidencias aceptadas. Bridge conserva duración de sus tools, pero no observa envío del prompt, primer contenido visible, pausas del stream ni fin visible del turno.

**Causa:** No resuelta. La evidencia separa una interrupción de lifecycle/respuesta de un fallo del trabajo local, pero no permite atribuirla a red, cliente, servicio o modelo.

**Corrección aplicada:** se recuperó continuidad desde outputs y manifests, se repitió la verificación y se evitó reejecutar Studio. El coordinador MSSR ahora reinicia un watchdog con cada herramienta de `chatgpt-web`, lo cancela al observar `outcome`, emite `mssr-web-outcome-missing-after-idle` si vence y persiste `closure_reminder` sin prompts ni respuestas. El observatorio separa cobertura y recordatorios por caller.

**Regresión operativa:** auditoría Photo Rig estricta limpia, 30 casos del worker y 39/39 evidencias reales aceptadas. El contrato MSSR cubre aviso Web único, cancelación por `outcome` y exclusión de Codex; `test:regressions` pasó con 122 tools. La verificación cruzada source pasó en 90,5 s y `verify:all` vivo en 87,3 s después del restart. Ejecutarlas juntas con timeout de 180 s venció por amplificación acumulada, sin procesos huérfanos; los gates separados terminaron limpios.

**Seguimiento:** la parte MCP quedó cubierta y es configurable con `BRIDGE_MCP_WEB_CLOSURE_IDLE_MS`. Para diagnóstico end-to-end todavía hace falta soporte del host/navegador para `webTurnId`, timestamps de submit/primer contenido/final visible, intervalos stalled, cancelación/error y tamaño visible; correlacionar con `traceId` sin guardar prompts, respuestas ni secretos.

---

## 2026-07-25 — Routing verboso y ausencia de una operación segura para reiniciar la línea base MSSR

**Estado:** Corregido en source `0.6.15`; pendiente de release/restart vivo coordinado.

**Capa / owner:** adapter de routing y observabilidad MSSR de Bridge.

**Síntoma:** `skill_route_plan` devolvía siempre scores, phase plan, metadata y
source health completos aunque el agente sólo necesitara nombres, razones cortas y
orden. El dashboard podía separar callers, pero iniciar una comparación desde
cero requería alterar manualmente el archivo de estado o borrar telemetría.

**Evidencia mínima:** sobre el mismo fixture visual, el resultado debug ocupó
6.932 caracteres. El modo compacto nuevo ocupa 2.593 caracteres y conserva
`traceId`, intent, caller, skills activas/diferidas, obligatoriedad, razón,
loadOrder, presupuesto, cobertura y warnings.

**Causa:** el schema no exponía `responseMode` y el handler retornaba el objeto
MSSR completo. La época activa sólo se creaba cuando el estado faltaba o era
inválido; no existía una mutación explícita y recuperable para abrir un benchmark.

**Corrección aplicada:** `skill_route_plan` y `skill_recommend` usan
`responseMode=compact` por defecto y permiten `debug`. Se añadió
`mssr_observatory_epoch_start` con confirmación y razón; crea una época activa
nueva sin borrar eventos y conserva el historial mediante `scope=all`.

**Regresión operativa:** 123 tools registradas; `test:regressions`,
`test:skill-routing`, typecheck/build y `docs:tools:check` pasan. El contrato
prueba que la época nueva comienza con cero eventos activos y que `scope=all`
mantiene exactamente el total histórico.

**Seguimiento:** no activar la nueva época ni reiniciar mientras el agente del
dashboard visual tenga cambios concurrentes. Publicar una sola versión coherente,
reiniciar, comprobar catálogo `0.6.15` y recién entonces abrir el baseline.

---

## 2026-07-25 — Web/Codex estaban separados, pero modelo y esfuerzo quedaban mezclados

**Estado:** Corregido en source; pendiente release/restart coordinado.

**Capa / owner:** Observabilidad MSSR / `bridge-mcp`.

**Síntoma:** `surfaces` distinguía `codex-local`, `chatgpt-web` y `other`,
pero no permitía comparar Terra contra Sol ni separar niveles de razonamiento.

**Evidencia:** El contrato de `skill_route_plan`, `skill_recommend`,
`skill_bootstrap` y `mssr_trace_record` sólo aceptaba `caller`; los eventos no
guardaban un perfil observable del agente.

**Causa:** El primer contrato de superficies midió el producto cliente, pero no
incluyó dimensiones opcionales declaradas por el host para modelo y esfuerzo.
MCP no expone esos datos al Bridge de forma confiable para inferirlos.

**Corrección:** Se añadieron `model` y `reasoningEffort` como metadatos
opcionales, con `unknown` como fallback honesto. Bridge los toma
automáticamente de `x-codex-turn-metadata` en Codex y acepta declaración
explícita en hosts que no ofrecen ese envelope. El resumen ahora expone
`agentProfiles` por caller, modelo y esfuerzo. Ninguno de estos campos participa
del routing.

**Regresión:** `test-mssr-trace-contract.mjs` inyecta un envelope MCP de Codex,
registra `chatgpt-web + gpt-5.6-terra + high` y exige cobertura de outcome del
100%; TypeScript y la documentación generada también deben permanecer verdes.

**Seguimiento:** Después de integrar el dashboard concurrente, hacer un único
restart, abrir la época limpia y comprobar que los hosts declaren el perfil
cuando lo conozcan. No reconstruir perfiles históricos por latencia o calidad.

---

## 2026-07-26 — Smoke HTTP acoplado al texto del dashboard anterior

**Estado:** Corregido y verificado en runtime 0.6.15.

**Capa / owner:** Release gate del dashboard / `bridge-mcp`.

**Síntoma:** Después del restart correcto, `verify:all` falló únicamente con
`Dashboard does not expose MSSR routing/continuity/outcome sections`, aunque la
UI modular mostraba las tres secciones.

**Evidencia:** El HTML vivo contenía `mssr-structured`, `mssr-continuity` y
`mssr-skill-outcomes`. El smoke exigía además el texto histórico
`MSSR routing`, eliminado durante la reorganización visual.

**Causa:** La prueba validaba una etiqueta de presentación mutable en lugar del
contrato estructural estable del dashboard.

**Corrección:** `test-bridge-http.ps1` verifica los tres IDs funcionales
estables y continúa comprobando los endpoints MSSR activos e históricos.

**Regresión:** `npm run smoke:http` y el gate vivo completo
`npm run verify:all` pasan contra Bridge 0.6.15, túnel ready y 123 tools.

**Seguimiento:** Los smoke tests de UI deben preferir IDs, roles o contratos de
datos estables; reservar coincidencias de texto para copy que sea requisito.

## 2026-07-26 — `work_once` perdió la respuesta durante gate Tauri largo

- Estado: abierto / causa no resuelta.
- Capa/owner: Bridge MCP, transporte y lifecycle de `work_once`.
- Síntoma: el comando combinado de verificación de `D:\Dev\LLM-Rig` devolvió `request terminated without response` mientras `npm run tauri build -- --no-bundle`, `cargo` y `rustc` siguieron ejecutándose fuera de una sesión consultable por `work_show`.
- Evidencia: los procesos `node.exe -> tauri build -> cargo.exe -> rustc.exe` continuaron; después terminaron y generaron `app\src-tauri\target\release\llm-rig-desktop.exe`.
- Workaround aplicado: consultar procesos por command line, esperar su finalización y repetir los gates por separado con `work_once` corto.
- Regresión/resultado: motor 14/14, Tauri 8/8 y build release pasaron con respuestas observables.
- Seguimiento: preservar un identificador consultable o convertir automáticamente llamadas largas en sesión persistente cuando se corte el transporte.

---

## 2026-07-26 — Dashboard mezclaba métricas generales históricas con el baseline MSSR

**Estado:** Corregido y verificado en runtime 0.6.16.

**Capa / owner:** Métricas, dashboard y adaptación MCP / `bridge-mcp`.

**Síntoma:** El observatorio MSSR mostraba una época activa limpia y perfiles
por caller/modelo/esfuerzo, pero las cards generales seguían agregando más de
22.000 llamadas y cientos de errores históricos sin atribución. No era posible
comparar Codex y ChatGPT Web desde un punto estable.

**Evidencia:** `mssr_observatory_query(scope=active)` devolvía dos trazas nuevas,
mientras `bridge_metrics_summary` aún consultaba `tool_call_summary` sin scope y
devolvía el acumulado completo.

**Causa:** La época persistida se aplicaba sólo a `mssr_events`; `tool_calls` no
guardaba epoch, trace, caller, model ni reasoning effort, y `/api/metrics/*`
carecía de `active/all`.

**Corrección:** La época compartida ahora etiqueta `tool_calls`, las consultas
generales usan `active` por defecto y aceptan `all`, se preserva el histórico y
el dashboard agrega una tabla por `caller + model + reasoningEffort`. Los
valores que el host no expone permanecen `unknown`.

**Regresión:** `test-mssr-trace-contract.mjs` exige cero lógico para métricas
generales tras abrir una época, preservación de `all`, perfil Web y correlación
de la llamada de routing con su trace. El smoke HTTP exige scopes compartidos y
la sección `agent-profiles`. `verify:all` pasó vivo en 0.6.16 con 123 tools.

**Seguimiento:** Abrir una época definitiva después de los gates y ejecutar
benchmarks por superficie/modelo/esfuerzo sin reconstruir metadata no observable.

---

## 2026-07-26 — Herramientas genéricas aparecían como `other / unknown`

**Estado:** Corregido y verificado en runtime 0.6.17.

**Capa / owner:** Adaptación MCP, continuidad de trazas y dashboard /
`bridge-mcp`.

**Síntoma:** Llamadas a herramientas genéricas como `search_files`,
`read_file_lines` y `system_info` podían quedar como `other / unknown`, aunque
procedieran de Codex o ChatGPT Web. En sesiones HTTP stateless tampoco heredaban
la traza MSSR abierta.

**Evidencia:** Antes de la corrección, `tool_calls` carecía de identidad de
cliente cuando la herramienta no recibía argumentos MSSR. Después del restart,
la telemetría viva registró `codex-mcp-client` como
`codex-local / gpt-5.6-sol / medium` y `openai-mcp` como `chatgpt-web`; una
llamada genérica de Codex heredó la traza activa exacta.

**Causa:** El recorder dependía sólo de argumentos y metadata de turno; no
consultaba `clientInfo` del handshake MCP. Además, la continuidad stateless se
aplicaba a herramientas MSSR explícitas pero no al contexto métrico general.

**Corrección:** Todas las llamadas guardan época, `client_name`, caller, modelo,
esfuerzo y traza cuando son observables. El handshake reconoce las superficies
conocidas y una llamada stateless adopta únicamente la traza abierta compatible
cuando existe exactamente una. Los campos no demostrables permanecen
`unknown`, y la ausencia de traza sigue siendo visible en lugar de atribuirse
falsamente.

**Regresión:** `test-mssr-trace-contract.mjs` abre un cliente `ChatGPT Web`,
ejecuta una herramienta genérica desde otra sesión y exige identidad Web más
herencia de la traza. `verify:all` pasó vivo en 0.6.17; el smoke HTTP exige las
secciones `mssr-agent-activation` y `mssr-agent-results`.

**Seguimiento:** Medir por separado la cobertura de traza de cada superficie.
ChatGPT Web debe declarar modelo/esfuerzo al abrir su ruta mientras el host no
los exponga; nunca inferirlos por latencia, longitud o calidad aparente.

---

## 2026-07-26 — Actividad Web sin ruta no distinguía conversación ni proyecto

**Estado:** Corregido en source 0.6.18.

**Capa / owner:** Adaptación MCP y métricas generales / `bridge-mcp`.

**Síntoma:** La época limpia mostró llamadas atribuidas a `chatgpt-web`, pero
ningún evento MSSR. No era posible probar si pertenecían al dashboard, a
`LLM-Rig` o a otra conversación, ni calcular qué porcentaje de tools elegibles
tenía traza.

**Evidencia:** La documentación oficial de OpenAI enumera
`_meta["openai/session"]` como identificador anónimo de conversación para
correlacionar tool calls. No enumera modelo ni nivel de razonamiento; además
define `openai/userAgent` como una pista opcional y best-effort.

**Causa:** Bridge sólo guardaba `clientInfo`, caller, modelo/esfuerzo y trace.
No consumía la sesión oficial, no atribuía un proyecto acotado y mezclaba en un
mismo denominador bootstrap, diagnóstico y trabajo sustancial.

**Corrección:** Bridge vuelve a hashear localmente `openai/session`, deriva sólo
un nombre acotado de proyecto, clasifica llamadas como `bootstrap`, `exempt`,
`traced` o `unrouted`, y calcula cobertura sobre tools elegibles. Una llamada
sin traza emite `mssr-unrouted-tool-call` con rate limit y no se bloquea.

**Regresión:** El contrato MCP crea una sesión Web anónima, carga contexto de un
proyecto fixture, ejecuta una búsqueda sin ruta y exige proyecto, session key,
cobertura 0%, una llamada elegible sin traza y aviso no bloqueante.

**Seguimiento:** Modelo y esfuerzo de ChatGPT Web deben permanecer `unknown`
salvo que el host los exponga o el agente los declare explícitamente al abrir
MSSR. Nunca inferirlos desde user-agent, latencia o conducta.

---

## 2026-07-26 — Reiniciar Bridge olvidaba skills ya cargadas

**Estado:** Corregido en source 0.6.18.

**Capa / owner:** Continuidad MSSR y persistencia / `bridge-mcp`.

**Síntoma:** Después de un restart controlado, retomar una traza explícita en
verificación podía emitir `mssr-required-skill-not-loaded` aunque las cargas
exitosas existieran en SQLite.

**Causa:** Eventos y traceId eran persistentes, pero `requiredSkills`,
`selectedSkills` y `loadedSkills` vivían sólo en el registro de proceso.

**Corrección:** Al recibir un `traceId` explícito ausente en memoria, el
coordinador reconstruye la última ruta, cargas exitosas, perfil, fase y cierre
desde el observatorio antes de aplicar gates o replans. Sesión/proyecto se
recuperan desde la llamada métrica correlacionada cuando existen.

**Regresión:** El test carga todas las skills requeridas, vacía el registro en
memoria simulando restart, retoma la misma traza en `verify` y exige cero
faltantes y cero aviso falso.

**Seguimiento:** Mantener la restauración acotada a un trace explícito; no
adivinar automáticamente entre varias trazas históricas después de reiniciar.

---

## 2026-07-26 — El dashboard confundía tareas abiertas y conexiones MCP con fallos y chats

**Estado:** Corregido en source 0.6.19.

**Capa / owner:** Dashboard operativo / `bridge-mcp`.

**Síntoma:** Una traza recién abierta mostraba activación MSSR con una tarea,
pero rendimiento indicaba cierre 0%, éxito vacío y verificación 0%. El estado
HTTP mostraba hasta 55 “sesiones totales”, interpretables como chats. Los
perfiles Web volvían a enseñar `unknown` y `work_once` no explicaba su función.

**Evidencia:** El readback vivo tenía una ruta, tres cargas y cero outcomes
porque la tarea seguía ejecutándose. `/status` informó conexiones retenidas,
activas e idle; no contiene un contador de conversaciones de usuario.

**Causa:** La UI representaba la ausencia temporal de outcome como porcentaje
cero y reutilizaba la palabra “sesión” para el transporte MCP. También mostraba
los valores internos de ausencia sin traducirlos.

**Corrección:** Las fases finales y el cierre se muestran como `pendiente`
mientras existan más trazas enrutadas que outcomes. El panel nombra conexiones
MCP retenidas y solicitudes activas; `unknown` se presenta como dato no expuesto
y `work_once` incluye su descripción de alias para un comando local corto.

**Regresión:** El smoke HTTP exige las etiquetas `Conexiones MCP`,
`modelo no expuesto` y `pendiente`. Typecheck y build validan el renderer.

**Seguimiento:** Mantener separadas métricas de transporte, conversación,
activación, fase y resultado; ninguna ausencia temporal debe presentarse como
calidad cero.

---

## 2026-07-26 — Tools, skills y proyecto de traza aparecían mezclados

**Estado:** Corregido en source 0.6.20.

**Capa / owner:** Adaptación MCP, trazas y dashboard / `bridge-mcp`.

**Síntoma:** “Tools más usadas” podía interpretarse como conteo de skills; el
panel sólo hacía visible el outcome de la skill primaria. En Codex sin
`openai/session`, una carga de contexto seguida por route y `skill_load`
registraba esas llamadas como proyecto `unknown`. Además, una traza cerrada podía
seguir apareciendo en métricas bootstrap posteriores.

**Evidencia:** La época activa contenía `skill_load=9`, mientras el observatorio
registraba por separado siete skills seleccionadas, seis cargadas y un único
outcome primario. Las llamadas `project_context_load` tenían proyecto, pero la
ruta y sus loads compartían traceId con `project=unknown`; cargas posteriores al
outcome heredaban el traceId cerrado.

**Causa:** La UI no mostraba los agregados `selectedSkills`/`loadedSkills`. La
atribución de proyecto dependía de argumentos o del hash de sesión Web; no
conservaba el contexto previo dentro de una conexión Codex. El resolver métrico
devolvía el snapshot local cerrado cuando no encontraba otra traza abierta.

**Corrección:** El dashboard nombra “Herramientas MCP” y añade listas separadas
de skills seleccionadas y cargadas; explica que sólo una `primarySkill` recibe el
outcome. Una conexión conserva los proyectos cargados antes de la siguiente ruta
(`multi-project` si son varios), y las tools posteriores heredan el proyecto de
la traza. El resolver limpia la referencia local cuando la traza está cerrada.

**Regresión:** El contrato crea una sesión Codex sin metadata de conversación,
carga un proyecto, abre route, carga skills y exige atribución consistente.
Después cierra el outcome, carga otro contexto y exige `trace_id = null`.

**Seguimiento:** Cuando no exista evidencia de proyecto, conservar el estado como
global/no expuesto; nunca inferir un proyecto desde latencia, texto libre o el
`cwd` fijo del proceso Bridge.

---

## 2026-07-26 — ChatGPT Web cerró antes de cargar una skill requerida

**Estado:** Corregido en source 0.6.21.

**Capa / owner:** Ciclo de vida MSSR y proyección operativa / `bridge-mcp`.

**Síntoma:** Una auditoría real desde ChatGPT Web registró un outcome exitoso,
cargó después la segunda skill requerida y registró otro outcome. Durante la
misma ejecución hubo una pausa extensa y un desvío de descubrimiento antes de
usar las tools correctas.

**Evidencia:** La traza observable contenía `route_planned`, un primer
`skill_loaded`, `outcome`, el segundo `skill_loaded` y otro `outcome`, en ese
orden. Bridge sólo advertía el faltante; no impedía el cierre exitoso.

**Causa:** El coordinador trataba `mssr-required-skill-not-loaded` como aviso en
todos los límites. El handler de outcome podía persistir éxito y cerrar la traza
aunque `missingRequiredSkills` no estuviera vacío.

**Corrección:** Un outcome con `status=success` queda bloqueado mientras falte
una skill requerida. La traza permanece abierta y devuelve la lista exacta para
cargarla antes de un único reintento. Las métricas recientes guardan además un
`operation_subject` acotado para distinguir qué skill cargó cada `skill_load`.

**Regresión:** El contrato reproduce el outcome prematuro, exige bloqueo y traza
abierta, carga la skill faltante mediante el wrapper genérico y confirma que el
outcome recuperado ya no se bloquea. La regresión de métricas exige el nombre
seguro de la skill en la llamada reciente.

**Seguimiento:** Medir silencios Web sólo con tiempos y eventos observables. No
atribuirlos a razonamiento interno ni almacenar prompts, transcripciones o
cookies.

---

## 2026-07-26 — `skill_load` y continuidad tras compactación eran ambiguos

**Estado:** Corregido en source 0.6.22.

**Capa / owner:** Documentación operativa y proyección del dashboard /
`bridge-mcp`.

**Síntoma:** Las filas recientes mostraban varias llamadas `skill_load` sin el
nombre de la skill, por lo que podían confundirse con uso efectivo o duplicado.
También faltaba un contrato explícito para reanudar una traza cuando Codex
compacta el contexto.

**Evidencia:** Las métricas ya guardaban `operation_subject`, pero el resumen
compacto de “Últimas operaciones” no lo renderizaba. El contenido cargado por
`skill_load` depende del contexto del host; Bridge sólo conserva el evento y la
traza, no el texto privado descartado por una compactación.

**Causa:** El detalle del objetivo sólo aparecía en la tabla extensa. La
documentación explicaba que la skill estaba sujeta a compactación, pero no
separaba selección, carga, aplicación y outcome ni definía el resume.

**Corrección:** El resumen muestra `skill: <nombre>`, `proyecto: <nombre>`,
`fase: <fase>` o `evento: <tipo>` bajo la tool. La UI y README aclaran que
`skill_load` prueba entrega, no cumplimiento. El resume conserva contexto
acotado y `traceId`, usa `stage=resume` y recarga sólo las skills activas que el
host ya no tenga disponibles.

**Regresión:** Typecheck/build y smoke HTTP exigen la semántica visible del
dashboard; la revisión de source comprueba el mapeo de objetivos permitidos.

**Seguimiento:** Si Codex expone en el futuro un hook observable de compactación,
registrar un checkpoint `resume` sin almacenar el resumen bruto. Mientras no
exista, no inferir compactación a partir de pausas o cantidad de tokens.

## 2026-07-26 — Un cwd auxiliar reemplazaba el proyecto primario de ChatGPT Web

**Estado:** Corregido, verificado y publicado en Bridge v0.6.23.

**Capa / owner:** Atribución de métricas por sesión / `bridge-mcp`.

**Síntoma y evidencia:** Dos tareas Web simultáneas de MyceliumFront aparecieron
repartidas entre `unknown`, `myceliumfront` y `bridge-mcp`. La misma sesión
anónima cambió a `bridge-mcp` al inspeccionar allí el esquema de
`skill_route_plan`, aunque la tarea primaria seguía siendo MyceliumFront.

**Causa:** `resolveProject` persistía cualquier proyecto inferido desde
`projectRoot`, `cwd` o `path`. Un comando auxiliar en otro repositorio
sobrescribía el contexto primario fijado por `project_context_load`.

**Corrección:** Sólo `project_context_load` actualiza el proyecto primario de la
sesión. Las rutas observadas por `cwd` o `path` quedan como fallback cuando no
hay contexto primario y no lo reemplazan.

**Regresión:** `test-mssr-trace-contract.mjs` carga un proyecto primario, ejecuta
`work_once` en un repositorio auxiliar y exige que la métrica permanezca
atribuida al proyecto primario.

**Seguimiento:** Completado en Bridge v0.6.24. Las métricas guardan un `task_key`
privacy-safe separado de sesión y traza, mantienen el proyecto primario fijado por
contexto y agregan los repositorios auxiliares como `related_project`. La regresión
con dos sesiones Web concurrentes exige tareas, proyectos primarios y repositorios
relacionados independientes sin duplicar filas por cada llamada.
---

## 2026-07-26 — Una ruta delegada perdía continuidad al cambiar de sesión MCP

**Estado:** Corregido y cubierto por regresión en source 0.6.25.

**Capa / owner:** Adaptador de dispatch, métricas y coordinador de trazas / `bridge-mcp`.

**Síntoma:** Después de `bridge_tool_query → skill_route_plan(stage=close)`, un `skill_load` dedicado podía recibir `mssr-orphan-skill-load`, crear otra traza y dejar la ruta original abierta. Repetir la carga con el `traceId` explícito funcionaba.

**Reproducción mínima:** Ruta Web delegada con metadata `openai/session`, pérdida deliberada del registro en memoria y posterior `skill_load` dedicado sin copiar manualmente el ID.

**Causa:** El wrapper conservaba el resultado MSSR pero la métrica exterior no extraía el `traceId` anidado en `result.result`. SQLite podía reconstruir la ruta, aunque no asociarla a la sesión anónima. Además, la recuperación automática sólo consultaba el registro compartido del proceso y no las trazas abiertas persistidas.

**Corrección:** El adaptador propaga `traceId` y perfil de agente desde resultados delegados. Si no existe una candidata en memoria, el coordinador consulta un conjunto acotado de trazas recientes, abiertas y persistidas; exige coincidencia exacta de sesión anónima o proyecto/caller, filtra por skill seleccionada y sólo adopta una candidata inequívoca. La ambigüedad continúa bloqueando la propagación automática.

**Regresión:** `test-mssr-trace-contract.mjs` ejecuta `dispatch route(close) → reset de memoria → skill_load dedicado → reset → checkpoint` y exige el mismo `traceId`, cero orphan load y continuidad del checkpoint.

**Seguimiento:** Verificar el servicio vivo 0.6.25 después del restart y observar que no reaparezca el patrón en la época activa.

---

## 2026-07-26 — El watchdog confundía preparación MSSR con trabajo inconcluso

**Estado:** Corregido y cubierto por regresión en source 0.6.25.

**Capa / owner:** Lifecycle Web y `closure_reminder` / `bridge-mcp`.

**Síntoma:** Una ruta, recomendación o carga de skill sin ninguna acción de dominio generaba `mssr-web-outcome-missing-after-idle` a los 60 segundos. Esto producía ruido y hacía parecer que una tarea había quedado colgada cuando sólo se había consultado el router.

**Causa:** El temporizador se armaba después de casi toda llamada observada, sin distinguir preparación, consulta y ejecución sustantiva.

**Corrección:** Routing, carga de contexto, catálogo/audit/vocabulario, consultas del observatorio y `skill_load` quedan exentos. El timer se inicia o reinicia después de herramientas sustantivas trazadas y checkpoints no finales; `outcome` lo cancela.

**Regresión:** La prueba espera cero recordatorios después de route y load, exactamente uno después de una herramienta de dominio sin outcome, cero para Codex y cancelación al cerrar.

**Seguimiento:** Revisar la tasa de reminders en la época activa; no aumentar el timeout salvo nueva evidencia.
---

## 2026-07-26 — La rotación de sesión del conector dejaba llamadas multi-repo como `unrouted`

**Estado:** Corregido para tools trace-aware en 0.6.26; cerrado completamente para tools genéricas y métricas en source 0.6.27.

**Capa / owner:** Resolución de contexto y candidatos MSSR / `bridge-mcp`.

**Síntoma:** Una tarea Web podía mantener la misma intención y `traceId`, pero al pasar entre `bridge-mcp`, `mssr` y `mauroprime-skills` algunas llamadas llegaban con otro hash anónimo de sesión o con el repositorio auxiliar como proyecto observado. Bridge emitía `mssr-unrouted-tool-call` aunque existía una sola traza Web abierta.

**Reproducción mínima:** Abrir una ruta `caller=chatgpt-web`, cambiar simultáneamente `sessionKey` y proyecto en la siguiente llamada elegible, y consultar el contexto métrico sin copiar manualmente el `traceId`.

**Causa:** `scopedCandidates` devolvía inmediatamente cero candidatos cuando el nuevo `sessionKey` no coincidía. La primera corrección extendió el fallback a tools trace-aware, pero `resolveMetricContext` —usado por tools genéricas como `git_status`— seguía consultando sólo memoria compartida del proceso después del restart. Además, el nombre de la skill no podía convertirse en criterio para elegir entre tareas concurrentes.

**Corrección:** La resolución conserva esta prioridad: sesión exacta, proyecto exacto, y sólo después fallback al caller. El fallback relajado se acepta únicamente cuando existe una sola traza abierta del caller antes de filtrar por skill. Dos o más trazas producen ambigüedad y requieren `traceId` explícito. La misma función de resolución se usa ahora para tools trace-aware y para `resolveMetricContext`, tanto sobre memoria como SQLite.

**Regresión:** `test-mssr-trace-contract.mjs` cubre `route → reset → herramienta genérica search_files` con sesión/proyecto rotados y exige el trace original en métricas sin aviso `unrouted`; también cubre `dispatch route(close) → reset → skill_load/checkpoint` y un caso con dos trazas abiertas que debe permanecer sin autoenlace.

**Seguimiento:** Verificar Bridge 0.6.27 vivo con una llamada genérica real desde un repositorio relacionado y confirmar ausencia de `mssr-unrouted-tool-call`; mantener la ambigüedad bloqueada con tareas concurrentes.
---

## 2026-07-26 — Una ruta MSSR delegada nacía sin proyecto o quedaba tapada por trazas históricas

**Estado:** Corregido y cubierto por regresión en Bridge 0.6.29.

**Capa / owner:** Adaptador MCP de `src/bridge-server.ts` y resolución de continuidad en `src/mssr-trace-context.ts`.

**Síntoma:** Después de `project_context_load`, invocar `skill_route_plan` mediante `bridge_tool_query` devolvía un `traceId`, pero la herramienta siguiente del mismo proyecto podía emitir `mssr-unrouted-tool-call`; `skill_load` también podía aparecer como huérfana. La primera corrección propagó proyecto y trace, pero la prueba viva reveló otra variante: varias trazas históricas abiertas con la misma sesión/proyecto hacían ambigua la recuperación persistida aunque acabara de iniciarse una ruta nueva.

**Reproducción mínima:** `project_context_load(proyecto A) → bridge_tool_query(toolName=skill_route_plan, stage=start) → search_files(proyecto A)`. En la variante real había tres rutas viejas abiertas para la misma sesión/proyecto y una ruta fresca creada segundos antes.

**Causa:** El adaptador exterior calculaba `startsNewRoute`, perfil de agente, task key y consumo del proyecto pendiente usando únicamente el wrapper `bridge_tool_query`; además sólo detectaba `traceId` en el resultado exterior. Tras corregir eso, la recuperación persistida seguía viendo todas las rutas exactas de sesión/proyecto como equivalentes, porque los outcomes faltantes de sesiones interrumpidas permanecían abiertos.

**Corrección:** El adaptador resuelve primero el tool efectivo, perfila el payload delegado, reconoce rutas delegadas como nuevas rutas, consume el proyecto cargado, usa el task efectivo y extrae `traceId` directo o anidado. La continuidad conserva la ambigüedad segura entre tareas realmente simultáneas, pero cuando existe exactamente una ruta planificada recientemente para la misma combinación exacta de sesión, proyecto y caller, esa ruta fresca domina sobre trazas históricas abiertas; dos rutas frescas continúan siendo ambiguas.

**Regresión:** `scripts/test-delegated-mssr-route-project.mjs` crea tres rutas históricas abiertas, envejece sus eventos, reinicia el registro en memoria, crea una ruta fresca delegada y vuelve a reiniciar para forzar recuperación SQLite. Exige proyecto correcto, sesión anonimizada estable, mismo `traceId`, `routing_status=traced`, ausencia de `mssr-unrouted-tool-call` y cierre MSSR exitoso. La prueba está integrada en `test:regressions` y expuesta como `test:mssr-delegated-routing`.

**Seguimiento:** Verificar 0.6.29 vivo desde ChatGPT Web y cerrar las trazas históricas de mantenimiento ya reemplazadas. No autoenlazar si existen dos o más rutas frescas compatibles.

## Delegated MSSR route lost when ChatGPT Web session is unknown

**Date:** 2026-07-26
**Status:** Fixed in Bridge 0.6.30.

**Symptom:** After `project_context_load` and a delegated `skill_route_plan`, a stateless follow-up tool could be reported as `mssr-unrouted-tool-call` when `_meta.openai/session` was absent, even though one fresh compatible route existed.

**Reproduction:** Run `scripts/test-delegated-mssr-route-project.mjs` with `BRIDGE_TEST_SESSION_MODE=unknown`, age three historical routes, reset the in-memory registry, and invoke `search_files` without copying `traceId`.

**Cause:** Persisted candidate recovery narrowed by project or caller but did not let one fresh route dominate stale compatible routes unless both exact session and project scope were known.

**Correction:** Apply freshness dominance after project/caller scoping. Exactly one fresh route is recovered; two or more fresh routes remain ambiguous.

**Regression:** `npm run test:mssr-delegated-routing` now executes both named-session and unknown-session variants.

---

## 2026-07-27 - Errores de target y cargas MSSR ambiguas parecían herramientas rotas

**Estado:** Corregido en Bridge 0.6.34; continuidad automática del bootstrap delegado corregida adicionalmente en 0.6.35.

**Capa / owner:** Contrato runtime de tools, prompting MSSR y observabilidad accionable / `bridge-mcp` + skills `mssr-agent-routing` y `mauroprime-bridge-collaboration`.

**Síntoma:** Llamadas como `terminal_read` con un `sessionId` inventado, fallos de schema en fallbacks y `skill_load` sin una traza inequívoca acumulaban errores. El audit podía interpretar una muestra de fallos del caller como necesidad de reparar la implementación, mientras los avisos sólo describían el problema y se perdían del dashboard al ser entregados.

**Causa:** Los schemas exponían argumentos y riesgo, pero no precondiciones, preflights ni recuperación por categoría. `skill_route_plan` seleccionaba skills, aunque el agente todavía debía reconstruir manualmente la llamada a `skill_bootstrap` o cargar skills una por una. La cola de notices era one-shot y no preservaba un recordatorio visible después del drain.

**Corrección:** La metadata canónica añade `usage.prerequisites`, `usage.preflightTools` y reglas de `usage.recovery`; `bridge_tool_schema` las expone. `skill_route_plan` devuelve una `nextAction` completa hacia `skill_bootstrap`, que carga todas las skills activas de la fase sobre la misma traza. Los notices incluyen acciones bounded, conservan historial efímero durante 24 horas y aparecen en Tool Portfolio sin ejecutar cambios. `target-not-found`, schema, permisos/riesgo y safety guards se tratan primero como fricción de contrato/UX.

**Regresión:** `test-v060-tools.mjs` exige preflight de `terminal_read`, recuperación MSSR de `skill_load`, clasificación de targets inexistentes, continuación `skill_route_plan -> skill_bootstrap` e historial de notices después del drain. `test-bridge-http.ps1` verifica `/api/notices`, privacidad y la tarjeta de recordatorios. Las suites completas de Bridge, MSSR y routing permanecen verdes.

**Seguimiento 0.6.35:** El smoke test vivo posterior a 0.6.34 detectó que `skill_bootstrap` registraba cargas Codex exitosas en observabilidad, pero omitía `loaded: true` en su respuesta; el coordinador no podía incorporarlas a `loadedSkills` y bloqueaba correctamente el outcome. Se unificó el contrato Codex/Roblox y la regresión delegada ahora exige `bridge_tool_query -> skill_bootstrap -> outcome` sin `skill_load` manual, tanto con sesión identificada como anónima.

**Seguimiento:** Observar el audit vivo durante varias sesiones. No convertir una recomendación o un aviso en reparación, deprecación o mutación automática; exigir reproducción y evidencia suficiente.
---

## 2026-07-27 - Tool Portfolio ignoraba el uso real detrás de fallbacks delegados

**Estado:** Corregido en Bridge 0.6.36.

**Síntoma:** Una ejecución correcta de `bridge_tool_query -> bridge_tool_audit` aumentaba el contador del fallback, pero `bridge_tool_audit` seguía apareciendo con cero llamadas y sin evidencia. El mismo sesgo afectaba a cualquier tool accesible sólo mediante el catálogo runtime, inflando `fallback-overuse` y la cantidad de tools aparentemente no usadas.

**Causa:** SQLite ya guardaba el target delegado como `operation_subject`, pero `getToolAuditMetrics()` agrupaba exclusivamente por la columna `tool` exterior.

**Corrección:** La proyección del audit conserva la fila física del fallback y agrega una segunda atribución virtual al `operation_subject` cuando la tool exterior es `bridge_tool_query` o `bridge_tool_action`. No se duplica almacenamiento ni se guardan argumentos crudos.

**Regresión:** `test-v060-tools.mjs` registra una llamada delegada y exige evidencia simultánea para `bridge_tool_query` y `bridge_tool_audit`, incluyendo éxito del target.

---

## 2026-07-27 - Bootstrap de verificación avisaba que faltaba la skill que acababa de cargar

**Estado:** Corregido en Bridge 0.6.37.

**Síntoma:** `skill_bootstrap` avanzaba una traza a `verify`, devolvía `git-change-publication` con `loaded: true`, pero la misma llamada emitía `mssr-required-skill-not-loaded` para esa skill.

**Causa:** El coordinador evaluaba el gate de frontera en `prepare()` antes de ejecutar el bootstrap. La atribución de `record.loaded` ocurría después, en `observe()`, por lo que el aviso usaba el estado anterior a las cargas producidas por la propia llamada.

**Corrección:** Los route plans continúan verificando la frontera antes de ejecutar, pero `skill_bootstrap` difiere el gate hasta `observe()`, inmediatamente después de incorporar sus cargas al `loadedSkills` de la traza.

**Regresión:** `test-delegated-mssr-route-project.mjs` ahora avanza la misma ruta delegada desde `start` hasta `verify`, introduce una skill requerida nueva y exige que no se emita `mssr-required-skill-not-loaded`, tanto con sesión identificada como con `sessionKey=unknown`.


---

## 2026-07-27 - Caller stateless con varias trazas no podía atribuir tools genéricas

**Estado:** Corregido en Bridge 0.6.38.

**Síntoma:** Una automatización Web abría correctamente una ruta mediante `bridge_tool_query -> skill_bootstrap`, pero las llamadas directas posteriores llegaban con `sessionKey=unknown` y sin task key. Cuando coexistían varias trazas Web frescas, herramientas como `git_status` o `read_file_lines` quedaban `unrouted`; elegir una automáticamente habría mezclado tareas concurrentes.

**Causa:** La recuperación segura sólo podía usar sesión, proyecto, caller y frescura. Los wrappers forward-compatible no ofrecían un campo de control para conservar un `traceId` explícito al delegar una tool cuyo schema no declara `traceId`.

**Corrección:** `bridge_tool_query` y `bridge_tool_action` aceptan un `traceId` opcional a nivel del wrapper. El coordinador adopta esa traza para observabilidad; sólo reenvía el campo al target cuando éste declara `traceId`, preservando schemas genéricos y la protección contra ambigüedad.

**Regresión:** `test-delegated-mssr-route-project.mjs` mantiene dos trazas frescas abiertas, reinicia la memoria del coordinador y delega `search_files` con el `traceId` elegido. Exige ausencia de avisos ambiguos/unrouted y atribución exacta de la métrica del wrapper.

---

## 2026-07-27 - Una sesión Web no distinguía workflows, tareas, trazas y generaciones runtime

**Estado:** Corregido en Bridge 0.6.39; aislamiento trace-scoped completado en 0.6.40; consumo explícito de identidad pendiente completado en 0.6.41.

**Capa / owner:** Identidad y correlación de observabilidad / `bridge-mcp` + skill `mssr-observability-maintenance`.

**Síntoma:** Un mismo chat o scope MCP podía contener varias tareas y trazas relacionadas. `sessionKey`, `taskKey`, `traceId` y PID existían, pero no había una identidad estable para agrupar ciclos recurrentes ni una generación UUID por arranque. Reconstruir qué tools, skills, runtime, verificación, persistencia y evidencia pertenecían a una traza exigía consultar varias superficies manualmente. Un aviso de inactividad tampoco demostraba que ChatGPT hubiera entregado el cierre al usuario.

**Causa:** `sessionKey` identifica únicamente el scope opaco que expone el host; `taskKey` deriva del texto de tarea; `traceId` pertenece a una ejecución lógica; y PID identifica el proceso actual, pero puede atender muchas tareas y ser reutilizado por el sistema operativo. Faltaban un `workflowKey` local estable, un `runtimeBootId` por arranque y una proyección unificada por traza.

**Corrección:** Se añadió `workflowKey` opcional a `project_context_load`, routing y bootstrap; `runtimeBootId` UUID a status, métricas y eventos MSSR; y la tool protegida read-only `mssr_trace_evidence`, que correlaciona eventos, llamadas, skills, task/session/workflow keys, generaciones runtime y `evidenceRef` explícitos. Una traza existente conserva sus propias identidades; una ruta nueva exige workflow y tarea explícitos y consume el contexto pendiente una sola vez. Los períodos idle continúan generando recordatorios y nunca sintetizan outcomes exitosos.

**Regresión:** `scripts/test-v060-tools.mjs` exige 126 tools, propagación del workflow al `nextAction`, UUID de runtime, evidencia open/closed, cardinalidad de tools y privacidad sin prompts, transcripts ni argumentos crudos. Después del primer readback vivo se añadió un caso con dos trazas bajo el mismo `sessionKey`: la traza `unscoped` debe seguir `unscoped`, una traza scoped no puede ser reasignada por metadata posterior y una ruta nueva sí debe aceptar su workflow explícito.

**Seguimiento:** Los ciclos programados de mantenimiento deben usar `workflowKey=mauroprime-system-loop`, abrir una traza nueva por ejecución, conservarla entre fases y cerrarla con un único outcome verificable. No inferir `conversation_id`, `message_id` ni `automation_run_id` si el host no los expone.

---

## 2026-07-27 - `skill_bootstrap` era un cargador agregado de `SKILL.md` completos

**Estado:** Corregido en Bridge 0.6.42.

**Capa / owner:** Ensamblado de contexto procedural / `bridge-mcp` adapter + contrato portable MSSR.

**Síntoma:** MSSR seleccionaba correctamente las skills activas de una fase, pero el Bridge recorría el `loadOrder` y devolvía cada archivo `SKILL.md` completo. Las references modulares sólo reducían el archivo principal o servían como navegación manual; no existían selección automática, presupuesto global ni métricas de presión de contexto.

**Causa:** `loadCodexSkill` era una lectura UTF-8 completa y `skill_bootstrap` lo reutilizaba para todas las skills activas. El adapter no distinguía núcleo obligatorio, módulos condicionados por intent/fase, compatibilidad heredada ni límite de caracteres.

**Corrección:** Se añadió `src/skill-context-assembler.ts` y `skill_bootstrap` usa `contentMode=selective` por defecto. El assembler lee `context-modules.json`, materializa headings exactos o references internas, bloquea escapes de carpeta, selecciona módulos mediante `@mauroprime/mssr`, aplica `maxContextChars`, conserva `full`/`skill_load` y devuelve `contextAssembly` con ahorro, fallback, grupos ambiguos, skip y overflow. El presupuesto omite completa una skill opcional que no cabe; sólo una requerida puede desbordar. Los módulos en un mismo `exclusiveGroup` cargan un ganador único o, ante empate, devuelven candidatos sin inyectar reglas contradictorias. El observatorio registra sólo metadata acotada, nunca el texto procedural.

**Regresión:** `test-selective-skill-context.mjs` cubre selección real, core-only, full exacto, manifest missing, ambigüedad exclusiva y traversal. `test-delegated-mssr-route-project.mjs` exige modo selectivo, continuidad de trace y descarte controlado de contexto opcional por presupuesto. La primera muestra cargó 6.525 de 9.955 caracteres para `mssr-agent-routing`, ahorrando 3.430.

**Fricción durante la corrección:** Un patch textual amplio encontró tres bloques equivalentes y se negó a aplicar; el cambio se reejecutó por rango exacto. Una escritura de incidente fue invocada inicialmente sin `append=true`, se detectó por caída de tamaño/hash, se restauró desde Git y se repitió como append verificado. Ambas protecciones evitaron conservar una mutación ambigua o destructiva.

---

## 2026-07-28 - El presupuesto secuencial podía privar módulos relevantes a skills requeridas posteriores

**Estado:** Corregido en Bridge 0.6.43.

**Capa / owner:** Planner global de contexto procedural / `bridge-mcp`.

**Síntoma:** `skill_bootstrap` ya ensamblaba cada skill selectivamente, pero consumía `maxContextChars` siguiendo `route.loadOrder`. Una skill requerida temprana podía cargar módulos opcionales grandes y dejar a una skill requerida posterior sólo con su core, aunque el módulo posterior tuviera mayor score y correspondiera mejor al intent.

**Evidencia:** Una ejecución real con 18.000 caracteres cargó módulos opcionales de `mssr-agent-routing` y `shared-skill-governance`, mientras `skill-routing-maintainer` perdió `routing-maintenance-loop` por presupuesto pese a ser requerida en implementación. La misma traza se convirtió en fixture controlada con dos skills requeridas: la posterior posee el módulo globalmente más relevante.

**Corrección:** El planner `global-required-core-first` materializa todos los candidatos antes de asignar presupuesto. Reserva todos los cores requeridos, luego módulos requeridos, ordena globalmente módulos opcionales de skills requeridas, admite skills opcionales como paquetes mínimos indivisibles y finalmente ordena sus módulos opcionales. También detecta secciones ya contenidas en contexto cargado y evita reinjectarlas, reportando `duplicateCharsAvoided`.

**Observabilidad:** El resumen MSSR agrega cargado/full/ahorrado, fallbacks, skips, overflow, duplicación evitada, trazas recientes, modos de planner y presión por skill. El dashboard expone estas métricas y recomendaciones de migración basadas en ejecuciones observadas.

**Migración:** `conversation-history-review` recibió manifest al aparecer como fallback completo repetido. Los cores grandes existentes no se redujeron sin más evidencia: contienen invariantes transversales y ahora quedan señalados por el dashboard para revisión posterior. No se añadió un `exclusiveGroup` real porque no apareció una pareja de procedimientos mutuamente excluyentes; mantener la fixture negativa evita inventar exclusividad.

**Regresión:** `test-selective-skill-context.mjs` prueba starvation global y deduplicación; `test-delegated-mssr-route-project.mjs` exige reserva de todos los cores requeridos y resumen observable; `bridge_verify_all` valida dashboard, schema, routing y runtime vivo.

---

## 2026-07-28 — Una guía inválida bloqueó toda la carga de contexto

**Estado:** Corregido, publicado y verificado en el servicio vivo `0.6.44`.

**Capa / owner:** `src/tools/workflow-guide-tools.ts`, `project_context_load`, `workflow_guide_recommend` y `workflow_guide_load`.

**Síntoma:** una guía concurrente que superaba el límite de `activation.phrases` hacía fallar el descubrimiento completo. `project_context_load` no devolvía contexto durable ni recomendaciones, aunque el resto de las guías era válido.

**Reproducción mínima:** colocar bajo `.bridge/workflow-guides` una `guide.json` con 41 frases, o 25 fases, y ejecutar `project_context_load` con `includeGuides=true`.

**Causa:** `discoverInRoot()` validaba cada manifest, pero no aislaba excepciones por directorio. El error de una sola guía salía del loop y abortaba todo el catálogo.

**Corrección:** la validación permanece estricta; no se elevan límites ni se truncan arrays. Cada directorio inválido produce `guideWarnings`, se excluye del catálogo y permite continuar con las demás guías. Un proyecto inválido no cae silenciosamente a una guía global homónima. La carga explícita del nombre inválido falla con su razón exacta.

**Regresión:** `scripts/test-v060-tools.mjs` crea fixtures con 41 frases y 25 fases; exige que contexto y recomendación sobrevivan con dos warnings, y que `workflow_guide_load` rechace claramente la guía inválida.

**Verificación final:** el watchdog reinició HTTP desde `0.6.43` a `0.6.44`; `bridge_verify_all` pasó todos los gates obligatorios, incluido doctor, typecheck, build, smoke HTTP, regresiones, 162 casos efectivos de routing y documentación de 126 herramientas. Un `project_context_load` vivo posterior devolvió contexto, catálogo y recomendación sin abortar.
---

## 2026-07-28 — `roblox_place_save` no pudo confirmar foreground de una ventana exacta

**Estado:** Mitigado en la operación; causa de plataforma no resuelta y sin cambio de código.

**Capa / owner:** `roblox_place_save` y `scripts/roblox-studio-save.ps1` / `bridge-mcp`.

**Síntoma:** La herramienta identificó una única ventana `D:\Dev\MyceliumFront\1.rbxl - Roblox Studio` (PID `19488`), pero `SetForegroundWindow` y `AppActivate` no lograron que `GetForegroundWindow()` devolviera su handle. El script abortó correctamente antes de enviar `Ctrl+S`.

**Reproducción mínima / evidencia:** El fallo ocurrió con `roblox_place_save` y se repitió al invocar el mismo script inmediatamente después de restaurar y enfocar Studio desde el capturador local. En ambos intentos el mensaje fue `Roblox Studio window could not be confirmed as foreground; Ctrl+S was not sent`.

**Causa:** `No resuelta`. La evidencia apunta a la política de foreground de Windows para procesos no interactivos; la selección de proceso, título y handle fue correcta.

**Mitigación aplicada:** Un helper temporal exigió una coincidencia exacta única, realizó un solo clic acotado sobre la barra de título, verificó el handle foreground y delegó al mismo `roblox-studio-save.ps1`. El script oficial devolvió `foregroundConfirmed=true`, envió sólo `Ctrl+S` y el helper fue eliminado.

**Prueba observable:** El SHA-256 de `1.rbxl` cambió de `0834d7875f90e7d463762e3d34a701b865988faff775844f9b20ce8b723410dc` a `52bf6084ceaff69744b0db1a2f3b94049ef00c2f7b49fdbc7e57d789aa9a43ed`; Studio permaneció en Edit y la escena guardada conservó la reparación esperada.

**Seguimiento:** Evaluar un fallback interno igualmente acotado para activación por clic de barra de título, con coincidencia exacta, restauración del cursor, aborto seguro y regresión aislada. No generalizar ni modificar la tool hasta reproducirlo otra vez o disponer de una prueba automatizable de alto impacto.
**Actualización 2026-07-28 — segunda aparición confirmada:** En otra sesión sobre el mismo place, `roblox_place_save` volvió a identificar correctamente PID `19488` y el título exacto `D:\Dev\MyceliumFront\1.rbxl - PlantViewport - Roblox Studio`, pero abortó antes de `Ctrl+S` porque no pudo confirmar foreground. `roblox_studio_window_capture_save`, acotado al mismo `placePath`, sí obtuvo `foregroundConfirmed=true`; el segundo `roblox_place_save` oficial guardó y verificó el cambio de SHA-256 `72393c3f5f5340687d69cb59bafe0493e183ec41a6a8cf3d1b6d43f0b5406201` → `5c1adf6f24a05604ffa8862d9c9e22a88c5941c43c8cff09f2079d46293e1f9d`. La recurrencia justifica investigar un fallback interno acotado reutilizando la activación segura ya demostrada por la captura; todavía no demuestra la causa de plataforma ni autoriza relajar la comprobación de foreground.

---

## 2026-07-28 — `execute_luau` en Client devolvió 502 y perdió temporalmente el target activo

**Estado:** No resuelta; mitigada con payload acotado, selección explícita de Studio y prueba de replicación desde un `Script` de arranque normal.

**Capa / owner:** proxy Roblox Studio, transporte HTTP y lifecycle de selección de Studio / `bridge-mcp`.

**Síntoma:** Durante la verificación de 13 plantas en Play, una llamada `execute_luau` sobre el DataModel `Client` con recorrido y JSON detallado devolvió `502: Upstream or external service errors`. El readback inmediato de `roblox_mcp_status` terminó sin respuesta; al recuperarse, la conexión veía `1.rbxl` pero había perdido el target activo. Un segundo intento grande, ya fijado al `studioId` exacto, repitió el 502.

**Reproducción mínima / evidencia:** Studio permaneció abierto y respondía en PID `19488`; `get_studio_state` confirmó que Play seguía activo con Client y Server. Entre los readbacks se observó Bridge `0.6.48` donde antes operaba `0.6.47`, pero no está demostrado que el payload causara el cambio de runtime. `roblox_mcp_studio_list(refresh=true)` recuperó el Studio `d25941ab-7d41-4e81-8631-427ec6e9c9fe` y permitió volver a fijarlo atómicamente.

**Causa:** `No resuelta`. La evidencia no separa con certeza límite o duración del payload Client, fallo upstream del proveedor, transición concurrente del Bridge ni pérdida de selección durante la reconexión.

**Mitigación aplicada:** Se dejó de reintentar el payload grande. La prueba real se movió a un `Script` temporal preexistente en Edit, ejecutado por el servidor durante el arranque normal de Play; el Client sólo realizó un sondeo Luau corto y acotado. Las llamadas posteriores fijaron el `studioId` exacto.

**Prueba de regresión operativa:** El Client devolvió `CLIENT_STARTUP_OK models=13 ports=52 parts=505 uniqueSilhouettes=13 revision=9 contract=CanonicalPlantVisualV2 serverVerified=true`. Play se detuvo y el arnés temporal fue eliminado con `leftovers=0`.

**Seguimiento:** Crear una reproducción aislada que compare payload Client corto y grande, mida tamaño/duración, preserve `studioId` y `runtimeBootId`, y diferencie explícitamente timeout upstream, restart del Bridge y pérdida de target. No atribuir el 502 al juego ni aumentar reintentos ciegos hasta demostrar la capa causal.

---

## 2026-07-30 — El schema estricto de intent MSSR bloqueaba la recuperación de vocabulario de ChatGPT Web

**Estado:** Corregido, publicado y verificado en Bridge 0.6.50.

**Capa / owner:** herramientas `skill_recommend`, `skill_route_plan` y `skill_bootstrap`, más observabilidad MSSR / `bridge-mcp`.

**Síntoma:** un caller que enviaba una categoría cercana pero no canónica podía ser rechazado por el schema MCP antes de llegar al router. El error no ofrecía una continuación reutilizable y hacía más probable que ChatGPT Web abandonara MSSR o improvisara otra llamada.

**Reproducción mínima:** llamar routing con aliases inequívocos como `local_app_development`, `inspect` y `bounded-write`, o con valores desconocidos como `bridge-mcp`, `animate` y `verification-needed`.

**Causa:** el borde de transporte y el parser canónico compartían el mismo vocabulario cerrado. Esa combinación era correcta para el motor determinista, pero no dejaba una capa de recuperación entre un error de vocabulario del modelo y la ejecución del router.

**Corrección:** el transporte acepta strings acotados; una capa nueva normaliza sólo aliases explícitos o valores canónicos ubicados de forma inequívoca en otro campo. Los valores desconocidos nunca se adivinan: devuelven candidatos, `routed=false` y un `recoveryAction` que reutiliza la misma traza. La telemetría guarda IDs allow-listed, campos y códigos, no los valores arbitrarios recibidos.

**Regresión:** `test-mssr-intent-normalization.mjs` cubre intent canónico, aliases, reubicación, ambigüedad, campos requeridos vacíos tras normalizar, recuperación same-trace y redacción. La suite completa pasó; el runtime vivo 0.6.50 normalizó los tres aliases y bloqueó el caso desconocido sin ejecutar routing.

**Fricción adicional:** durante la actualización se confundió inicialmente documentación indexada antigua con el estado actual del SDK. La verificación contra npm y documentación oficial confirmó que los paquetes v2 son estables, pero que el protocolo `2026-07-28` requiere opt-in y cambia el lifecycle sessionful. Se actualizó únicamente la rama v1 mantenida a 1.30 y se documentó una migración dual-era en `docs/MCP_V2_MIGRATION.md`.

**Seguimiento:** implementar la ruta moderna v2 en una iteración separada, manteniendo el handler sessionful legado delante de un handler moderno estricto y exigiendo pruebas vivas del túnel antes de retirar cualquier rollback.

---

## 2026-07-30 — El smoke HTTP rechazó el identificador correcto del transporte dual-era

**Estado:** Corregido y verificado contra el runtime vivo 0.6.51.

**Capa / owner:** verificación HTTP y release / `bridge-mcp`.

**Síntoma:** después de publicar y activar Bridge 0.6.51, `verify:all` aprobó doctor, build, dual-era, regresiones, routing y documentación, pero `smoke:http` falló con `Unexpected transport: streamable-http-dual-era`.

**Reproducción mínima / evidencia:** el runtime vivo respondió versión `0.6.51`, `transport=streamable-http-dual-era`, ruta legacy sessionful y ruta moderna `2026-07-28` sin sesiones. El script `test-bridge-http.ps1` todavía exigía igualdad literal con el valor anterior `streamable-http`.

**Causa:** el release cambió deliberadamente el identificador observable del transporte, pero el gate legado no se actualizó en el mismo lote.

**Corrección:** actualizar el smoke para aceptar exclusivamente el nuevo identificador y validar además los invariantes de ambas eras: legado sessionful, moderno `2026-07-28` y moderno sin sesión MCP.

**Regresión:** `smoke:http`, `test:mcp-dual-era` y `verify:all` deben pasar juntos contra el runtime vivo.

**Seguimiento:** cuando un campo de `/status` cambie como parte de un release, actualizar su consumer de verificación en el mismo commit y ejecutar el smoke contra un runtime efímero antes de publicar.

---

## 2026-07-30 — ChatGPT Web sólo expuso directamente 3 de 11 schemas MSSR

**Estado:** Mitigado en Bridge 0.6.52; la selección privada del catálogo del host permanece fuera del control de Bridge.

**Capa / owner:** catálogo del conector Web, fallback dispatch y observabilidad / `bridge-mcp` más host OpenAI.

**Síntoma:** un chat Web nuevo observó directamente sólo `skill_catalog`, `skill_recommend` y `skill_load`. Las otras ocho tools del núcleo MSSR estaban presentes en el runtime, pero seis requerían `bridge_tool_query` y dos `bridge_tool_action`.

**Reproducción mínima / evidencia:** Bridge 0.6.51 publicó 126 tools con hash `f8786f2168cf6e18`; la auditoría Web registró cobertura MSSR directa `3/11` (27,27 %), 1063 usos de `bridge_tool_query` y 306 de `bridge_tool_action`. Alcanzabilidad por wrapper no demostró exposición directa.

**Causa:** Bridge puede publicar y listar su catálogo, pero no puede inspeccionar ni forzar la selección privada de schemas que el host entrega al modelo. Antes de esta corrección tampoco existía una comparación canónica que recibiera la observación visible del caller y la contrastara sin inferencias.

**Corrección:** se añadió `bridge_connector_catalog_compare`. Recibe únicamente nombres de tools observables suministrados por el caller, los valida contra el catálogo vivo y devuelve hash, cobertura total, cobertura MSSR, nombres no reconocidos y separación de fallbacks query/action. No guarda argumentos crudos ni afirma que una ausencia de uso prueba ausencia de schema.

**Regresión:** `test-v060-tools.mjs` reproduce el baseline directo 3/11, exige 27,27 %, clasifica `skill_bootstrap` como fallback query y `mssr_trace_record` como fallback action, y conserva explícitamente `wrapperReachabilityIsDirectExposure=false`.

**Seguimiento:** usar la comparación en chats nuevos o después de refrescar el conector. Sólo atribuir una mejora al host cuando cambie la lista directa observada; no retirar wrappers mientras la cobertura dedicada permanezca incompleta.

## 2026-07-30 — ChatGPT Web necesitaba discovery repetido para tools MSSR omitidas

**Estado:** Corregido en Bridge 0.6.53; la selección privada del catálogo del host sigue fuera del control de Bridge.

**Síntoma:** Chats nuevos exponían 102/127 tools directas pero sólo 3/11 tools MSSR. Para alcanzar `skill_bootstrap`, algunas ejecuciones buscaban documentación o schemas antes de usar `bridge_tool_query`, aumentando latencia y períodos sin feedback. El dashboard mostraba outcomes y loads, pero no separaba la ruta física directa/delegada ni el tiempo hasta la primera acción de dominio.

**Reproducción / evidencia:** La auditoría Web sobre runtime 0.6.52 y hash `c533eb541503ab88` observó 102 tools directas, MSSR directo 3/11, transporte legacy y `bridge_connector_catalog_compare` accesible sólo mediante query. El reinicio del conector no cambió esa selección.

**Causa:** El host decide qué schemas dedicados publica. Bridge ya ofrecía wrappers seguros, pero el contrato exigía schema-first incluso cuando una respuesta MSSR acababa de construir argumentos exactos. La proyección por perfil no unía `mssr_events` con las llamadas físicas correlacionadas por `trace_id`.

**Corrección:** Routing devuelve una política `direct-then-delegated` y `nextAction.fallback` listo para ejecutar. Los wrappers permiten saltar discovery cuando Bridge ya suministró argumentos autoritativos. El observatorio agrega directas, query, action, tasa fallback, desvíos preparatorios, primera acción, span y recordatorios idle por caller/modelo, manteniendo una sola llamada física y un objetivo lógico delegado.

**Regresión:** `scripts/test-v060-tools.mjs` exige fallback exacto para `skill_bootstrap`, verifica que los wrappers no fuercen discovery redundante y proyecta una traza mixta con 2 llamadas directas, 1 query y 1 action sin duplicar cardinalidad. La suite completa y el dashboard HTTP validan el contrato.

**Seguimiento:** Comparar estas métricas en chats Web nuevos y observar si futuras revisiones del host elevan la exposición MSSR directa o negocian MCP moderno. No interpretar idle como prueba de render o razonamiento privado.

---

## 2026-07-30 — Integración de GLB local en Roblox bloqueada por ausencia de importador/assetId verificable

**Estado:** Corregido y verificado en Bridge 0.6.54 y MyceliumFront.

**Capa / owner:** capacidad de importación de assets del conector Roblox Studio / Bridge y flujo de handoff de modelos locales.

**Síntoma:** el paquete B003 de MyceliumFront contiene Hero/LOD1/LOD2 GLB verificados, pero el catálogo vivo de Studio sólo ofrece `insert_asset` por assetId numérico y no un importador de GLB local. No existe un assetId ni una fuente B003 en Studio, ReplicatedStorage o ServerStorage.

**Reproducción mínima / evidencia:** con Studio único `1.rbxl` activo en Edit, `roblox_mcp_tool_list` expone 27 tools; `insert_asset` exige `assetId`, mientras que la búsqueda de `B003` y `mushroom-single-b-family` no devuelve instancias. Los archivos locales se verificaron contra `lod-package-report.json`: Hero `eaecef87…`, LOD1 `c682f553…`, LOD2 `ce0760fe…`.

**Causa:** el conector soporta inserción de contenido ya registrado en Roblox, no ingestión de un `.glb` arbitrario desde disco. Un import manual o un uploader propietario no puede sustituirse por una geometría procedural ni por un assetId inventado.

**Corrección aplicada:** Bridge 0.6.54 añadió `roblox_asset_upload`, un uploader batch de Model GLB/GLTF/FBX mediante Open Cloud con SHA-256 obligatorio, confirmación exacta de creator, secreto sólo por variable de entorno, polling, readback y manifiesto sin secretos. Como el entorno actual no tenía API key, el primer lote se importó mediante el 3D Importer autenticado de la única Studio abierta. Hero/LOD1/LOD2 quedaron montados como templates visuales de `MushroomPortVisual`; `InteractionRoot`, EntityId, puertos y hitbox permanecieron independientes.

**Regresión / gate:** `test-v060-tools.mjs` valida schema, clasificación destructiva y error seguro sin variable de entorno; el catálogo vivo 0.6.54 expone 128 tools e incluye `roblox_asset_upload`. MyceliumFront verificó los tres templates, cero visuales colisionables/consultables, una sola variante LOD visible en Client, cero errores Client/Server, post-Stop limpio y guardado con SHA-256 `D775732F8258A2F40036090356304865672E3A645ED1B69B502ED3FDAB183730`.

**Seguimiento:** configurar `ROBLOX_OPEN_CLOUD_API_KEY` sólo en entornos autorizados para que futuros agentes usen la ruta no interactiva. Mantener el 3D Importer como fallback autenticado y registrar como fricción cualquier carrera de replicación o fallo de confirmación de foco durante guardado.

---

## 2026-07-30 — La primera selección LOD del cliente compitió con la replicación inicial

**Estado:** Corregido y verificado en `1.rbxl`.

**Capa / owner:** lifecycle Client/Server del controlador LOD / MyceliumFront.

**Síntoma:** el atributo cliente indicaba `LOD2`, pero una inspección inicial encontró simultáneamente 40 piezas Hero y una pieza LOD2 visibles.

**Reproducción mínima / evidencia:** crear un `MushroomPortVisual` en Server dentro de una VM fresca y observarlo en Client después de la primera muestra del controlador. El servidor replicó propiedades del Hero después de la primera aplicación local.

**Causa:** `SetLOD` retornaba temprano al ver que `ActiveLOD` ya coincidía, aunque las transparencias replicadas todavía no estaban estabilizadas.

**Corrección:** cada transición nueva se reaplica durante tres muestras de 0,2 segundos; después el controlador deja de tocarla. El loop sigue siendo compartido y conserva máximo un Hero.

**Regresión:** Client fresco terminó con `LOD2=5/5`, `Hero=0/72`, `LOD1=0/5`, controlador presente y cero errores; Server conservó `InteractionRoot` y la hitbox.

**Seguimiento:** si la replicación vuelve a sobreescribir presentación local, medir el orden de propiedades y migrar la visibilidad a una propiedad exclusivamente local en lugar de aumentar muestras sin evidencia.

---

## 2026-07-30 — Edición Studio reportó éxito sin aplicar un reemplazo y el primer guardado no obtuvo foco

**Estado:** Recuperado; seguimiento abierto para las herramientas propietarias.

**Capa / owner:** Roblox Studio MCP `multi_edit` y Bridge `roblox_place_save`.

**Síntoma:** `multi_edit` informó dos ediciones aplicadas sobre `ConnectionFactory`, pero el readback no contenía `resolvedSourcePortId` y una prueba invertida conservó cactus→girasol. Más tarde, el primer `roblox_place_save` rechazó correctamente enviar `Ctrl+S` porque no pudo confirmar Studio como foreground.

**Reproducción / evidencia:** después del resultado exitoso de `multi_edit`, `script_grep("resolvedSourcePortId")` devolvió cero coincidencias y el probe runtime produjo `source=C003_Harness_13_CactusSentry`. El guardado devolvió `Roblox Studio window could not be confirmed as foreground; Ctrl+S was not sent`, PID `19488`.

**Causa:** la causa del falso positivo de `multi_edit` queda no resuelta. El fallo de guardado fue una restricción observable de foco de Windows, no pérdida de estado de Studio.

**Corrección:** se reaplicaron dos reemplazos literales separados y se exigió readback antes de Play. La prueba fresca produjo `source=SolarBloom`, `target=CactusSentry`, `flow=2`, `Powered=true` y balance `0`. Para persistir, se enfocó exclusivamente la ventana confirmada por PID/título y se repitió `roblox_place_save`, que verificó `1.rbxl` con SHA-256 `5077B3F43DDE1476C006E5D3FB4E0E39AE9AC5F1B28BEDCCFA95BE53F99ED9E7`.

**Regresión:** nunca aceptar éxito de mutación Studio sin `script_read`/`script_grep`; nunca sustituir el guardador acotado por un `Ctrl+S` no verificado. El segundo guardado confirmó Edit, ruta exacta, foreground y cambio de mtime.

**Seguimiento:** auditar por qué `multi_edit` contabilizó como aplicada una sustitución ausente y mejorar la recuperación de foco de `roblox_place_save` sin ampliar su alcance.

**Recurrencia observada:** en la corrección inmediatamente posterior, `roblox_place_save` volvió a rechazar dos veces el mismo PID/título aunque `WScript.Shell.AppActivate()` devolvió `true`. El fallback acotado activó ese título exacto, envió sólo `Ctrl+S` y verificó que el SHA-256 de `1.rbxl` cambió de `5077B3F43DDE1476C006E5D3FB4E0E39AE9AC5F1B28BEDCCFA95BE53F99ED9E7` a `A942A9D434BCDAAE31E8D93C3BD5808864AED1FF3C0A17EB9757CF58763E50E2`. Esto confirma que la recuperación de foco necesita un gate alternativo verificable.

## 2026-07-30 — Studio QA cannot synthesize GUI button/key input through ExecuteLuau

- **Estado:** Mitigado; no defecto del juego.
- **Capa / owner:** Roblox Studio MCP sandbox / Bridge integration evidence.
- **Síntoma:** `TextButton:Activate()` no existe y `VirtualInputManager:SendKeyEvent` falla con `lacking capability RobloxScript` desde `execute_luau` Client.
- **Reproducción / evidencia:** intento acotado sobre `PlacementGui.OpenBuildButton` durante Play de MyceliumFront; ambas llamadas fueron rechazadas por el sandbox y quedaron en Output.
- **Causa:** el contexto de comandos del Assistant no posee autoridad para sintetizar input de usuario ni una API pública `Activate` en `TextButton`.
- **Corrección aplicada:** se validó el contrato autoritativo mediante atributos replicados y el remoto real `BuildActionRequest`; `RemovePlant` aceptó una planta inicial del jugador y limpió dos conexiones sin dangling.
- **Regresión:** en futuras QA, no usar estas dos APIs como prueba automatizada de UI; separar interacción visual humana de validación de remotos/estado. Clasificar estos mensajes como artefactos de QA, no errores runtime del juego.
- **Seguimiento:** considerar una herramienta MCP dedicada y limitada para input de Play sólo si este bloqueo se repite y la prueba visual humana resulta insuficiente.

## 2026-08-01 — Input y captura de Roblox MCP agotaron tiempo; guardado volvió a rechazar foreground

- **Estado:** No resuelto; el juego y el catálogo se recuperaron sin reiniciar.
- **Capa / owner:** Roblox Studio MCP `user_mouse_input`/`screen_capture` y Bridge `roblox_screen_capture_save`/`roblox_place_save`.
- **Síntoma:** dos llamadas acotadas a `user_mouse_input` agotaron 60 s sin aplicar el clic. Luego `roblox_screen_capture_save` mantuvo una operación activa durante más de dos minutos y no produjo archivo. Tras liberarse la cola, `roblox_place_save` volvió a abstenerse de enviar `Ctrl+S` porque no confirmó foreground para PID `19488` y el título exacto de `1.rbxl`.
- **Evidencia:** `roblox_mcp_status` mostró `activeOperations=1` durante la captura y volvió a `0`; consultas pequeñas Client/Server, Stop y consola funcionaron después. El save devolvió literalmente `Ctrl+S was not sent`.
- **Causa:** no resuelta. El patrón apunta al lifecycle/foco del proveedor, no a la lógica de MyceliumFront.
- **Corrección/recuperación:** no se apilaron mutaciones; se esperó la liberación, se verificó el mismo Studio y modo, se cerró Play por `start_stop_play` y se documentó el guardado como pendiente. Una captura de ventana se usó sólo para revisión preliminar, no como evidencia del pipeline.
- **Regresión:** añadir smoke tests de `user_mouse_input` y `screen_capture` que confirmen finalización/cancelación y cero operaciones activas; mejorar `roblox_place_save` con un gate alternativo verificable sin ampliar el target más allá del PID/título exactos.

- **Recurrencia 2026-08-01, proof CS2:** `roblox_place_save` volvió a rechazar correctamente el primer intento sobre PID `19488` y título exacto `D:\Dev\MyceliumFront\1.rbxl - Roblox Studio` porque no confirmó foreground; `Ctrl+S` no fue enviado. Se seleccionó y activó la única ventana coincidente mediante Computer Use, sin enviar teclas, y se repitió el guardado acotado. El segundo intento confirmó foreground, Edit y cambio de disco de SHA-256 `7f973feeffc2055145eaab797eddaeb05bfb31298460927240247d002bf9d9eb` a `2e109c7241a9be5a83569fcc03c8013eaeff26b8ee027fa0bdfbd502bc635c53`. La causa del fallo inicial de foco sigue no resuelta; queda reproducido el mismo patrón y la misma necesidad de gate alternativo verificable.

- **Recurrencia 2026-08-01, proof CS2 V4:** el catálogo vivo ya no expuso `get_script_source`; el intento falló sin mutación y la recuperación correcta fue refrescar `roblox_mcp_tool_list`, leer el schema vivo y usar `script_read`. Además, `screen_capture` devolvió bytes JPEG (`image/jpeg`, firma `/9j/`) y `image_asset_save` rechazó correctamente el primer destino `.png` antes de escribir; repetir con `.jpg` produjo tres masters válidos de 1360×457 con SHA-256 y dashboard sin archivos faltantes. El primer `roblox_place_save` volvió a abstenerse por foreground; tras activar exclusivamente la ventana exacta mediante Computer Use, el segundo intento verificó cambio de `1.rbxl` de `da5793e9fcf200b357457215a32cd09db6bdc8a57e9f69ea75c9313c051eff49` a `def67f681c5a34be9b63923beb74d35198a7290f8aaa25c9bace52e4b800de42`. Regresión: consumir siempre el catálogo/schema vivo, derivar la extensión desde el MIME/firma y mantener el save fail-closed con recuperación de foco acotada.

- **Recurrencia 2026-08-01, build lab CS2 V5:** cuatro capturas solicitadas con destino `.png` volvieron a reportar `image/jpeg`; se preservaron los originales y se copiaron con extensión `.jpg` antes de registrar el run `crater-seed-cs2-v005-build-lab`, cuyo gate verificó cuatro hashes sin faltantes. `roblox_place_save` identificó PID `19488` y el título exacto pero abortó antes de `Ctrl+S`; Computer Use activó únicamente esa ventana y el segundo intento oficial verificó Edit y cambio de SHA-256 `def67f681c5a34be9b63923beb74d35198a7290f8aaa25c9bace52e4b800de42` → `bce5a4b65d5086ad77dc1af1da230dea9e54adbb7145607320cc197d167a14a5`. El patrón confirma dos seguimientos abiertos: extensión derivada del MIME real y fallback interno de foreground tan acotado como el guardador actual.

---

## 2026-08-05 — Imágenes generadas no podían persistirse desde parámetros de archivo de ChatGPT

**Estado:** Corregido y verificado en source/runtime `0.6.62`; pendiente confirmar la tool dedicada desde un chat nuevo cuyo catálogo directo incluya el schema actualizado.

**Capa / owner:** `src/tools/image-tools.ts`, `src/tools/types.ts`, `src/tool-registry.ts` y contrato de tools ChatGPT Apps/MCP.

**Síntoma:** los resultados de `image_gen` llegaban al chat como referencias de archivo autorizadas, pero `image_asset_save` sólo aceptaba texto Base64/data URL. Pasar un `file_id` como Base64 falló por payload inválido; la ruta temporal `/mnt/data` del host tampoco era visible para el proceso Bridge. Después del restart, el runtime tenía la tool nueva, pero el catálogo directo de la conversación actual permaneció stale.

**Reproducción mínima / evidencia:**

```text
image_asset_save(base64="file_...") -> Base64 inválido
binary_file_info("/mnt/data/...") -> ruta fuera de roots / no compartida
restart Bridge 0.6.62 -> runtime actualizado, catálogo directo del chat sin refresh
```

**Causa demostrada:** el Bridge no declaraba un parámetro superior de archivo ni `_meta["openai/fileParams"]`. Por lo tanto el host no transformaba la referencia autorizada en un objeto con `download_url`, `file_id`, `mime_type` y `file_name`; tratarla como string o ruta local no podía preservar los bytes originales.

**Corrección aplicada:** se añadió `image_asset_import_files`, que:

- declara `files` en `_meta["openai/fileParams"]`;
- acepta objetos de archivo autorizados con `download_url`, `file_id` y MIME/nombre opcionales;
- descarga con límite de tiempo y bytes;
- exige HTTPS, salvo loopback HTTP exclusivo para pruebas locales;
- valida firma real, MIME, dimensiones y extensión;
- persiste exactamente los bytes recibidos, calcula SHA-256 y registra procedencia;
- reutiliza el manifiesto atómico del pipeline de imágenes existente.

**Prueba de regresión:**

- PNG fixture de 67 bytes importado byte por byte, con SHA-256 y dimensiones `1×1` idénticos;
- URL HTTP no-loopback rechazada;
- `npm run check` y `npm run build` pasaron;
- `scripts/test-v060-tools.mjs` pasó con `139` tools y validó schema, riesgo y `openai/fileParams`;
- `npm run docs:tools` y `npm run docs:tools:check` pasaron;
- Bridge reinició correctamente en `0.6.62`.

**Seguimiento:** abrir una conversación nueva y ejecutar `image_asset_import_files` mediante su schema directo con un resultado real de `image_gen`. La recuperación exacta desde caché local de Chrome funcionó para este incidente, pero no debe convertirse en el flujo normal ni en sustituto del parámetro de archivo autorizado.

## 2026-08-05 — `blender_viewport_screenshot` aceptaba framebuffers anteriores como evidencia de la vista actual

**Estado:** Corregido y verificado en source/runtime `0.6.63`.

**Capa / owner:** `integrations/blender/mauro_blender_bridge.py`, `src/tools/blender-tools.ts`, `scripts/blender-viewport-window-capture.ps1` y contrato de evidencia visual Blender.

**Síntoma observable:** después de cambiar `region_3d` entre vistas ortográficas, la herramienta podía devolver un PNG del framebuffer anterior. Se reprodujo metadata `LEFT` acompañada por píxeles de `RIGHT`; hashes distintos, objetos existentes y quaternions correctos no detectaban por sí solos la falsedad semántica. Un trace previo cerró 6/6 usando esas capturas.

**Experimentos descartados:** retrasar `bpy.ops.screen.screenshot_area`, forzar `tag_redraw`/`redraw_timer` y dibujar mediante `GPUOffScreen` no garantizó el lado visible actual de pares de Image Empties coplanares.

**Causa raíz:** la captura ocurría sobre memoria/framebuffer de Blender que no necesariamente había sido presentado tras el cambio programático de vista. El contrato confundía orientación runtime con frescura de píxeles.

**Corrección:** Blender entrega PID, región exacta y orientación observada mediante `get_viewport_capture_context`; Bridge enfoca y valida esa ventana exacta, espera un intervalo acotado y captura mediante `CopyFromScreen` sólo la región cliente del viewport. El comando directo antiguo ahora falla explícitamente como freshness-unsafe.

**Regresión:** `scripts/test-blender-viewport-capture.mjs` exige pinning por PID, bounds del viewport, validación de foreground, resize acotado, ausencia de `screenshot_area` y uso del helper exact-window. La prueba viva en un Blender nuevo, puerto `9879`, produjo seis capturas cardinales correctas y distintas en `electronics-repair-simulator/blender/review/workbench_v004/bridge_063_live`.

**Contrapartida conocida:** se capturan los píxeles realmente presentados; un overlay visible sobre Blender también puede aparecer. La revisión semántica debe abrir los PNG y rechazar evidencia obstruida, no confiar sólo en metadata o hashes.
## 2026-08-05 — La sesión Blender conectada no demostraba proyecto correcto ni concurrencia segura

**Estado:** Corregido y verificado en runtime `0.6.64` con addon Blender `0.3.0`.

**Capa / owner:** `integrations/blender/mauro_blender_bridge.py`, `src/tools/blender-tools.ts`, `src/tools/image-tools.ts`, `integrations/images/prepare_reference_pack.py` y skills Blender.

**Síntoma observable:** una herramienta podía encontrar un puerto Blender sano y continuar aunque ese puerto perteneciera a otro `.blend`. El estado no exponía última carga/guardado, modificación en disco, dirty state ni actividad reciente humana. Además, generar referencias mientras Mauro modelaba no tenía un modo contractual que prohibiera foco, captura o mutación del Blender vivo.

**Riesgo:** trabajar sobre el proyecto equivocado, robar foco, reencuadrar el viewport, mezclar cambios humanos y del agente, guardar accidentalmente una escena dirty o instalar referencias durante una sesión de modelado activa.

**Corrección:** el addon publica ruta exacta, PID, estado dirty/saved, timestamp de disco, escena/modo/objeto activo y actividad de carga, guardado y depsgraph clasificada como Bridge o human/external. Las herramientas usan cuatro modos (`reference-only`, `inspect`, `scene-write`, `foreground-capture`), exigen `expectedBlendFile` para interacción viva, rechazan drift de ruta o puerto y bloquean foco/escritura ante actividad humana reciente salvo override explícito. Otras instancias se reportan y nunca se cierran automáticamente.

**Automatización de referencias:** `image_reference_pack_prepare` persiste atómicamente `coordination.operationMode`, `userModeling`, `targetBlendFile`, `blenderInteractionAllowed=false`, instalación diferida y la lista de herramientas Blender prohibidas. Esto permite que ChatGPT genere y deje referencias listas mientras Mauro continúa modelando sin tocar la sesión.

**Evidencia runtime:** una instancia aislada en puerto `9884` quedó fijada a `PID 9644` y al `.blend` v003 exacto; reportó carga, estado saved/clean y timestamp/hash de disco. `reference-only` devolvió `blenderInteractionAllowed=false`; una ruta v002 fue rechazada; `blender_open` se negó a redirigir el puerto; una edición diferida disparó `human-or-external` y bloqueó `scene-write`. Se detectaron otras tres instancias —una dirty— sin cerrarlas ni enfocarlas. El `.blend` conservó SHA-256 `3a9531f3fd961dc14be8efd9c53b2c350d3242229dfa56ecf01655c5d041f805`; sólo se cerró el PID aislado sin guardar.

**Regresiones:** `scripts/test-blender-session-coordination.mjs`, casos MSSR positivos/negativos/continuación, manifiesto reference-only en `test-blender-reference-pipeline.mjs`, validación de skills y prueba runtime aislada por puerto/PID.




## 2026-08-06 — Continuidad MSSR stateless ambigua entre repositorios y catálogo Web stale

**Estado:** Continuidad corregida en Bridge 0.6.65; exposición directa del catálogo mitigada y verificada, con selección final todavía propiedad del host.

**Capa / owner:** `src/mssr-trace-context.ts`, regresiones de trazas, wrappers Bridge y catálogo del conector ChatGPT Web.

**Síntoma observable:** al alternar entre repositorios dentro de la misma sesión Web, una llamada stateless podía encontrar dos trazas abiertas del mismo caller y quedar `mssr-trace-ambiguous`, aunque una ruta había sido planificada recientemente y la otra llevaba mucho tiempo inactiva. En paralelo, el runtime publicaba 139 tools pero el catálogo directo de la conversación ya abierta conservaba 127 y omitía doce schemas nuevos, incluido `image_asset_import_files`.

**Causa demostrada:** la resolución por sesión buscaba primero coincidencia exacta de proyecto y, si no existía, devolvía todas las trazas de esa sesión sin aplicar la dominancia temporal ya usada en otros scopes. El segundo comportamiento no nace en Bridge: el host fija su catálogo observable al conectar y Bridge no puede forzar esa selección privada desde el servidor.

**Corrección:** cuando existe una coincidencia exacta sesión/proyecto se conserva; si no existe, el coordinador aplica la regla de ruta reciente a las candidatas de la misma sesión. Sólo una ruta planificada dentro de la ventana puede desplazar candidatas stale; dos rutas frescas continúan siendo ambiguas. Las tools de proceso y los wrappers mantienen `traceId` explícito para selección deliberada. `bridge_connector_catalog_compare` verificó 127/139 schemas directos (91,37 %), MSSR 11/11 directo y listó las doce omisiones sin confundir wrapper con exposición dedicada.

**Regresión:** `test-mssr-trace-contract.mjs` crea dos trazas de la misma sesión, envejece una y exige que una llamada stateless desde un tercer proyecto herede la ruta fresca sin warning; el fixture concurrente existente sigue exigiendo ambigüedad cuando ambas rutas permanecen compatibles y recientes.

**Seguimiento:** después de activar 0.6.65, solicitar reinicio completo y volver a comparar el catálogo visible. Si la conversación conserva 127 tools, usar `bridge_tool_query`/`bridge_tool_action` y abrir un chat nuevo para obtener schemas dedicados; no duplicar tools ni afirmar que Bridge puede refrescar el catálogo privado del host.

## 2026-08-06 — Hardening de publicación, imágenes y lifecycle Web

**Estado:** Corregido en Bridge 0.6.66.

**Síntomas observados:** cierres multi-repositorio requirieron scripts temporales y cientos de llamadas wrapper; `image_asset_save` falló repetidamente con payloads no autoritativos y no ofrecía rollback conjunto con el manifiesto; el reminder Web podía aparecer durante builds largos; conflictos de edición y sesiones vencidas devolvían poca evidencia; varias fallas quedaban como `unknown`.

**Causa:** faltaban una operación manifest-driven de alto nivel, una transacción única para imágenes+manifest, un lease de progreso distinto de las fases MSSR y categorías/recovery estructurados en los límites de edición, catálogo y terminal.

**Corrección:** se agregó `git_multi_repo_publish`; persistencia atómica con readback y restauración; `progress` con lease acotado y outcome multidimensional; hashes/rangos/contexto en ediciones; detalle de fallback por tool ausente; preflight de sesiones y taxonomía específica de integridad, payload, fuente, estado stale, remoto y safety guard.

**Regresión:** `test-git-multi-repo-publication.mjs`, `test-image-persistence.mjs`, `test-image-file-import.mjs`, `test-system-hardening.mjs`, `test-mssr-trace-contract.mjs` y `test-selective-skill-context.mjs`, integrados en `test:regressions`. El gate completo verifica además 140 tools, routing y `TOOLS.md`.

**Límites:** la transacción de publicación es segura y verificable por repositorio, no atómica entre repositorios. El host de ChatGPT sigue siendo dueño de refrescar su catálogo dedicado; la reachability por wrapper no se reporta como exposición directa.

## 2026-08-08 — Un schema Web stale impedía reenviar `projectRoot` aunque el runtime ya lo soportaba

**Estado:** Corregido completamente en Bridge 0.6.72; 0.6.71 cubrió el caso intra-instancia, pero la verificación live mostró que ChatGPT Web podía encadenar las dos llamadas por instancias MCP distintas. El refresco visual del catálogo dedicado continúa siendo propiedad del host.

**Capa / owner:** continuidad de contexto de proyecto entre `project_context_load` y MSSR / `bridge-mcp`.

**Síntoma observable:** `project_context_load` devolvía un `nextAction` que pedía reutilizar `projectRoot`, y el runtime/source de `skill_bootstrap` ya declaraba ese campo, pero una conversación ChatGPT Web abierta conservaba un schema dedicado anterior que no permitía enviarlo. El bootstrap seguía siendo invocable, pero perdía el ensamblado modular del proyecto salvo usar un wrapper o abrir un chat con catálogo renovado.

**Causa demostrada:** el host puede cachear el catálogo dedicado durante la vida de una conversación. Bridge ya conservaba el proyecto cargado para atribución de trazas, pero no conservaba la ruta exacta para inyectarla en los argumentos efectivos de `skill_recommend`, `skill_route_plan` o `skill_bootstrap`.

**Corrección:** Bridge conserva el root exacto observado por `project_context_load` en scope de sesión + `workflowKey`, además del fallback local para sesiones anónimas. Si una llamada MSSR posterior no declara `projectRoot`, lo inyecta antes de tracing, validación y dispatch, incluso si esa llamada llega a otra instancia MCP del mismo host session. Un argumento explícito siempre gana. El root se reemplaza sólo cuando ese mismo scope carga otro proyecto; múltiples roots anónimos no se adivinan. La documentación de `project_context_load` explica este fallback.

**Regresión:** `test-delegated-mssr-route-project.mjs` ejecuta `project_context_load` y luego un `skill_bootstrap` directo sin `projectRoot`; exige que el resultado reporte exactamente el root cargado. La suite existente conserva además continuidad de wrappers, sesiones nombradas/anónimas y ambigüedad segura.

**Límite:** Bridge no puede reemplazar ni refrescar por sí mismo el schema privado ya cacheado por ChatGPT Web. La corrección hace que ese drift no pierda el proyecto cuando existe un único root inequívoco; un chat nuevo sigue siendo la forma de obtener el schema dedicado actualizado.

## 2026-08-09 — Acumulación no acotada de snapshots agotó el disco del host

**Estado:** Contenido redundante podado y runtime migrado; prevención automática pendiente.

**Capa / owner:** persistencia local de `data/workspace-snapshots` y operación del MauroPrime Bridge.

**Síntoma observable:** `C:` llegó a 0,08 GiB libres. `C:\Dev\bridge-mcp\data\workspace-snapshots` ocupaba 6,052 GiB y contenía 305 snapshots; aproximadamente 4,187 GiB correspondían a medios.

**Causa demostrada:** los snapshots se acumulaban sin una retención efectiva. Las imágenes generadas de Codex (~18 MiB) y los paquetes locales de Codex/ChatGPT no explicaban el crecimiento principal.

**Corrección:** se congeló un plan durable con hashes en `D:\Dev\_migration-manifests\bridge-snapshot-pruning-plan.json`; se conservaron el snapshot más reciente y el completo más reciente por cada uno de los 14 `sourceRoot`. Se eliminaron 288 candidatos exactos (5,690 GiB), sin fallos, y quedaron 17 snapshots protegidos (0,363 GiB). El repositorio y sus datos restantes se migraron con manifiesto SHA-256 idéntico a `D:\Dev\bridge-mcp`; `C:\Dev\bridge-mcp` quedó como junction de compatibilidad. El servicio HTTP se reinició desde `D:` y respondió `live` y `ready`.

**Regresión / verificación:** postflight con `remainingCandidateCount=0`, `protectedMissingCount=0`, 17 directorios reales y segunda selección con cero candidatos. El plan de poda tiene SHA-256 `F5BB3C9EE1AE39CC993C539920C0CC0A9B1B0577C0466BA189BAF0F1E3417A35`.

**Seguimiento:** implementar y probar una política de retención automática antes de considerar cerrado el riesgo de recurrencia. La poda destructiva siempre debe partir de un plan persistido, validar que cada objetivo sea hijo directo del root de snapshots y proteger explícitamente los IDs retenidos.

## 2026-08-11 — `git_multi_repo_publish` dejó validaciones Godot headless activas en Windows

**Estado:** Abierto; publicación recuperada con workaround acotado, prevención pendiente.

**Capa / owner:** runner de validaciones de `git_multi_repo_publish` y lifecycle de procesos hijo en MauroPrime Bridge.

**Síntoma observable:** un preflight cuya validación invocaba `Godot.exe --headless` mediante el call operator `&` de PowerShell agotó el timeout y dejó varios procesos Godot headless activos. Las mismas suites ejecutadas directamente desde PowerShell terminaron en aproximadamente un segundo y pasaron.

**Evidencia mínima:** la publicación de GodotAtlas falló sólo en la validación encapsulada; después del timeout se enumeraron procesos cuyo command line exacto era `Godot.exe --headless --path D:\Dev\GodotAtlas --script res://tests/test_atlas_(editor|services).gd`. Se detuvieron únicamente esos PIDs y la publicación posterior completó sus gates.

**Causa:** No resuelta. La diferencia entre la ejecución encapsulada y la directa apunta al tratamiento del comando PowerShell o al cleanup del árbol de procesos al vencer el timeout; no demuestra un defecto en las suites Godot.

**Corrección aplicada:** se reemplazaron las validaciones npm por `powershell -NoProfile -Command` con `Set-Location`, se ejecutaron las suites Godot directamente fuera del runner y se cerraron sólo los procesos headless identificados por command line. No se cambió todavía el runtime de Bridge.

**Regresión pendiente:** agregar un fixture Windows con ruta de ejecutable que contenga espacios y call operator de PowerShell; forzar timeout y exigir que el proceso y todos sus hijos terminen. El caso nominal debe comprobar también exit code, stdout y ausencia de procesos huérfanos.

**Seguimiento:** reproducir en el owner de `git_multi_repo_publish`, corregir quoting/lifecycle mínimo y publicar únicamente después del gate Windows. El catálogo directo stale observado en la misma tarea ya está cubierto por los incidentes de catálogo del host del 6 y 8 de agosto; no se duplica aquí.


## 2026-08-14 — `bridge_tool_query` contradecía la clasificación read-only del registry

**Estado:** Corregido en source y activado en el runtime Bridge 0.6.92 mediante build aislado; publicación Git pendiente de integración con el trabajo paralelo del repositorio.

**Capa / owner:** `src/tool-registry.ts`, clasificación de riesgo y wrappers `bridge_tool_query` / `bridge_tool_action`.

**Síntoma observable:** `project_change_consistency` declaraba `readOnlyHint=true` en su schema y aparecía dentro de `bridge_health.riskSummary.readOnly`, pero `bridge_tool_query` lo rechazaba con `not classified read-only`.

**Causa demostrada:** el registry publicaba annotations finales por tool, pero los wrappers autorizaban dispatch contra los Sets estáticos `readOnlyToolNames` / `destructiveToolNames`. Una tool con annotation explícita correcta podía por lo tanto divergir del wrapper.

**Corrección:** se agregó una clasificación única derivada de las annotations finales registradas (`read-only`, `neutral`, `destructive`). `bridge_tool_query`, `bridge_tool_action` y `riskSummary` consumen esa misma clasificación. Annotations finales contradictorias (`readOnlyHint=true` y `destructiveHint=true`) fallan cerradas. Los Sets estáticos quedan sólo como defaults de annotation para contratos legacy, no como autoridad de dispatch.

**Regresión / evidencia:** `scripts/test-project-change-consistency.mjs` reproduce el caso real, exige que el query delegado acepte `project_change_consistency`, que el action lo rechace por read-only, que el query rechace `project_context_update` y que annotations contradictorias fallen. Pasaron `npm run check`, build focal, `test-v060-tools`, `git diff --check` y `npm run test:regressions`. Tras restart HTTP controlado, el runtime vivo devolvió `classification=read-only` para `bridge_tool_query -> project_change_consistency`; los dos negativos de seguridad también fueron rechazados correctamente.

**Aislamiento del runtime:** como el worktree contenía cambios paralelos de narrated-media/workflow, el `dist` activo se reconstruyó desde HEAD 0.6.92 más únicamente `src/tool-registry.ts` corregido en un worktree temporal. El worktree temporal fue eliminado después del restart y los cambios paralelos no se activaron.

**Seguimiento:** integrar este hotfix en el próximo commit/release coherente usando sólo sus paths y el gate `project_change_consistency(scope=staged)`; no reintroducir una lista de dispatch separada de las annotations finales.


## 2026-08-14 — Uploaded media could bypass the canonical narrated-media pipeline

**Estado:** Corregido en Bridge 0.6.93.

**Capa / owner:** Bridge workflow-guide discovery, `narrated-media-review`, and MSSR route/bootstrap adapter integration.

**Síntoma observable:** direct requests such as listening to or transcribing an uploaded audio/video could bypass the existing `narrated-media-review` workflow and fall back to an improvised generic ASR/Whisper path. Pure transcription was also listed as a negative activation case, so the canonical `media_review_ingest` capability was not guaranteed to be selected for the simplest media request.

**Causa demostrada:** workflow-guide discovery was not surfaced by `skill_route_plan` / `skill_bootstrap`, the narrated-media activation contract excluded pure transcription, and Bridge server/tool instructions did not explicitly require checking the existing media pipeline before ad-hoc fallback.

**Corrección:** broadened narrated-media activation to listening/transcription/meme/video requests, made `media_review_ingest` the canonical first path while healthy, exposed workflow-guide recommendation through routing and auto-load through bootstrap, and required transcript/audio plus representative-frame evidence for audiovisual interpretation. Generic ASR fallback now requires an observable canonical-path failure or unavailability.

**Regresión / evidencia:** `scripts/test-workflow-guide-routing.mjs` verifies recommendation/bootstrap routing and a nearby unrelated negative; `scripts/verify-narrated-media-workflow.mjs` verifies activation and fallback/evidence contracts. During publication review the verifier itself contained literal `\\n` sequences and failed `node --check`; that defect was corrected before the release gates were run.

**Seguimiento:** keep workflow guides as Bridge-owned orchestration and MSSR skills as portable capability routing. Do not duplicate the narrated-media procedure into a second skill merely to improve activation.

## 2026-08-22 — Compact `skill_bootstrap` starved pagination with metadata

**Estado:** Corregido en Bridge 0.6.115 y verificado en runtime real.

**Capa / owner:** serialización compacta y continuación de contexto de `skill_bootstrap` / `skill_context_next` en Bridge; la selección semántica y el orden de unidades siguen perteneciendo a MSSR.

**Síntoma observable:** una ruta de verificación válida con proyecto inicializado falló antes de entregar la siguiente skill: la metadata compacta ocupó 30.650 de 32.000 caracteres, el cálculo quedó limitado a 256 caracteres y Bridge atribuyó el bloqueo a una supuesta unidad indivisible. La skill requerida `git-change-publication` quedó pendiente aunque su núcleo era pequeño.

**Causa demostrada:** el sobre repetía decisiones completas de selección de Project Context y Context Messages junto al contenido ya seleccionado. Además, una guía Bridge podía cargar hasta 120.000 caracteres dentro de esa misma metadata no paginable. Modularizar `SKILL.md` reducía presión procedural, pero no corregía esta capa host.

**Corrección:** el bootstrap compacto conserva contenido seleccionado, owner/provenance/freshness, overflow y obligaciones, pero resume las decisiones repetitivas por conteos y razones. Las guías que superan 6.000 caracteres se separan como una llamada exacta `workflow_guide_load`; la acción sobrevive hasta `lifecycleGate.postContextAction` y debe ejecutarse después de completar las páginas y antes del trabajo dependiente. No se infiere checkpoint ni outcome.

**Regresión / evidencia:** pasan `test-mssr-context-continuation`, `test-mssr-context-messages` y `test-workflow-guide-routing`. En la traza real `mssr-codex-5c735e66-57ce-4dbc-8ba6-98b9a52b6f3a`, la nueva cadena entregó seis unidades requeridas exactamente una vez: página 1 de 31.427/32.000 caracteres, página 2 de 8.108, cero pendientes y cierre `contextChain=complete`. `narrated-media-review` quedó como `deferred-explicit-load` y la segunda llamada recuperó la guía con `media_review_ingest`.

**Seguimiento:** si el contenido seleccionado de proyecto crece más allá de los caps existentes, convertir también esos documentos en unidades con fingerprint/revisión y cursor propio; nunca resolver la presión bajando el clamp, omitiendo obligaciones o enviando contenido por notices.

## 2026-08-22 — El smoke HTTP de `verify:all` compitió con el reemplazo del watchdog

**Estado:** Corregido y cerrado en Bridge 0.6.115.

**Síntoma observable:** doctor, typecheck y build pasaron, pero el primer `smoke:http` agotó 26 s con conexión rechazada. El resto de la suite, incluidas las regresiones aisladas y el routing, pasó; el runtime volvió a `live/ready` con la misma versión.

**Causa:** el runner invocaba el smoke inmediatamente después de reconstruir `dist`, durante una posible sustitución acotada del proceso HTTP por el watchdog. El smoke asumía disponibilidad instantánea y trataba la ventana de transporte como fallo funcional.

**Corrección / regresión:** `scripts/test-bridge-http.ps1` espera `/readyz=ready` hasta 45 s antes de ejecutar aserciones. El smoke focal pasó sobre Bridge 0.6.115, PID 8136, boot `71184ced-6786-4879-a03b-018a10056f1d`, dashboard y catálogo 162; una segunda ejecución completa de `npm run verify:all` terminó con cero gates requeridos fallidos.

**Seguimiento:** mantener la espera en el smoke reutilizable, no insertar sleeps ciegos en `verify:all`, y correlacionar ack/health antes de repetir una operación con posibles efectos.

## 2026-08-22 — Context Messages y notices volvieron a ocupar todo el envelope compacto

**Estado:** Corregido y cerrado en Bridge 0.6.117 / MSSR 0.2.57, con adopción viva y gate integral verificados.

**Síntoma observable:** tras dividir la referencia de fricción, la traza real de cierre seguía fallando con envelope 32.000: la metadata compacta previa a skills medía 58.329 caracteres. Con envelope diagnóstico 120.000, `contextMessages` ocupaba 14.704, `projectContext` 12.887 y los notices automáticos 19–22 KB antes de las unidades procedurales.

**Causa demostrada:** doce changelogs históricos pendientes conservaban `estimatedChars=320` aunque su JSON estructurado medía 808–1.266 caracteres. Además, cada Context Message se convertía en un notice con evidencia/receipts repetidos y el servidor drenaba hasta 100 notices en una sola respuesta sin presupuesto de caracteres.

**Corrección:** MSSR 0.2.56 usa tamaño serializado real como piso presupuestario. La reproducción posterior demostró dos capas adicionales: los defaults independientes de proyecto/mensajes todavía competían con el envelope completo y el cursor ligaba la continuación al presupuesto reducido de la primera página. MSSR 0.2.57 conserva identidad por selección/orden/bytes pero permite presupuesto por página. Bridge deriva los caps compactos de proyecto/mensajes del envelope, resume metadata repetida, separa notices internos del conteo público y drena como máximo cuatro notices bajo un objetivo de 4.000 caracteres, reducido a 1.500 en bootstrap/continuación compactos; overflow o un notice indivisible permanece en cola con `remainingPending` para inspección explícita.

**Regresión / evidencia:** MSSR prueba cambio de presupuesto 18.000 → 10.000 sobre una misma cadena, entrega exacta, tamper y stale bytes. Bridge prueba envelope, continuación adaptable, un Context Message subestimado, estimaciones medidas del provider, lote automático acotado, notice indivisible retenido, Project Health y REVIEW automático de Architecture Impact. `npm run verify:all` pasa con `failedRequired=0`. Tras restart ack `70b3ca79-c6f2-45c2-a18c-7a622b4b1a3c`, runtime 0.6.117 quedó en PID `37868`, boot `bbf6cf53-1166-4f7a-89b2-d3f8507728fe`, dashboard HTTP 200. La traza original completó a 32.000 en cuatro páginas 31.180 / 28.149 / 31.716 / 14.943, sin blockers y con `contextChain=complete`; seis notices mayores quedaron pendientes para inspección explícita en vez de invadir el contexto.


## 2026-09-16 — Observabilidad síncrona bloqueaba el event loop HTTP/MCP y provocaba readiness restarts

**Estado:** Corregido y cerrado en Bridge 0.6.124; runtime live adoptado y smoke post-restart verificado.

**Capa / owner:** persistencia host de métricas/MSSR (`src/metrics.ts`, `src/mssr-observatory.ts`, `src/observability-persistence*.ts`) y mantenimiento WAL. MSSR sigue siendo owner semántico del routing; este incidente pertenece al runtime Bridge.

**Síntoma observable:** llamadas de routing válidas podían tardar decenas de segundos y coincidir con `/readyz` perdido, 502 y `auto-restart-http-readiness-threshold` mientras el túnel seguía sano. En una muestra real `skill_bootstrap` tardó ~28,7 s y `observability.route` consumió ~19,3 s; dentro de esa persistencia, un `INSERT` SQLite síncrono tomó ~18,2 s y el append JSONL ~1,1 s. El proceso estaba vivo pero el mismo event loop que debía responder health/readiness estaba bloqueado por su propia observabilidad.

**Causa demostrada:** los receipts MSSR y tool metrics persistían JSONL/SQLite de forma síncrona en el request path mediante APIs sync, compartiendo el event loop de MCP/HTTP. El WAL/checkpoint y lecturas agregadas pesadas podían sumar contención adicional. Varios fixtures además asumían persistencia inmediata y algunos dejaban watchers/workers vivos durante cleanup de sandboxes Windows, produciendo ruido secundario (`EPERM` o procesos post-PASS).

**Corrección:** la durabilidad MSSR/métricas usa un single-writer Worker compartido con cola acotada; el request sólo encola trabajo durable. Un overlay RAM bounded conserva read-your-writes para `trace`, `recent`, routing profiles/coverage y proyecciones activas hasta el ACK de persistencia, con dedupe por event id y semántica estable de orden/chain. Los writers deshabilitan `wal_autocheckpoint`; el checkpoint `PASSIVE` corre fuera del request path tras un quiet-period debounce real. La cobertura/routing pesada usa agregaciones SQL bounded en lugar de materializar todo `tool_calls`. Fixtures que poseen observatory/metrics/skill discovery cierran recursos explícitamente antes de borrar sandboxes.

**Regresión / evidencia:** `npm run test:regressions` completo terminó exit 0 en ~160,5 s. `test-observability-http-liveness` persistió 64/64 writes mientras tomó 115 muestras de `/readyz`, con p95 6,45 ms y máximo 97,15 ms, sin cambio del runtime boot del fixture. `test-metrics-wal-maintenance` terminó `busy=0`, 57/57 frames checkpointed. `scripts/test-bridge-http.ps1`, `npm run check` y `npm run build` pasaron. Restart HTTP-only ack `2c2f029b-fa4b-4938-b032-7a5e6b62010c` adoptó 0.6.124 en PID 18368 / boot `f37449a7-4ad8-4b8c-bd09-290e34bf3fe0`; el Secure MCP tunnel permaneció live/ready. Un evento MSSR registrado post-restart fue visible inmediatamente mediante `recent`, confirmando read-your-writes live.

**Invariante:** observabilidad no puede definir la salud del transporte que observa. Durabilidad lenta debe atrasar telemetría, no bloquear `/readyz`. Latencia/readiness/transporte son Bridge-native Notice; no se atribuyen a MSSR ni se convierten en `MssrNotice` sólo porque el routing estaba activo. Antes de cambiar routing, separar caller ingress/egress, Bridge dispatch, discovery, deterministic routing/context, persistencia/WAL y downstream execution.

**Seguimiento:** continuar con Project/Trace Lease y first-output/TTFB sólo como optimizaciones de fast path controlado. Medir caller↔Bridge round-trip cuando el cliente lo permita; `bridgeMeta.latency.dispatchMs` no incluye ingress/egress externo. Mantener retention/rotation de stores y logs como trabajo separado de esta corrección de liveness.


## 2026-09-16 — Multi-chat `Connection failed`: pooled HTTP resets + false watchdog recovery

**Estado:** Corregido en source para Bridge 0.6.126; verificación funcional completa y estrés live pasaron. Adopción/publicación final se registra en el release 0.6.126.

**Capa / owner:** transporte HTTP/MCP Bridge ↔ `tunnel-client`, política de readiness del watchdog y hot paths filesystem/context de Bridge. MSSR conserva ownership semántico del routing; este incidente es host/runtime.

**Síntoma observable:** mientras un chat seguía usando Bridge, otros chats podían recibir `Connection failed` o 502 al inicializar una sesión. El runtime no siempre había caído: en una reproducción mantuvo exactamente el mismo PID/boot mientras el túnel incrementó `initialize 502` y el `POST /mcp` local sin status en la misma unidad.

**Evidencia mínima:** con logging debug del túnel (sin raw HTTP) se capturó `wsarecv: An existing connection was forcibly closed by the remote host` al reenviar `initialize` a `127.0.0.1:3001/mcp`. Los contadores acumulados de `tunnel_service_status=502` coincidieron exactamente con los POST locales sin status. El Bridge live anunciaba `Keep-Alive: timeout=5`. En una segunda clase de incidentes el watchdog escribió `auto-restart-http-readiness-threshold` aunque el proceso Node seguía vivo; la instrumentación observó stalls del event loop de varios segundos, con un máximo cercano a 16,7 s durante el diagnóstico.

**Causa demostrada:** había dos mecanismos independientes. (1) Node cerraba conexiones keep-alive a los 5 s mientras el cliente Go del túnel reutilizaba conexiones HTTP/1.1 pooled; una carrera al reutilizar un socket recién cerrado podía resetear un POST `initialize`. (2) el watchdog convertía tres probes de readiness fallidos en un kill aunque el proceso siguiera vivo, por lo que presión temporal del event loop podía transformarse en una caída real. Además, hot paths de filesystem/skill discovery repetían resolución canónica síncrona y `project_context_load(includeGuides=false)` seguía ejecutando recomendación de guides, amplificando presión evitable.

**Corrección:** HTTP usa keep-alive 120 s, buffer 5 s y headers timeout 130 s. `bridge_health`/`tunnel_health` correlacionan 502 con POST locales sin status y mantienen baseline por proceso del túnel. `/status` expone lag/stalls/client errors y lifecycle bounded. Navegación/escritura/discovery migraron los hot paths a path-policy async preparada sin relajar controles de symlink/denied roots. `includeGuides=false` omite recomendación de guides. El watchdog reinicia inmediatamente sólo si el child murió; para proceso vivo exige threshold de fallos **y** 90 s de unreadiness sostenida, capturando `/status` bounded antes de cualquier kill.

**Regresión / evidencia:** typecheck/build y regresores focales pasaron. Estrés live válido con 16 requests MCP concurrentes (8 context loads sin guides + 8 búsquedas) terminó 16/16 HTTP 200, cero tool errors, ~333 ms. El fast path live de `project_context_load(includeGuides=false)` quedó en ~11 ms y sin fase `workflow.guide.recommend`. `bridge_verify_all` job `bridge_verify_1789589039468_2` terminó `ok=true`, `failedRequired=0`; durante la suite el mismo runtime boot sobrevivió stalls transitorios sin auto-restart. Desde la baseline posterior al restart controlado hasta terminar estrés y gate integral: delta de tunnel 502 = 0 y delta de POST local sin status = 0.

**Invariante:** `502`, `ECONNRESET`, `session_not_found` y proceso muerto son señales distintas. Nunca inferir “Bridge cayó” desde una sola. Correlacionar túnel, status local, PID/boot, restart ack y lifecycle de sesión. Readiness temporal de un proceso vivo es evidencia de degradación, no autorización inmediata para matarlo.


## 2026-09-16 — MSSR success outcome blocked by stale Bridge RAM after durable close maintenance

**Estado:** Corregido, verificado y adoptado live en Bridge 0.6.127 mediante restart HTTP-only ack `eb8e6b4e-1546-4ff8-babd-20b0a67b678c`; el túnel permaneció `live/ready`.

**Capa / owner:** coordinador host `src/mssr-trace-context.ts` y su reconciliación con el observatorio durable de Bridge. La semántica portátil MSSR no cambió.

**Síntoma observable:** la evidencia durable de una traza reconstruía `canCloseSuccess=true` y `nextRequiredAction=record-outcome`, pero el host Bridge rechazaba el mismo success outcome con `mssr-success-outcome-blocked-stale-close`.

**Reproducción / evidencia:** se mantuvo una traza incompleta en `sharedTraces`, se completó su `close+maintenance` únicamente mediante eventos persistidos y se reintentó el outcome sin limpiar la memoria compartida. Antes del fix el gate siguió leyendo `maintenanceRevision=0` desde RAM y rechazó el cierre aunque SQLite ya tenía `lifecycleRevision == closeRevision == maintenanceRevision`.

**Causa:** para un `traceId` explícito, `prepare()` elegía `sharedTraces.get(explicitTrace) ?? restore(explicitTrace)`. Si había estado RAM, nunca consultaba el lifecycle persistido más nuevo; el host terminaba con dos vistas válidas pero desincronizadas de la misma traza.

**Corrección:** las operaciones explícitas sensibles al lifecycle (route/bootstrap, `skill_load`, `mssr_trace_record`) reconcilian primero una generación persistida estrictamente más fresca. La comparación usa lifecycle revision, route count, close revision, maintenance revision y estado terminal. Una persistencia vieja nunca rebobina RAM más nueva; skills cargadas y fases completadas se conservan de forma monotónica. Herramientas ordinarias no pagan este read durable en cada llamada.

**Regresión / evidencia:** el nuevo fixture protege ambos sentidos: persisted-newer-than-RAM debe adoptarse y permitir el outcome; RAM-newer-than-persisted debe conservarse y seguir bloqueando un cierre stale. `npm run check`, `npm run build`, gates focales de trace/delegated-routing/compliance/telemetry y el `npm run test:regressions` completo terminaron PASS / exit 0.

**Invariante:** RAM compartida y lifecycle durable son dos proyecciones host de una misma traza. Antes de decidir un gate de lifecycle explícito se usa la generación monotónicamente más nueva, sin migrar owner de `project`/`workflowKey` y sin convertir la reconciliación en un read SQLite para toda tool trace-aware.


## 2026-09-17 — Compact skill bootstrap failed when optional timing diagnostics exceeded the envelope

**Estado:** Corregido, cubierto por regresión y adoptado live en Bridge 0.6.127 mediante restart HTTP-only ack `c892b3bb-bbfb-49e7-a7fc-a10eb15f7656`; PID `16472`, boot `c9e8087a-4d87-47c9-a444-990ac71049ce`. El túnel permaneció `live/ready`.

**Síntoma observable:** un `skill_bootstrap` compacto podía fallar aunque su respuesta funcional ya cupiera dentro de `maxEnvelopeChars`. El caso real reproducido necesitó 32.759 caracteres frente a un límite de 32.000 únicamente después de adjuntar `bridgeTiming`.

**Causa:** `bridgeTiming` era metadata diagnóstica opcional, pero el builder la trataba como obligatoria al final del envelope. Primero intentaba timing completo y luego compacto; si ambos excedían el límite, lanzaba error en lugar de preservar la respuesta base ya válida.

**Corrección:** `withBestEffortOptionalResponseField` selecciona la representación diagnóstica más rica que entre en el envelope; si ninguna entra, omite el campo opcional y conserva exactamente la respuesta base bounded. `skill_bootstrap` usa ahora la secuencia timing completo -> timing compacto -> timing omitido.

**Regresión / evidencia:** el fixture durable cubre los tres estados y verifica el tamaño exacto de la respuesta base. El reproducer worst-case pasó a devolver una respuesta parcial válida de 31.728 caracteres. `npm run check`, `npm run build`, context-continuation, routing-latency, WAL-maintenance, HTTP smoke y `npm run test:regressions` completo terminaron PASS / exit 0; la suite integral duró ~113 s ejecutada como job inspeccionable.

**Invariante:** diagnósticos host-only nunca deben convertir una respuesta funcional bounded en un fallo de transporte. El core contractual conserva prioridad; metadata opcional degrada representación o se omite antes de exceder el envelope.


---

## 2026-09-18 — Una traza MSSR explícita aceptó otro proyecto/workflow y contaminó su owner

**Estado:** Corregido, cubierto por regresión y adoptado live en Bridge `0.6.136` consumiendo MSSR `0.2.69`. La reparación se verificó tanto antes como después de restart y en el gate strict recuperado `bridge_verify_1789791620109_1`.

**Capa/owner:** `bridge-mcp` posee atribución/recovery de trazas entre sesiones, project roots, workflows y wrappers. MSSR portable define la compatibilidad de owner; Bridge debe evaluarla antes de adoptar una traza explícita.

**Síntoma observable:** la traza `mssr-20260918231901-d7e71867-09d` nació para `project=mssr`, `workflowKey=mssr-integration-gap-audit`. Después de cargar `D:\Dev\bridge-mcp` en la misma sesión y reutilizar ese `traceId`, llamadas wrapper quedaron atribuidas a `project=bridge-mcp`, `related_project=mssr`, y un `skill_bootstrap` posterior sobre la misma traza devolvió `projectRoot=D:\Dev\bridge-mcp` sin rechazar el mismatch.

**Evidencia exacta:** `mssr_trace_evidence` para la misma traza reportó `projects=[bridge-mcp,mssr]`, `workflowKeys=[mssr-integration-gap-audit,bridge-mssr-integration-gap-audit]` e `identity.project=bridge-mcp`. Los primeros eventos/herramientas de la traza estaban atribuidos a `project=mssr`; eventos posteriores pasaban a `project=bridge-mcp`. El evento `project_context_selection` de `stage=implement` llegó a seleccionar módulos de Bridge dentro de esa misma identidad lógica.

**Contrato contradicho:** `.mssr/knowledge/observability/trace-integrity-and-lifecycle.md` establece que project/workflow conocidos forman el owner compatible; un `traceId` explícito selecciona una traza concreta pero no autoriza migrar su owner, y `identity.projects`/`workflowKeys` no deben acumular trabajo independiente por continuidad de sesión.

**Causa demostrada:** en el camino de `traceId` explícito, Bridge recuperaba estado compartido/persistido y podía ejecutar `adopt(state)` antes de validar la compatibilidad del owner solicitado. Esa secuencia permitía que continuidad explícita se interpretara como autorización para cambiar project/workflow conocido.

**Corrección aplicada:** Bridge evalúa ahora `evaluateMssrTraceOwnerCompatibility(state)` antes de cualquier `adopt(...)`. Un mismatch conocido de project/workflow falla cerrado con `mssr-trace-owner-mismatch` y no muta el owner; sólo dimensiones previamente desconocidas pueden enlazarse progresivamente. El mismo owner sí puede recuperarse después de restart. Trabajo legítimamente cross-project requiere otra traza/delegación o evidencia acotada de relación, nunca migración silenciosa.

**Regresión / evidencia:** `scripts/test-mssr-trace-owner-isolation.mjs` cubre continuación A→A, bloqueo A→B por proyecto, bloqueo por workflow, recuperación same-owner después de limpiar RAM/restart y rechazo del root incorrecto tras restauración persistida. `test-mssr-trace-contract.mjs`, la suite completa de regresiones y los gates strict live de `0.6.136` pasaron. La propia traza de release `mssr-20260919031347-d84d295e-7de` se restauró después de restart bajo el mismo `D:\Dev\bridge-mcp`/workflow sin migrar ownership.

**Seguimiento:** mantener owner compatibility como precondición transversal de cualquier nueva ruta explícita/reconciliación. La cobertura automática R2 actúa después de esta identidad compatible; no debe convertirse en mecanismo para adoptar una traza de otro owner.


## 2026-09-19 — Strict verification exposed a recurrent HTTP smoke/readiness stall

**Estado:** Observado y recuperado; no root-caused ni corregido en `0.6.136`. Se mantiene como seguimiento separado de performance/readiness del host y no reabre R1/R2.

**Capa / owner:** transporte HTTP/MCP, watchdog y harness `test-bridge-http.ps1` de Bridge. MSSR semantic routing/trace ownership no es el owner de este síntoma.

**Síntoma observable:** el job documentación-only `bridge_verify_1789791224524_3` quedó detenido en `smoke:http`; durante ese intervalo el conector devolvió 502 y el watchdog observó 8 fallos de readiness durante 91 s mientras el child Node PID `11228` seguía vivo, poseía el listener de 3001 y `/status` agotaba timeout.

**Recuperación / evidencia:** watchdog PID `9788` emitió ack `b599179a-3f9a-4ae7-8385-a264ad9f84af` con `action=auto-restart-http-readiness-sustained`. El nuevo runtime quedó en Bridge `0.6.136`, PID `2232`, boot `306ee4ee-b313-4e98-9303-cdb2a80c7a46`, tunnel `live/ready`, 164 tools; `bridge_self_check` dio typecheck/build PASS y Git limpio. El job interrumpido expiró y no se contó como verificación.

**Reproducción acotada posterior:** `bridge_verify_1789791620109_1` completó todo el strict gate con `ok=true`, `code=0`, `failedRequired=0`, `strictGit=true`; `smoke:http` volvió a ser anormalmente lento (`59569 ms`) pero terminó PASS y una consulta externa `bridge_health` durante la demora siguió respondiendo `live/ready`. No se reprodujo otro autorestart en esa corrida.

**Conclusión actual:** existe evidencia de latencia/readiness anómala asociada al smoke, pero todavía no una causa raíz única. No se atribuye el problema a R1/R2 porque owner isolation, automatic lifecycle, dual-era, full regressions y liveness pasaron después de la recuperación.

**Seguimiento:** instrumentar timing por subpaso de `test-bridge-http.ps1` y correlacionarlo con dashboard/telemetry/session lifecycle, event-loop lag y métricas del tunnel antes de cambiar thresholds del watchdog. Distinguir siempre un smoke lento de un runtime realmente no-responsive; no ocultar el síntoma aumentando timeouts sin evidencia.


## 2026-09-23 — Generated-image persistence kept falling back to agent-side Base64

**Estado:** Corregido y adoptado en el runtime live. Restart HTTP `93e3246b-ccfa-4398-8563-4d89c3e7bef8` quedó acknowledged el `2026-09-23T14:14:10.3297442Z`; health/tunnel están `live/ready` y el catálogo runtime es de 163 tools. La conversación Web actual conserva un catálogo host cacheado anterior: todavía muestra la tool eliminada y no expone `image_asset_import_files` directamente, por lo que requiere refrescar/reabrir el conector o iniciar un chat nuevo para recibir el catálogo actualizado.

**Capa / owner:** `src/tools/image-tools.ts`, `src/tools/blender-tools.ts`, `src/tool-registry.ts`, instrucciones del Bridge y workflow guides de assets visuales.

**Síntoma observable:** aunque `image_asset_import_files` ya aceptaba `openai/fileParams` y preservaba bytes originales, las instrucciones y workflows seguían recomendando `image_asset_save`, y Blender exponía además `blender_store_reference_image`, otro guardador Base64. En ChatGPT Web esto hacía reaparecer conversiones/decodificaciones lentas aun existiendo el transporte correcto por archivo autorizado.

**Causa demostrada:** coexistían tres señales contradictorias: el camino directo por file parameter, una tool Base64 descrita como camino normal para imágenes generadas y una segunda tool Base64 específica de Blender. El catálogo de una conversación también puede quedar stale después de un restart, por lo que wrapper reachability no sustituye la exposición directa de `_meta["openai/fileParams"]`.

**Corrección:** `image_asset_import_files` queda declarado como camino primario ChatGPT Web → PC y se coloca antes del fallback en el módulo de imágenes; `image_asset_save` conserva compatibilidad pero queda marcado con `role=fallback` y prohíbe convertir una referencia/imagen a Base64 sólo para invocarlo; `blender_store_reference_image` se eliminó completamente. Las instrucciones del servidor, Blender y los workflow guides ahora usan file parameters por defecto.

**Regresión / evidencia:** `test-image-file-import.mjs` verifica bytes originales preservados; `test-image-persistence.mjs` conserva el fallback Base64 y rollback atómico; `test-v060-tools.mjs` exige 163 tools, `image_asset_import_files` como ruta primaria, `image_asset_save` con rol fallback y ausencia de `blender_store_reference_image`. Build y tests focales pasan.

**Invariante:** una imagen generada/editada por ChatGPT que pueda viajar como archivo autorizado no debe convertirse, serializarse ni reconstruirse en Base64 por el agente. Base64 es únicamente un fallback de compatibilidad cuando el transporte directo por file parameter está realmente indisponible y los bytes ya existen en ese formato.


## 2026-09-23 — Tool audit exposed contract, taxonomy, synchronous-work and routing friction

**Estado:** Corregido, verificado y adoptado en el runtime live. El restart final HTTP `0134a14e-ab45-46a8-9e1e-1694a48a19a5` quedó acknowledged el `2026-09-23T17:54:30.4776293Z`; health/tunnel están `live/ready`, el catálogo runtime sigue en 163 tools y los smokes live confirman Blender fail-closed, shell observable, routing específico y árbol de procesos sin descendientes fantasma. Los restarts `aa5a0078-db51-4d60-93b9-049896ef80f2` y `60e44beb-414f-44df-8527-23d69c7b3712` fueron adopciones intermedias de esta misma auditoría.

**Evidencia observable:** la auditoría de 30 días separó fallos reales de guards saludables. `work_once`/`run_command` concentraban timeouts y procesos fallidos por trabajo síncrono largo o incierto; `work_feed` recibía IDs de sesiones ya terminadas; errores Base64/hex genéricos podían clasificarse como `invalid-image-payload`; `blender_scene_info` acumulaba fallos de schema sobre `expectedBlendFile`; y la cobertura auxiliar de workflows podía elevar `roblox-save-backup-recovery` sólo por el término genérico `recovery`, aun sin intención Roblox.

**Corrección:** se añadió la categoría estable `invalid-encoded-payload` y su firma de fricción; `binary_file_write` marca errores de encoding y desalienta conversiones artificiales de imágenes; `run_command`/`work_once` declaran explícitamente el límite de trabajo síncrono y un timeout real devuelve recovery hacia `work_begin`/`terminal_start`; sesiones terminadas pasan a `target-not-found` y `terminal_write`/`work_feed` exigen liveness; `blender_scene_info` exige `expectedBlendFile` no vacío y orienta a `blender_status`; el generador de `TOOLS.md` prioriza `image_asset_import_files` y ya no contiene la tool Blender retirada; y las skills narrow quedan por debajo del umbral de cobertura si falta su intención núcleo, incluyendo contexto Roblox/`.rbxl[x]` para `roblox-save-backup-recovery`.

**Segunda pasada sobre fricción histórica:** los chats previos apuntaban además a cuatro clases de error que la métrica agregada no distinguía. El transporte `bridge_tool_query` y el orden `--python ... -- args` de Blender ya estaban sanos y no se tocaron. Sí se reprodujeron y corrigieron: (1) Blender puede finalizar con exit code `0` aunque Python emita traceback, por lo que `blender_batch_script` ahora falla con `script-runtime-error`; (2) `run_command`/`work_once` exponen el shell real y documentan que Windows usa normalmente `ComSpec/cmd.exe`, evitando asumir sintaxis PowerShell; (3) un uso inválido de `edit_lines` se clasifica como `schema-validation` en vez de simular staleness; (4) auditorías de routing que citan una guía/skill como falso positivo no convierten esa cita en intención de ownership. El wrapper tampoco recomienda leer schema ante un `script-runtime-error` o `timeout` sustantivo.

**Observabilidad de procesos:** durante la auditoría, un árbol Windows llegó a atribuir un Godot antiguo con CPU acumulada a una ejecución nueva. La causa era seguir `ParentProcessId` sin identidad temporal, lo que permite unir procesos no relacionados tras reutilización de PID. El traversal ahora valida también `CreationDate` de padre e hijo. Un smoke live posterior mostró sólo el `cmd -> node -> node` esperado, sin procesos fantasma.

**Rendimiento revisado:** un `skill_route_plan` post-restart registró ~3,35 s, con ~2,85 s en discovery; la repetición en caliente bajó a ~0,54 s total y ~3,6 ms de discovery. Se clasificó como cold-cache/transitorio y no se modificó el router por una muestra aislada. Sigue existiendo ruido no vinculante de guides con score bajo en algunas tareas, pero no cambia ownership ni la recomendación efectiva.

**No-cambios deliberados:** no se relajó `apply_patch`: sus conflictos exactos son fail-safe y su tasa histórica de éxito sigue siendo alta. Tampoco se eliminaron tools sólo por no tener evidencia de uso, ni se alteraron contratos protegidos como `project_context_load`/`skill_bootstrap` sin causa reproducible. Los wrappers de fallback permanecen porque la falta o staleness de schemas directos del host no equivale a una falla del runtime Bridge.

**Regresión / evidencia:** `npm run check`, `npm run build`, `test-workflow-guide-routing.mjs`, `test-system-hardening.mjs`, `docs:tools:check`, la suite aislada completa `npm run test:regressions` y `git diff --check` pasan sobre el source final. La suite mantiene 163 tools y verifica además el import directo de imágenes, lifecycle MSSR, Blender, Godot, Whiteboard, observabilidad/liveness y remote-node.

**Invariante:** optimizar según evidencia causal, no según el contador bruto de errores. Un fallo de contrato/caller debe clasificarse como tal; trabajo largo o de duración incierta debe ser persistente e inspeccionable; y una capability especializada no puede ganar ownership por vocabulario genérico cuando falta su señal de dominio núcleo.

## 2026-09-30 — Cross-project MSSR trace owner passed to the wrong repository

**Estado:** Causa reproducida y recuperada; no queda defecto de código demostrado.

**Capa / owner:** Correlación de trazas entre el proyecto Bridge (`D:\Dev\bridge-mcp`) y el proyecto MSSR (`D:\Dev\mssr`).

**Síntoma observable:** `mssr_librarian_jev_select` rechazó una traza Bridge al operar sobre el root de MSSR. Una consulta posterior a `project_change_consistency` también rechazó la traza MSSR al operar sobre Bridge. Ambos errores fueron `mssr-trace-owner-mismatch` y ocurrieron antes de ejecutar el target; el intento rechazado no llamó Jev. Después se usaron trazas separadas por owner: selección Jev más exact-fetch pasó para documentos MSSR y `project_change_consistency(mode=persist)` pasó para Bridge.

**Causa demostrada:** el caller pasó explícitamente un `traceId` cuyo owner de proyecto no coincidía con el `projectRoot` del tool. El rechazo protege el aislamiento de trazas y es el comportamiento correcto.

**Corrección:** conservar una traza por proyecto y replanificar en el owner correcto cuando una tarea cruza repositorios. No compartir un `traceId` entre MSSR y Bridge ni omitir el mismatch con reintentos adivinados. No se modificó el router ni las reglas de ownership.

**Regresión / evidencia:** Bridge `0.6.143` / MSSR `0.2.95`, boot `fef12ad4-e879-4c78-bfb2-54b3d4cdfcba`; runtime selector y exact-fetch pasaron; la puerta Bridge quedó `ok=true`, `publishReady=true`. El smoke Jev exitoso tuvo una sola llamada provider adicional; los intentos rechazados no se contaron como llamadas Jev.

**Invariante:** el owner del proyecto, el `projectRoot` y la traza explícita deben coincidir. Un flujo multi-repositorio usa trazas separadas y evidencia enlazada, no una traza transferida entre owners.

## 2026-09-30 — Outcome remained blocked until maintenance completed after the final close replan

**Estado:** Recuperado; el guard lifecycle se comportó correctamente.

**Capa / owner:** Secuencia de checkpoints MCP MSSR del caller, con persistencia en el ledger de Bridge.

**Síntoma observable:** `mssr_trace_record(eventType=outcome)` devolvió `mssr-success-outcome-blocked-stale-close` después de una persistencia posterior a la replanificación de cierre. Una primera recuperación todavía carecía de un checkpoint `phase_completed` de maintenance posterior a la replanificación más reciente.

**Causa demostrada:** la revisión de cierre queda obsoleta cuando llega trabajo o persistencia posterior. Para cerrar con éxito, el owner exige route/bootstrap en `stage=close`, checkpoint `phase_completed` de maintenance con la revisión vigente y luego un único outcome sin trabajo intermedio.

**Corrección:** se replanificó tras la última escritura de `.mssr/PROJECT_STATE.md`, se cargó la fase, se registró maintenance y el outcome MSSR se aceptó (`muoxm739-fd51626d-5f2`, `muoxm73k-4a42261f-94d`). No se cambió el código del guard.

**Regresión / evidencia:** el resultado aceptado cerró la traza de verificación real de documentos; la puerta Bridge `project_change_consistency` seguía en `ok=true`, `publishReady=true`. El error fue de orden del caller, no un fallo de runtime.

**Invariante:** después de la última escritura, replanificar cierre; registrar maintenance tras esa replanificación y antes del outcome; no continuar trabajando entre ambos checkpoints.

## 2026-10-02 — Streamable HTTP initialize framing fails in isolated Bridge candidates; Jev requires Windows system trust

**Estado:** El framing HTTP/1.1 inválido está reproducido en Bridge 0.6.147, en el clean base 0.6.146 y en un servidor MCP mínimo. El problema quedó acotado a la interacción del SDK MCP con el adaptador Node/Hono; el owner exacto y una corrección verificada siguen pendientes. No se atribuye al sidecar Librarian ni a Jev.

**Capa / owner:** MCP Streamable HTTP con sesión, `POST /mcp`, protocolo `2025-06-18`: `@modelcontextprotocol/sdk` 1.30.0 → `@hono/node-server` 2.0.11 → `node:http` en Node 24.19.0. No es el transporte HTTP+SSE antiguo (`GET /sse` y `POST /messages`) ni el protocolo 2026 anunciado por el otro camino del test.

**Síntomas y evidencia:** `npm run test:mcp-dual-era` completa readiness, descubre el catálogo moderno y valida los recursos/binarios antes de fallar al consumir la respuesta del primer initialize con sesión. La sonda TCP envía `POST /mcp`, `Content-Type: application/json`, `Accept: application/json, text/event-stream`, `Content-Length` y ningún `Connection` explícito (persistente por defecto en HTTP/1.1). La respuesta anuncia `Transfer-Encoding: chunked` pero el body empieza por `event: message`, sin tamaño hexadecimal ni CRLF de chunk; Undici lo rechaza como `Invalid character in chunk size`. Agregar `Connection: close` al request no cambia los bytes de respuesta. El mismo resultado se reprodujo en el commit base 0.6.146 bajo Node 24.19.0. Luna reprodujo el framing inválido con `McpServer` + `StreamableHTTPServerTransport` mínimos y las mismas versiones de SDK/Hono; un `Response` SSE normal por Hono solo sí se enmarca bien. El harness PowerShell enviaba por error `2024-11-05` a `/mcp`; ahora negocia `2025-06-18` y agrega `Mcp-Protocol-Version` al DELETE. La suite llega al initialize válido y falla por cierre de conexión. La corrección del harness separa ese error de configuración del defecto de transporte.

**Causa:** Está demostrado que una respuesta del path MCP mínimo, además de Bridge, sale con framing HTTP/1.1 inválido; todavía no se aisló el punto de escritura dentro de SDK/adaptador. El issue oficial cerrado [#1619](https://github.com/modelcontextprotocol/typescript-sdk/issues/1619) describe buffering SSE/`Content-Length` y un error HTTP/2, no reproduce estos bytes HTTP/1.1 ni muestra un PR/arreglo enlazado. El issue oficial abierto [#2730](https://github.com/modelcontextprotocol/typescript-sdk/issues/2730) trata un `400` al procesar notificaciones con `Connection: close`, no el initialize. Son incidencias cercanas del transporte, no una causa o fix confirmado para este caso. Pruebas temporales de retirar headers, forzar cierre de respuesta o usar JSON response mode conservaron el fallo y fueron retiradas; no se dejó un shim sin verificar.

**Corrección / workaround comprobado:** Ninguno para HTTP. Para Jev, Windows Credential Manager contenía la credencial; PowerShell completó TLS hasta `api.typesafe.ai` (HEAD respondió HTTP 404). Node predeterminado reportó `UNABLE_TO_VERIFY_LEAF_SIGNATURE`; Node con `--use-system-ca` alcanzó el endpoint y la llamada real Jev + exact-fetch funcionó. La validación TLS siguió activa y el entorno del servicio no se modificó.

**Regresión / verificación:** Pasan `npm run check`, `npm run test:mssr-semantic-evidence`, `npm run test:skill-routing` y `npm run docs:tools:check`. `npm run test:mcp-dual-era` y `npm run test:regressions` fallan en el initialize Streamable HTTP descrito arriba. El worktree base con readiness extendida confirma que el fallo precede a 0.6.147. `npm run verify:all` no se ejecutó porque incluye checks contra el endpoint activo en 127.0.0.1:3001, no disponible desde este contexto.

**Seguimiento:** Obtener un repro mínimo ejecutable y bisectar el writer/adaptador sin cambiar el framing del protocolo; conservar byte capture de request/response y probar cualquier ajuste primero contra el servidor mínimo y ambos commits. Mantener 0.6.147 como candidata sin adoptar hasta que dual-era y regresiones HTTP pasen. Revisar el lanzador real antes de configurar `--use-system-ca` para el servicio; nunca desactivar TLS ni cambiar el almacén del sistema.

## 2026-10-03 — Dual-era HTTP framing recovered; watchdog dry-run wrote a false acknowledgement

**Estado:** Handshake recuperado en el Bridge principal 0.6.144; watchdog dry-run corregido y probado en el candidato 0.6.149. La causa de la salida del proceso Bridge original sigue sin resolver; el candidato no está desplegado como servidor.

**Capa / owner:** Transporte HTTP Streamable MCP y script `start-bridge-http-watchdog.ps1`.

**Síntoma observable:** El initialize MCP legacy falló durante la recuperación y el cliente túnel repitió intentos. La última ejecución `-DryRun -Once` registró el ack `auto-restart-http-process-exited` aunque el Bridge todavía no estaba disponible. En ese momento los puertos 3001/8081 estaban libres, por lo que el dry-run no inició ni detuvo procesos productivos. El ack falso quedó identificado como `dry-run-no-op`; su JSON original y SHA-256 están preservados bajo `D:\Dev\bridge-mcp\.bridge\recovery\2026-10-03-dry-run-false-restart-ack.json` y se enlazan desde el ledger principal.

**Causa y límites:** La prueba de framing reprodujo que el adapter HTTP anterior no entregaba el body SSE/chunk esperado en el initialize legacy. En el checkout principal, cambiar a `WebStandardStreamableHTTPServerTransport` a través de `toNodeHandler` hace pasar la regresión raw y los flujos moderno `2026-07-28` y legacy `2025-06-18`. Por separado, el watchdog ejecutaba la rama normal de recuperación incluso en `-DryRun`; también podía consumir un pedido pendiente y evaluar el reemplazo de un listener no-ready antes del retorno dry-run. Esto explica el acuse falso; no demuestra por qué terminó el proceso original.

**Corrección:** En el candidato 0.6.149, el dry-run ya no reemplaza listeners, consume pedidos, inicia una recuperación ni escribe ack. La prueba `test:http-watchdog-dry-run` usa un root y puerto temporales; confirma que un listener externo y el archivo de pedido sobreviven y que no aparece un ack. La corrección de framing ya estaba versionada en el candidato 0.6.147, commit `7b6fcd3`, y se hereda en esta rama. El checkout principal contiene una copia local del mismo cambio; el proceso activo sigue reportando 0.6.144, y estas pruebas no determinan qué build exacto cargó el PID 79292.

**Verificación del sistema:** Bridge principal en `D:\Dev\bridge-mcp`, versión 0.6.144, PID 79292, boot `78f66316-43eb-45a9-a3f0-3c4af7356c66`, 185 tools; HTTP 3001 y túnel 8081 responden ready. `npm run check`, build, framing raw y test dual-era pasaron en el árbol principal; las pruebas de telemetría usaron temporales.

**Correlación posterior del proceso actual:** Lectura de solo lectura de WMI confirmó que PID 79292 ejecuta `D:\Dev\bridge-mcp\dist\http.js` y comenzó a las 16:42:15Z. El entrypoint de disco tuvo su última escritura a las 16:37:34Z, incluye `WebStandardStreamableHTTPServerTransport` y el flush SSE, y su SHA-256 coincide con el `dist/http.js` construido y probado en el candidato 0.6.150 (`0DD7A9055BCF017ACBB81C558892A142FC7A41215CE3555ADA399396506995E5`). Esto apoya fuertemente que el PID actual cargó la corrección de framing aunque reporte metadata de paquete 0.6.144. La comparación de archivo y hora de inicio no lee la memoria del proceso ni explica la salida del proceso anterior.

**Seguimiento:** El acceso de inicio usa el helper de este worktree, pero siempre pasa `ProjectRoot=D:\Dev\bridge-mcp`; el proceso, CWD y datos continúan siendo del Bridge principal. El watchdog que ya estaba ejecutándose se lanzó antes del cambio y cargó el script viejo; la corrección aplica al próximo lanzamiento del helper. Migrar el helper a una ruta versionada del checkout principal y verificar un próximo inicio controlado sin confundirlo con un segundo Bridge.

## 2026-10-03 — Startup visible confundido con una segunda sesión Bridge después del reinicio

**Estado:** El reinicio posterior fue limpio y el runtime HTTP/túnel está listo. El fallo histórico anterior continúa sin una causa demostrada. La instrumentación 0.6.151 está publicada y activa en el watchdog; el servidor HTTP productivo continúa en 0.6.144.

**Síntoma observable:** Después del reinicio del PC apareció una consola que parecía otra sesión Bridge. El Startup activo es `BridgeMCP-Watchdog.cmd`; su `start "BridgeMCP Watchdog (Http)" powershell.exe ...` abre una consola visible. Esa consola ejecuta el supervisor, no es por sí misma un segundo servidor HTTP.

**Evidencia:** Windows registró un reinicio solicitado por el usuario y una secuencia ordenada EventLog stop/start. El comando activo inició el helper de `D:\Dev\bridge-mcp-cohort-reconciliation` con `ProjectRoot=D:\Dev\bridge-mcp`. La copia `.bak` conservada apunta al helper antiguo `D:\Dev\bridge-mcp\scripts\start-bridge-http-watchdog.ps1`, que no existe; no hay evidencia de un proceso lanzado desde ese `.bak`. Hay exactamente un listener HTTP 3001 (`node.exe`, PID 23140, Bridge 0.6.144) y un listener de túnel 8081 (PID 2588), ambos responden ready. PID 22544 es un proceso MCP stdio distinto bajo el host MSSR, no otro listener HTTP. El watchdog antiguo PID 21824 fue detenido y reemplazado por el supervisor oculto PID 14888. El archivo `D:\Dev\bridge-mcp\logs\bridge-watchdog-lifecycle.jsonl` recibió dos eventos `process-adopted` que registran Bridge 23140 y túnel 2588; no contiene command lines. Ambos endpoints siguieron ready. El ACK previo corresponde a recuperación por umbral de readiness del túnel; no documenta una caída del proceso HTTP. No se encontró un evento de crash Node/Bridge en los registros Windows consultados, lo cual tampoco identifica la causa de la salida ocurrida anteriormente.

**Causa del aspecto visual:** La consola visible la abre el `start` del `.cmd` activo. La presencia del archivo `.bak` no demuestra que Windows lo haya ejecutado y su ruta destino está ausente. El inventario de procesos/puertos no muestra una segunda instancia HTTP.

**Corrección verificada y activada:** Bridge 0.6.151 agrega eventos JSONL de lifecycle con campos allowlisted y sin command lines/argumentos/salida; preserva observación, exit code conocido, uptime, stop/confirmación, recovery id y PID sustituto. `-DryRun` no escribe estos eventos. La primera prueba reveló que el patrón no reconocía Node bajo `C:\Program Files\nodejs`; el preflight real encontró además que el Bridge actual aparece como `"node" "D:\Dev\bridge-mcp\dist\http.js"`. El patrón y la regresión cubren ambas formas, `.js`/`.ts` y el rechazo de Python. El lifecycle test reproduce el comando bare `node`; la prueba dry-run y lifecycle, `npm run check` y `npm run build` pasan. Un `-DryRun -Once` adoptó Bridge PID 23140 y túnel PID 2588 sin cambiar procesos ni escribir ACK/eventos. Después se recargó únicamente el supervisor: los dos eventos reales `process-adopted` confirman las mismas identidades y la continuidad de ambos servicios.

**Límite y seguimiento:** El `.cmd` de Startup todavía abrirá una consola visible en futuros logons; el supervisor actual PID 14888 se lanzó oculto para esta recarga controlada. La instrumentación puede explicar salidas/restarts futuros, pero no recuperar retrospectivamente la causa del cierre anterior. No atribuir el cierre del proceso de anoche hasta que exista evidencia histórica más directa.

**Revalidación 2026-10-03:** La copia activa de `BridgeMCP-Watchdog.cmd` fue leída y su SHA-256 es `703DAD3F342310D50C9FB8272F384CA1E1BB3CF94530067EC6B196BC0CD819FD`; incluye `-WindowStyle Hidden` y apunta al helper candidato con `ProjectRoot=D:\Dev\bridge-mcp` y `BridgeCodeRoot=D:\Dev\bridge-mcp-cohort-reconciliation`. La nota anterior sobre una consola visible quedó supersedida. El `.bak` inventariado apunta al helper legacy ausente y no hay evidencia de que se haya ejecutado.

## 2026-10-03 — Release consistency used ProjectRoot instead of BridgeCodeRoot

**Estado:** Causa confirmada y corregida en Bridge 0.6.152. El runtime/datos permanecen en `D:\Dev\bridge-mcp`; el servidor HTTP de prueba corría desde el worktree candidato `D:\Dev\bridge-mcp-cohort-reconciliation`.

**Síntoma:** Después de adoptar HTTP 0.6.151, `/readyz` estaba listo y `/status` identificaba 0.6.151, pero el observador C2c abrió una alerta `replica-mismatch` / `runtime-state-mismatch`: esperaba 0.6.144 del `package.json` de ProjectRoot y observaba 0.6.151 en el runtime.

**Causa:** El watchdog ya elegía paquete y entrypoint con `BridgeCodeRoot` y mantenía `WorkingDirectory=ProjectRoot`, pero no transfería la raíz de código al proceso HTTP. El observador de release y las claims propias de Project Situation usaban `process.cwd()` para package, source, generated e installed; por eso confundían el propietario de datos con el binario activo.

**Corrección:** El watchdog pasa la raíz resuelta como `BRIDGE_MCP_CODE_ROOT`. Release consistency toma esa raíz para sus archivos de versión, y Project Situation aplica esas claims al proyecto Bridge identificado por ProjectRoot mientras las carga desde BridgeCodeRoot. El cwd, persistencia, logs, descubrimiento de proyectos, túnel y restart files permanecen en ProjectRoot.

**Regresión:** Se agregaron fixtures donde el package de ProjectRoot declara 0.6.144/0.2.96 y BridgeCodeRoot declara 0.6.151/0.2.101, además de una prueba Project Situation con roots distintos. Deben producir una evaluación `ok` sin mismatches cuando runtime coincide con BridgeCodeRoot.

**Verificación inicial:** El primer Bridge 0.6.151 quedó listo y el túnel existente PID 2588 permaneció intacto. La transición inicial produjo el mismatch descrito, por lo que 0.6.151 no se declara como adopción final hasta activar y verificar la corrección 0.6.152.

## 2026-10-04 — Full verification used the code checkout for a data-backed HTTP smoke

**Estado:** Resuelto y verificado en Bridge 0.6.153. Bridge 0.6.152 permanecía saludable; su `bridge_verify_all` devolvió 2 gates requeridos fallidos, corregidos en esta versión.

**Síntoma:** smoke:http consultó /api/mssr/events y recibió HTTP 401. docs:tools:check también encontró TOOLS.md desactualizado.

**Causa:** bridge_verify_all ejecuta la verificación desde BridgeCodeRoot; el smoke buscaba data/mssr-ingest.token bajo el cwd, aunque el runtime conserva ese token bajo ProjectRoot. El segundo hallazgo era documentación generada que no se había regenerado para el catálogo actual de 185 herramientas.

**Corrección:** El watchdog comparte ProjectRoot como BRIDGE_MCP_PROJECT_ROOT. verify-all.ps1 y test-bridge-http.ps1 resuelven el token desde ese root (con fallback al cwd en checkouts de raíz única); TOOLS.md se regenera con npm run docs:tools. No se copiaron secretos entre raíces.

**Verificación:** Bridge 0.6.153 live; `bridge_verify_all` job `bridge_verify_1791073232248_1` terminó con `ok=true`, `failedRequired=0`, exit 0, sin timeout. Pasaron HTTP smoke autenticado bajo la raíz de datos, check/build, doble era/framing MCP, regresiones completas, routing latency, WAL, liveness, skill routing, `docs:tools:check`, watchdog/restart, métricas y tools-list. Proceso HTTP PID 25952 / boot `ad26f0d1-9b72-45c3-aefb-4a13a1e3956b`; túnel `bridge-local-http` PID 2588 preservado.

## 2026-10-04 — Jev requests failed TLS validation under the managed Node process

**Estado:** Causa reproducida; corrección implementada en el candidato Bridge 0.6.154 aislado `codex/jev-safe-provider-errors-20261004`, revisado y publicado. El archivo de inicio de Windows ya apunta a `.154`; el Bridge live permanece en `.153` hasta completar el handoff controlado.

**Síntoma:** Una prueba Jev sobre documentos reales había funcionado el 2026-10-02, pero intentos posteriores de selección fallaron con un error genérico del proveedor. La búsqueda y la proyección sidecar local sí funcionaban; la falla ocurría antes de recibir una decisión. La comprobación de presencia de credencial pasó, aunque el mensaje genérico también culpaba a Windows Credential Manager.

**Evidencia y causa:** Una petición sin credenciales a `https://api.typesafe.ai/` con el Node v24.16.0 activo reprodujo `UNABLE_TO_VERIFY_LEAF_SIGNATURE`. La misma petición con `NODE_USE_SYSTEM_CA=1` solo en el proceso alcanzó el servicio y recibió el HTTP 404 esperado en la ruta raíz; la validación TLS había pasado. El watchdog activo no configuraba la opción CA de Node. Luego una llamada real del proveedor desde el candidato aislado tuvo éxito con esa variable y Jev seleccionó evidencia MSSR cuyo fetch exacto coincidió en fingerprint. Es una prueba de integración de un caso, no un benchmark de precisión de Jev.

**Corrección y regresión:** El candidato aislado establece `NODE_USE_SYSTEM_CA=1` solo en el proceso hijo HTTP de Windows; no escribe variables de usuario/máquina ni desactiva la validación de certificados. El adapter clasifica timeout SDK, conexión, cancelación, HTTP, configuración SDK y errores no clasificados con mensajes fijos seguros. No expone mensajes crudos, bodies, causas anidadas ni credenciales y limpia los buffers de credenciales. Se añadieron pruebas del proveedor inyectado para esas clases y una fixture de lifecycle que lee la variable del proceso hijo.

**Verificación/seguimiento:** Tras versionar, `npm run check`, `npm run test:mssr-semantic-evidence`, `scripts/test-bridge-http-watchdog-lifecycle.ps1`, `npm run test:project-health`, la suite completa `npm run test:regressions` (exit 0) y `npm run docs:tools:check` pasaron. Esta última gate requirió regenerar el `TOOLS.md` obsoleto para el catálogo actual de 185 herramientas. Luna revisó la corrección y la rama quedó publicada en `ef345b1316c411c51c9ce5c426898d62acaf0b57`. El Startup `.cmd` apunta a `D:\Dev\bridge-mcp-jev-diagnostics`; el respaldo conserva los mismos bytes y SHA-256 `703DAD3F342310D50C9FB8272F384CA1E1BB3CF94530067EC6B196BC0CD819FD`. El handoff live sigue pendiente: la política del host rechazó la acción de detener los PIDs verificados antes de ejecutarla, sin tocar procesos; HTTP PID 25952 sigue en `.153`, túnel PID 2588 sigue `ready` y la telemetría no registra fallos 502/no-status. Próximo gate: activar mediante una vía permitida o el siguiente logon de Windows y volver a verificar el runtime.

## 2026-10-06 — Aislado timeout transitorio en la prueba de framing Streamable HTTP

**Estado:** No reproducido en las repeticiones aisladas ni en la verificación completa posterior; causa no determinada.

**Capa / owner:** Harness `test-mcp-streamable-http-framing.mjs`, incluido por `test:mcp-dual-era` y `verify:all`.

**Síntoma y evidencia:** La primera `npm run verify:all` del candidato Bridge 0.6.159 registró `test:mcp-dual-era` fallido en `scripts/test-mcp-streamable-http-framing.mjs:62`. El resumen del verificador no conservó el error interno del proceso hijo. Después, `npm run test:mcp-streamable-http` pasó por separado (`initializeStatus=200`, una parte chunked, evento SSE válido); `npm run test:mcp-dual-era` pasó con 186 herramientas, siete solicitudes modernas, 41 legacy y framing válido; una segunda verificación completa también pasó con `failedRequired=0`. Evidencia completa: `D:\MSSR-benchmark-artifacts\bridge-0.6.159-verify-20261006-v1\verify-all-transcript-rerun.txt` y `verify-all-receipt.json`.

**Causa:** No resuelta. La evidencia posterior descarta una falla persistente del framing en esta corrida, pero no explica el timeout inicial; no se atribuye a carga, puerto ni transporte sin reproducción.

**Corrección / regresión:** No hubo cambio de código por este evento. Se repitió primero el test de framing aislado y luego `verify:all` completo; ambos pasaron. La verificación final es 14/14 gates requeridos, 0 fallidos.

**Seguimiento:** Si reaparece, capturar la salida/stack original del proceso hijo y correlacionar su puerto aleatorio y duración antes de cambiar timeouts o transporte.

## 2026-10-10 — Watchdog activo conservó el BridgeCodeRoot anterior tras cambiar Startup

**Estado:** Resuelto y verificado en Bridge 0.6.163 / MSSR 0.2.112. El Bridge HTTP y el túnel siguen `ready`.

**Capa / owner:** Watchdog HTTP de Windows, Bridge runtime y catálogo del conector.

**Síntoma y evidencia:** El archivo `BridgeMCP-Watchdog.cmd` ya apuntaba a `D:\Dev\bridge-mcp-mssr-0.2.112-query-variants`, pero tras el reinicio `/status` aún informaba 0.6.162. La inspección WMI mostró el supervisor PID 23032 ejecutando el script y `BridgeCodeRoot` de `bridge-mcp-candidate-0.6.160-mssr-0.2.109`, con su HTTP hijo PID 49820 bajo `dist/http.js` de esa misma carpeta. La raíz de datos era y siguió siendo `D:\Dev\bridge-mcp`. El ack de reinicio anterior fue escrito por ese supervisor viejo y no cambió su raíz de código.

**Causa demostrada:** Editar el launcher de inicio no cambia argumentos ni estado de un watchdog que ya está en ejecución. Su mutex singleton evita que un segundo supervisor del mismo perfil adopte simultáneamente el servicio; el watchdog antiguo reconocía la versión 0.6.162 y mantenía su candidato anterior.

**Corrección:** Se verificaron las identidades exactas y se detuvieron solo PID 23032 y su HTTP hijo PID 49820; el túnel PID 23336 no se detuvo. Se inició el watchdog candidato con `BridgeCodeRoot=D:\Dev\bridge-mcp-mssr-0.2.112-query-variants`, `ProjectRoot=D:\Dev\bridge-mcp`, perfil `bridge-local-http` y el perfil de túnel existente. El supervisor candidato adoptó el túnel listo.

**Regresión / readback:** `/status` confirmó Bridge 0.6.163, boot `502d5b26-269a-45dd-994c-a6c5c1e4a025`, HTTP PID 67524 y transporte `streamable-http-dual-era`; `/readyz`, `bridge_health(all)`, `tunnel_health` y el esquema runtime de búsqueda pasaron. `mssr_librarian_search` schema hash `6bc987b8d512e7d0` contiene `queryVariants`. En un documento MSSR real, búsqueda por sidecar → Jev 1.13.0 → fetch exacto → evidence pack conservó la misma revisión, rango y huella; Choices fueron descriptivos y no calibrados. El conector MSSR directo de esta sesión todavía rechaza `queryVariants`, aunque el catálogo runtime del Bridge ya lo admite.

**Seguimiento:** Reabrir/actualizar el conector MSSR para que lea el catálogo runtime vigente y repetir el smoke desde ese camino. Mantener `D:\Dev\bridge-mcp` como raíz de datos. Si vuelve a cambiarse `BridgeCodeRoot`, reiniciar el supervisor activo además de actualizar el `.cmd`; verificar proceso, `/status`, `/readyz` y schema antes de declarar adopción.

## 2026-10-10 — Preflight de lifecycle rechazó el primer restart del release 0.6.166

**Estado:** Resuelto; Bridge 0.6.166 / MSSR 0.2.115 está activo y verificado.

**Capa / owner:** Lifecycle MSSR del host y watchdog HTTP administrado.

**Síntoma y evidencia:** El primer `bridge_request_restart` para activar 0.6.166 fue rechazado con `mssr-lifecycle-preflight-required`; el watchdog no recibió request ni se tocó proceso alguno. La traza abierta previamente pertenecía al proyecto MSSR, mientras que la activación debía ejecutarse bajo una traza cuyo propietario fuera el checkout Bridge. Se creó/reutilizó la traza Bridge `mssr-20261010161106-af8facfa-994`, se completó el replan de cierre y se cargó `skill-maintenance-loop`. El único restart posterior creó request `50c2e09f-8747-4700-bf28-2218e0b400f1`, reconocido por watchdog PID 54004 como `restart-http`.

**Causa demostrada:** El preflight de lifecycle exige que la fase de restart use una traza compatible con el propietario Bridge y con su identidad de tarea. La traza anterior de MSSR no cumplía el requisito; el gate bloqueó antes de escribir la solicitud.

**Corrección / readback:** `/status` confirmó Bridge 0.6.166, PID 73136, boot `860eaa90-3aa0-4c29-a20f-eb0455e22569`, almacenamiento listo; `/readyz` respondió `ready`; `tools/list` reportó 188 herramientas y un solo `mssr_librarian_evidence_pack`, con `dedupeContainedRanges` default `false`; el túnel 8081 respondió HTTP 200 y no se reinició. Typecheck, build, regresiones completas, dual-era MCP, liveness, documentación y `git diff --check` ya habían pasado antes de activar.

**Observación acotada:** El runtime registró un stall de 3.383 ms durante los primeros tres segundos del boot. La métrica seguía igual al leerla a los 33 segundos; no se observó recurrencia ni se determinó causa. No se atribuye al cambio ni se modifica ningún umbral por esta observación aislada.

**Prevención:** Antes de operaciones administradas, confirmar propietario, taskKey y traceId del proyecto que posee el runtime. Si el preflight bloquea, conservar procesos y request state; replanificar con una traza propietaria, nunca reintentar a ciegas.

## 2026-10-10 — Primer restart de 0.6.167 apuntó al root equivocado

**Estado:** Resuelto; Bridge 0.6.167 activo y verificado.

**Capa / owner:** Lifecycle MSSR del host y rutas de request del watchdog HTTP administrado.

**Síntoma y evidencia:** Dos solicitudes iniciales fueron detenidas por `mssr-lifecycle-preflight-required` antes de escribir archivos: la traza anterior no tenía una ruta que el gate reconociera. Se creó la traza propietaria Bridge `bridge-activation-0.6.167-20261010-01`, con `taskKey=bridge-activation-0.6.167-20261010`, y se cargó la fase `verify`. Una solicitud posterior con `cwd=D:\Dev\bridge-mcp-mssr-0.2.112-query-variants` quedó pendiente en ese checkout y no produjo ack. La inspección WMI mostró que el watchdog PID 54004 vigila `ProjectRoot=D:\Dev\bridge-mcp` y ejecuta código desde el candidato mediante `BridgeCodeRoot`. Bridge permaneció en 0.6.166 mientras la solicitud estaba en la raíz equivocada.

**Causa demostrada:** `bridge_request_restart.cwd` selecciona el root donde se escribe `.bridge-restart-request`; no selecciona `BridgeCodeRoot`. Al pasar el checkout de código, el archivo se escribió fuera de la raíz que vigila el watchdog.

**Corrección / readback:** Se mantuvo intacto el proceso y el túnel. Con `cwd` omitido, Bridge escribió la solicitud `b54d0f8d-4439-4e2f-b272-0abd1eed74e8` en `D:\Dev\bridge-mcp`; watchdog PID 54004 la reconoció como `restart-http`. Después se eliminó únicamente el request no consumido `6fdc3d19-2d89-4f42-ba76-350370bd614c` del checkout de código, verificando previamente su ID y root. `/status` confirmó Bridge 0.6.167, PID 85008, boot `d0d360a5-469f-4ddc-8414-67667e2d12d6`; `/readyz` y el túnel 8081 respondieron ready. La herramienta de salud reportó 188 tools y cero nuevos errores de transporte desde el baseline posterior al restart.

**Prevención:** Mantener separados `ProjectRoot` y `BridgeCodeRoot`. Para el watchdog HTTP activo con datos en `D:\Dev\bridge-mcp`, omitir `cwd` en `bridge_request_restart` salvo que se haya verificado explícitamente otro `ProjectRoot`; el code root se mantiene en la configuración del watchdog. Validar ruta, request ID, ack y readback de versión antes de cerrar.

## 2026-10-11 — Bridge sanitizer truncated MSSR learning-digest context selections

**Status:** Resolved in MSSR 0.2.127 / Bridge 0.6.171; live release verification passed.

**Layer / owner:** Portable MSSR learning-digest schema and Bridge observability persistence sanitizer.

**Symptom and evidence:** A real closed trace contained 102 distinct `contextSelections`. The portable learning digest rejected the collection above its 96-item bound; after raising that bound, a Bridge integration fixture still retained only a subset because the generic event sanitizer capped every array at 60. The focused end-to-end regression reproduced the second loss before the Bridge correction and retained all 102 unique IDs afterward.

**Cause:** Two independent limits applied to the same evidence path: MSSR's strict digest schema used `.max(96)`, while Bridge's generic persistence sanitizer silently sliced arrays at 60. The digest could therefore fail entirely at the first limit or be incomplete at the host boundary after the schema was widened.

**Correction / regression:** MSSR 0.2.127 raises the bounded context-selection ceiling to 128 and rejects 129. Bridge 0.6.171 permits up to 96 `project_context_selection.decisions` per event and 128 `learning_digest.contextSelections`, with event-specific byte ceilings and explicit failure above them; unrelated arrays keep the 60-item cap. `test:mssr-learning-loop` records 102 unique decisions, closes the trace and asserts every ID survives the durable digest. The exact MSSR package artifact is pinned and hash-checked in Bridge.

**Readback / follow-up:** Bridge 0.6.171 is live after watchdog restart; the full regression and `verify-all` required gates passed. The real Jev Run 28 trace `mssr-20261011192330-63da3054-527` had one closed-success outcome and 102 unique retained context selections but no digest. After adoption, the same deterministic distiller re-derived one digest from those stored events; live Bridge readback confirmed 102/102 selections, while the original outcome ID `mv47vjez-d8806d39-610` remained unchanged and unique. No benchmark was rerun. Future recovery must require exactly one existing outcome and no digest, avoid a second outcome, wait for durable worker acknowledgement, then read back the digest. Do not treat the digest as authorization or rewrite source.

## 2026-10-11 — Stale local MSSR package caused an initial release-gate failure

**Status:** The local install mismatch is resolved; the production dependency refresh is published and active in Bridge 0.6.172.

**Layer / owner:** Bridge release verification environment (`node_modules` versus package lock).

**Symptom and evidence:** The first `verify-all.ps1` run from the main checkout failed TypeScript checks because MSSR query-variant and evidence-pack fields were absent from the installed declarations. `package.json` and `package-lock.json` pinned local vendor package 0.2.127, while `node_modules/@mauroprime/mssr` was 0.2.110. The clean release worktree had 0.2.127.

**Cause:** The main checkout's ignored `node_modules` was left over from an older dependency installation after its Git branch advanced.

**Correction / regression:** Stopped that contaminated run, ran `npm ci` from the Bridge main checkout, and verified installed MSSR 0.2.127. The complete `scripts/verify-all.ps1` then passed with `failedRequired=0`, including check/build, isolated regressions, live HTTP smoke, protocol, routing, liveness, tool documentation, and catalog sanity.

**Dependency follow-up:** Updated the lockfile to `@modelcontextprotocol/sdk` 1.32.1, `ip-address` 10.7.4 and `proxy-addr` 2.0.8. `npm audit` reports zero vulnerabilities and all candidate release gates passed. The controlled restart request `efec831c-9119-4c19-aaab-c4ef0e555687` was acknowledged at `2026-10-11T21:50:32.746Z`; live readback then confirmed Bridge 0.6.172, boot `c7d652a8-88c7-42b2-87e0-76bde8b33dcf`, PID 23888, 189 tools and catalog `fe34a30b4af0975a`. Bridge and tunnel readiness returned 200; no new tunnel 502/no-status failures appeared after the restart baseline.

**Prevention:** On a worktree switch, install from the checked-in lockfile before trusting TypeScript or regression failures. The initial run changed no source and produced no release artifact.

## 2026-10-13 — `bridge_verify_all` doctor probe used the code root for runtime restart files

**Status:** Resolved and live in Bridge 0.6.177. The controlled HTTP restart was acknowledged, the runtime/data-root doctor found the actual request/ACK, and the full release verifier completed with no failed required checks.

**Layer / owner:** Bridge verification wrapper and `scripts/verify-all.ps1` / `scripts/bridge-doctor.ps1` root plumbing.

**Symptom and evidence:** Post-restart job `bridge_verify_1791864684703_1` printed `request exists: False` and `ack exists: False` under `D:\Dev\bridge-mcp-mssr-0.2.112-query-variants`, even though the watchdog stores them under `D:\Dev\bridge-mcp`. The full job exited 0 with `failedRequired=0`, and all required checks passed. Direct `bridge_restart_status` readback resolved the discrepancy: request `49b6c6a1-3d28-41bf-a6a1-095d2f9360b6` was acknowledged at `2026-10-13T04:10:19.5747128Z`; no restart is pending. Bridge 0.6.176 / MSSR 0.2.130 is live, PID 19564, boot `8fb47c7e-5430-4760-aa6d-b8ac7ad99a76`, with 189 tools and catalog `cc05af79b80303d0`; Bridge and tunnel are ready.

**Cause:** This `bridge_verify_all` invocation supplied the candidate checkout as `cwd`; the wrapper does not accept a separate `runtimeDataRoot`, so the doctor file probe resolved restart paths under the code root. The active watchdog correctly kept `ProjectRoot=D:\Dev\bridge-mcp` separate from `BridgeCodeRoot=D:\Dev\bridge-mcp-mssr-0.2.112-query-variants`. The false file probe did not indicate a failed restart.

**Correction / regression:** Bridge 0.6.177 passes `RuntimeDataRoot` through `bridge_verify_all` and `verify-all.ps1` to the doctor, uses it only for restart request/ack paths, and retains `ProjectRoot` as the default. `scripts/test-bridge-doctor-runtime-root.mjs` verifies both request and ACK are actually found in the explicit runtime root and in the compatibility default. After watchdog request `b615da75-49ba-4186-a808-be6933d5cd84` was acknowledged at `2026-10-13T04:54:39.747Z`, live `/status` read Bridge 0.6.177, PID 4256, boot `9713db6e-b666-4bfa-ba2f-b945a6801cf5`, ready with storage initialized and no pending restart; catalog count/hash are 189 / `185f0642f6d72202`. The complete `verify-all.ps1` ran with the candidate code root and `D:\Dev\bridge-mcp` as runtime/data root and exited 0 with `failedRequired=0`; its doctor reported request `False` (consumed) and ACK `True` under the actual data root. The existing tunnel was not restarted; from its post-restart baseline at `2026-10-13T04:54:40.784Z` through `05:01:53.519Z`, health/readiness stayed HTTP 200 and there were zero new 502 or local POST-without-status events. The HTTP smoke emitted authenticated synthetic trace `__test_opencode_trace_299c4f4797434f52a02e887e7e9c2327`; this is test telemetry, not Jev benchmark evidence. No Jev benchmark rerun was performed.

**Prevention / follow-up:** For split-root verification, supply `cwd` as BridgeCodeRoot and `runtimeDataRoot` as the watchdog's ProjectRoot. Existing callers that omit the latter retain the ProjectRoot default. The full verifier and live readback now confirm the end-to-end behavior. The requester received the planned-restart notice and the pre-restart progress signal was sent to transport; client display/receipt remains unconfirmed.

## 2026-11-13 — Dashboard MSSR summary latency and first activation recovery

**Status:** Optimization is active in Bridge 0.6.188. A later controlled HTTP-only restart succeeded; no cause was established for the first activation's readiness failure.

**Layer / owner:** Bridge dashboard MSSR projection, SQLite observability queries, and local HTTP watchdog activation.

**Symptom and evidence:** On Bridge 0.6.187, `/api/mssr/summary?days=1&scope=active` returned HTTP 200 in 32.54 seconds. Profiling attributed 24.2 seconds to historical status totals and 17.0 seconds to active-row materialization. The first 0.6.188 candidate process did not become ready; the watchdog restored/recovered the HTTP runtime while the tunnel remained ready. Watchdog request `e4caf00a-187b-4abc-8d43-ddad32c496b7` was later acknowledged at `2026-11-14T00:52:39.3615105Z`. Live readback showed 0.6.188 PID 27544, boot `ea0d6f19-6faa-49a2-a83c-bce65d94f3e3`, and `ready` on both Bridge port 3001 and tunnel port 8081. The live summary endpoint returned HTTP 200 in 703 ms; response size was 69,766 JSON characters. This was a warm read and does not establish a cold-cache SLO.

**Cause:** Dashboard projection was paying for all-history totals and decoding rows outside the requested active epoch. The first candidate activation failure is separate; its cause is unknown. The historical 45,617 ms event-loop maximum predates this runtime observation and is not attributed to this summary query.

**Correction / regression:** Dashboard snapshot/recent/weekly projections now omit the unused all-history totals query while full MCP `mssr_observatory_query` retains complete totals. Active totals use an exact SQLite aggregate when there is no pending overlay; the ID-deduplicating read-your-writes path remains when pending active events exist. Summary events and tool calls are filtered to the active epoch in SQL. `npm run check`, `npm run build`, `scripts/test-mssr-trace-contract.mjs`, `scripts/test-human-cockpit.mjs`, and `scripts/test-dashboard-worker-reuse.mjs` passed. The first/second worker timings varied with cache state; no cold-cache latency claim is made.

**Follow-up:** Capture a cold-cache timing on a consistent isolated database snapshot before defining an SLO. Complete the authorized Codex catalog and generic-MIME import checks when those direct host capabilities are available; no commercial asset was re-imported here.

**Follow-up observation (2026-11-14):** `scripts/test-dashboard-worker-reuse.mjs` launched a fresh worker with `BRIDGE_MCP_METRICS_READONLY=1`, but it inherited the production `BRIDGE_MCP_METRICS_SQLITE` path. Its first full snapshot timed out at 120 seconds. `/status` afterward still showed Bridge 0.6.188 ready, the read worker ready with zero pending requests, and the tunnel ready. A later bounded read reported an event-loop maximum of 6,402 ms, 49 stalls, and a latest 2,936 ms stall; this correlates with heavy database probes but does not establish a single cause. The live SQLite file was 617,586,688 bytes. Do not repeat the fresh-worker probe against the active store. An online backup attempt did not complete within 30 seconds and its partial output was not used.

## 2026-11-13 — Bridge cross-repository ownership transaction adoption

**Status:** Bridge 0.6.188 includes the scoped host transaction; the MSSR ownership decision remains advisory and does not authorize writes.

**Layer / owner:** `bridge_cross_repo_transaction`, the `bridge_tool_action` cross-repository write guard, and the indexed Bridge preflight module.

**Evidence:** Bridge installs `@mauroprime/mssr` 0.2.147 from the reviewed local tarball with SHA-256 `007951A27E409F4F3B0CA872FDE54294F4DBB96E296D40FA85AA413B0E9295D3`; its declarations and adapter export the ownership evaluator and transition validator. Bridge commit `1f055a2` added lifecycle notices and the dedicated transaction tool. The MSSR handoff's 0.6.186 “limited gate only” readback predates that Bridge implementation.

**Correction / regression:** Generic declared cross-repository writes through `bridge_tool_action` return `executed:false`; reviewed copies must use `bridge_cross_repo_transaction`. The isolated fixture assigns commercial data to `Auro-3D` and the panel to `auro-3d-web`, preserves separate traces, and covers explicit review, source-byte staging, durable journal, destination readback, replay, recovery, pointer receipt, and rollback. It also reproduces lifecycle denial: repeated initialization stays unexecuted and deduplicates to one history row; the notice remains pending until the matching owner/workflow bootstraps, is not delivered to the other project, and a healthy read adds no notice. Ambiguous multiple same-owner/workflow traces yield `traceId:null`, remain blocked, and correlate only by observed owner/workflow. This proves the ambiguity case, not the cause of a separate historical event.

**Verification:** On 2026-11-13, a temporary instrumented copy of `scripts/test-mssr-lifecycle-host-adoption.mjs` passed with the original assertions unchanged. A direct uninstrumented rerun was canceled after three minutes without output, not an assertion failure. The 0.6.188 release record above contains successful `npm run check` and `npm run build`; a fresh check attempt during this follow-up stalled without CPU progress and was canceled. Final local readiness returned HTTP 200 `ready` on Bridge 3001 and tunnel 8081. No commercial project files were written and no runtime restart was needed because source was unchanged.

**Coverage limit / follow-up:** The tool is one-file and route-scoped; it is not a global filesystem/terminal policy or a distributed atomic transaction. The consumer pointer is updated by its owner before `commit` validates and receipts it. `D:\\Dev\\mssr\\docs\\CROSS_REPO_OWNERSHIP_TRANSACTION_HANDOFF_2026-11-12.md` remains outside this Bridge change and should be reconciled by its MSSR owner with the 0.6.188 evidence. The Bridge-owned module is [bridge-cross-repo-write-preflight](../.mssr/knowledge/operations/bridge-cross-repo-write-preflight.md).


## 2026-11-23/24 — evidencia de correcciones humanas y piloto Codex supervisado

**Estado:** corrección humana resuelta y activa en Bridge 0.6.193 (tests y readback PASS); transporte/discovery Codex siguen abiertos. Owner: Bridge para ingestión, transporte y proyección; MSSR para contrato portable. Trace Bridge `mssr-20261124002549-ae7d7ff7-d67`, piloto `mssr-20261124001226-4788ae63-079`.

- Causa histórica: defaults y acumulación en `mssr-observatory-tools.ts`, `mssr-observatory.ts` y `mssr-trace-context.ts`. En 0.6.193 se preserva ausencia/0 explícito, máximo acumulado por traza y cobertura; cero histórico sin marcador queda desconocido. Regresiones de contrato, learning y dashboard PASS con MSSR 0.2.160; schema MCP activo sin default. No se reescribió historia ni se activó influencia de aprendizaje.
- Seguimiento de economía (2026-11-24, trace `mssr-20261124015307-98120086-17c`): resumen 7d: 925 páginas, 19.769.014 chars respuesta y 4.479.880 procedurales; la fila de traza mostraba sólo última página. Nueva proyección aditiva `bootstrapCost` global/por traza con cobertura de páginas comparables y diferencia no procedural (no equivale a desperdicio ni cuota). Fixture 26.000+12.000=38.000, procedural 24.301, resto 13.699; página sin dato procedural excluida. Check/build/trace contract/dashboard UX PASS. Fuente sin desplegar; falta medir transporte completo y contrastar recurrencia independiente. Proyección en `src/skill-context-response.ts`: diagnósticos opt-in `diagnosticSections`, no modifica selección, texto ni recibos; continuación hereda elección. Prueba pareada 57.271→54.549 chars (41.620 procedurales idénticos); check/build/continuation/context messages/guide routing/learning/docs PASS. Fuente aún no desplegada. Trace `mssr-20261124020728-801b62cb-7bb`. Segunda optimización: serializador compartido sin indentación para bootstrap/next compactos (debug y otras tools conservan formato). Base responseChars exacto, excluye notices/metadatos host. Mismo objeto 54.456→51.116 chars; tres listas vacías de módulos omitidas; 41.620 chars procedurales preservados. Todas las pruebas focalizadas y HTTP aislado PASS. Trace `mssr-20261124021712-7cabbbaf-fa9`; fuente no desplegada.
- Atribución de recurrencia (trace `mssr-20261124024648-c45fd31a-6e7`): métricas y ruta previa deben coincidir en taskKey exacta; claves truncadas, contradictorias, tardías, desconocidas o censuradas no aportan identidad. La redacción genérica puede confundir `task-` largo con patrón de secreto; mantener privacidad y excluir la identidad censurada. Check/build y 8 fixtures SQLite aislados PASS. Integración portable 0.2.161 y proyección pública pendientes; runtime no cambiado.
- Rendimiento (trace `mssr-20261124035522-d95011b9-d4e`): recuperación descartaba sesiones después de reconstruir hasta 64 historiales y repetía la lectura al adoptar candidatos. Filtrado por contexto de métrica antes de hidratar y reutilización de estado dentro de la misma llamada; sin caché global ni cambio de owner. Benchmark real readonly 2h sin coincidencias, mediana 26,60→3,55ms, tres rondas. Check/build/trace-contract/host adoption/HTTP liveness PASS; 6 agentes, 314 probes, p95 2,65ms, máximo 25,6ms, cero stalls. Desplegado en 0.6.197 junto con evidencia monotónica de CPU, solapamiento de operaciones y cola de persistencia; retención acotada y sin argumentos/identificadores privados. Gate final y readback PASS (trace `mssr-20261124040820-c5c25ede-ed9`). Lag histórico 32,26s no atribuido; siguiente gate: observación real de stalls con los nuevos campos, sin confundir solapamiento con causa.
- Presupuesto de salida (0.6.198): run_command/work_once y terminal_read/work_peek entregan hasta 12k caracteres combinados por defecto; maxChars 0..100k, recortes de captura/entrega separados, exit7 preservado en fixture 604k→12k. Check/build/196-tool/docs/HTTP aislado PASS. No persistencia implícita de logs; archivo explícito verificable. Codex shell es otro host. Activación pendiente: 0.6.197 con una sesión activa al comprobar; no interrumpir. Evidencia `changelogs/0.6.198.md` y trace `mssr-20261124050018-4d975287-9c7`.
- Inventario determinista (0.6.199): `list_dir` separa alcance explorado y detalle entregado; 104 entradas reales, totales independientes correctos, 6846→404 bytes; check/build/196-tool/docs PASS. HTTP aislado del candidato terminó por timeout (exit1, `term_1795499236757_21`); causa desconocida, no activar hasta reproducir y resolver el gate. Runtime 0.6.197 preservado. Trace `mssr-20261124054318-c4597fe1-d5b`.
- Seguimiento HTTP 0.6.199: instrumentación por fase sin ampliar límites; repetición exit0 (`term_1795500754103_23`), readiness 9848ms, status 6ms, métricas 699ms, smoke 2398ms. Timeout previo no reproducido, causa desconocida. Gate candidato PASS; activación pendiente por dos sesiones con solicitudes en vivo. Trace `mssr-20261124061111-16bc72c3-3d3`.
- Piloto: 4 procesos `codex exec` quedaron leyendo stdin abierto; detenidos solo esos procesos y relanzados con `< NUL`, 4 turnos completados exit 0. Reproducción pendiente de terminal con entrada explícita cerrada, nominal interactivo intacto; evaluar opción declarativa de stdin en el mecanismo existente, no crear otro orquestador. CLI paralelo 0.171.0 verificado, global 0.159.0 preservado por proceso activo; npm 0.172.0 tarball devolvió 404. No se necesita reinicio Bridge.
- Dos agentes reportaron no identificar MSSR local; uno llamó Bridge (contrario a preferencia de host local), otro reportó rechazo de bootstrap por aprobación never. No prueba ausencia global de MSSR. Comparar catálogo efectivo por sesión, nombre de proveedor y autorización local; no bypass de aprobación. Advertencia CLI: `windows_wsl_setup_acknowledged` ignorado. No tocar config sin validar dueño y compatibilidad.
- Logs de trabajo temporal en `D:/Dev/mssr/.mssr/runtime/codex-pilot-20261124`; conservar solo referencias y métricas acotadas en autoridad durable. `GET /readyz` 3001 y 8081 respondieron ready durante esta revisión; no se modificó runtime.


## 2026-11-24 — Blender MCP: auditor topológico no expuesto en Bridge Web (OPEN)

Dueño: Bridge integración / Blender MCP contrato canónico. Runtime 0.6.203 healthy, catálogo 196, source 0.6.204. Reproducido Unknown modular tool para blender_mesh_topology_audit; proxy registrado solo viewport_capture y session_snapshot. Handler standalone V02 PASS, trace mssr-20261125015545-0e0c9b6a-bae. No es caída de algoritmo ni túnel. Causa de exposición demostrada: adapter ausente; reparación pendiente, no restart. Reproducción, pruebas, guardas y cierre: [HANDOFF-BLENDER-MCP-AUDIT-PROXY-20261124.md](HANDOFF-BLENDER-MCP-AUDIT-PROXY-20261124.md). Trace mssr-20261125015615-00dabc22-019.


## 2026-12-01 — Cold startup false failure and asymmetric tunnel recovery

Status: recovery policy deployed; startup latency cause partially localized; full OS restart and full release gate pending. Owner: Bridge. Candidate reported unready by short poll loop but reached ready after 41.333 s; instrumented startup 16.19 s, 16.05 s before module body. No evidence of a persistent initialization deadlock. A separate tunnel watchdog restart after six readiness failures was observed; cause not established. Corrected MCP Apps test deadline/diagnostics; shared HTTP/tunnel sustained recovery policy, 90s tunnel grace, immediate exited-child replacement. Seven policy cases, isolated exit recovery, dual-era MCP Apps smoke passed (term_1796167127815_7). Windows scheduled watchdog active, transfer preserved service PIDs (term_1796167340723_8). Readback and rollback/continuity boundary: [HANDOFF-BRIDGE-RESTART-CONTINUITY-20261201.md](HANDOFF-BRIDGE-RESTART-CONTINUITY-20261201.md). MSSR trace mssr-20261201231422-b46b7562-43a. No skills changed; actual dependency-level cause and next full release verification remain open.


## 2026-12-01 — Scheduler action update disables watchdog
Observed during tunnel 0.0.21 activation, task Settings.Enabled=false after Set-ScheduledTask; old supervisor exited but HTTP/tunnel survived. Explicit Enable-ScheduledTask allowed transfer, tunnel-only restart and actual host reconnection. Final repeated readback Running, Enabled=true, logon trigger enabled, 999 retries/PT0S/IgnoreNew, new tunnel PID14788, HTTP PID19504 unchanged. Guard patched with post-action enable check, syntax PASS (not replayed). Exact OS behavior beyond observed transition unestablished. Host metadata refresh remains independent: only probe absent from 197/198; official Refresh workflow required. Trace mssr-20261201235118-49304af7-2a3; evidence in continuity release handoff.


## 2026-12-04 — FDM deliveries: missing maintenance checkpoint at close

**Status:** Caller-ordering cause verified; protocol recovery confirmed at runtime. No guard change or rewrite of historical outcomes.

**Evidence:** Bambu trace `mssr-20261205022149-a09deb2b-5df` closed partial: verification/persistence complete, maintenance pending. Its 382 tests and persisted semantic-gauge handoff SHA 1346dc30 remain valid. Read-only MSSR diagnostic trace `mssr-20261205023458-833c5df8-a80` closed successfully after loading the required maintenance skill and recording phase_completed at close, then outcome. This matches the 2026-09-30 incident.

**Prevention:** Finish writes and verification, record verification/persistence as applicable, replan close with the same owner/trace. Consume required context, load any required skills still pending and perform actual maintenance review. If review needs writes, return to persist/verify and replan close after them. Record phase_completed at stage close with maintenance in completedPhases and real evidence; record exactly one outcome without further mutation. If rejected, inspect mssr_trace_evidence.lifecycle.closure.nextRequiredAction; satisfy the actual obligation. Do not bypass the guard or mark unperformed phases complete. Preserve terminal partial outcomes and open a new trace for follow-up.

**Scope:** This is caller procedure, not evidence of a new router/runtime defect. Bridge and MSSR context manifests valid; health watch for independent context debt. FDM geometry and physical-tolerance work remain owned by Blender/Bambu/Auro.
