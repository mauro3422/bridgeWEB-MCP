# Handoff — recuperación explícita de trazas y aislamiento del owner (05/12/2026)

## Estado
Corrección en código y compilación local de Bridge 0.6.209; adopción en servidor activo pendiente. No restart, commit ni publicación. Conservar cambios ajenos presentes en working tree. No se modificó la semántica portable de MSSR.

## Incidente reproducido
Durante trabajo Auro-3D/Bambu MCP, managed-trace-missing bloqueó herramientas sin traceId aun con bootstrap completado. La recuperación operativa mediante bridge_tool_action y traceId explícito funcionó en sesión posterior; no se demostró la causa histórica de aquel bloqueo. Al ampliar test-mssr-lifecycle-host-adoption se reprodujo un defecto distinto y concreto: una llamada delegada con trace de otro owner escribió un archivo temporal porque projectFromArgs omitía projectRoot del wrapper y el path estaba fuera de D:/Dev. No hubo escritura en activos de usuario por esa prueba.

## Corrección
src/mssr-lifecycle-coverage.ts: buildBridgeMssrTraceRetry añade recomendación estructurada después de un preflight interceptado. Si la invocación declara traceId, reintento directo; en mutaciones delegables sin traceId, bridge_tool_action con nombre/confirmación exactos, owner/root explícitos y argumentos revisados. No copiar argumentos, adivinar trace por recencia, ejecutar automáticamente ni degradar controles. Las operaciones especiales cross-repo y consultas no se convierten en writes genéricos.
src/bridge-server.ts: projectFromArgs incluye projectRoot explícito del wrapper en la correlación de owner. Antes de adoptar trace, rechaza conflicto lexical en campos conocidos projectRoot/cwd/path/root (rutas absolutas y contención; projectRoot anidado debe coincidir). Retorna mssr-delegated-project-root-mismatch, executed=false. No reemplaza política de filesystem, no inspecciona destinos ocultos en comandos ni prueba por sí sola identidad física de junctions o roots homónimos. No ampliar a seguridad universal.

## Evidencia
Primera compilación PASS; fixture nuevo falló por escritura wrong-owner.txt en sandbox. Tras corrección, build PASS; scripts/test-mssr-lifecycle-host-adoption.mjs PASS (denegación ambigua, recuperación explícita de dos trazas concurrentes en sesiones separadas, owner incorrecto, destino externo y ruta relativa bloqueados); test-mssr-trace-owner-isolation.mjs PASS; test-mssr-trace-contract.mjs PASS (coverage/compliance 100, orphan 0 en fixture); test-delegated-mssr-route-project.mjs PASS con sesión identificada y stateless. git diff --check PASS, advertencias LF/CRLF solamente. No suite completa ejecutada.

## Continuación
1. Revisar cambios concurrentes; ejecutar gate de release del host y planificar recarga sólo cuando no interrumpa sesiones activas.
2. Tras recarga comprobar build realmente adoptada, respuesta traceRetry en caso seguro de ensayo, exact delegated positive/negative y catálogo Bambu 124. No usar mutación de producción para test.
3. Evaluar separación de paths conocidos vs mapeo semántico de otros argumentos, registro de rechazo root mismatch en observabilidad, trazas expiradas y owners homónimos. Mantener dedicated cross-repo transaction.
4. MSSR owner: revisar handoff mssr-bambu-diagnostic-gap-handoff-20261205.md y directiva mssr-stateless-tool-trace-recovery. El motor portable no cambió; adoptar/release por host separadamente.
5. Auro J11B digital sigue vigente; editor genérico de modificadores y pares no prismáticos no resueltos en esta tanda.


## Investigación histórica y corrección de caché de owner — 05/12/2026
Evidencia recuperada de tool_calls SQLite read-only y bridge_notice_history. Misma sesión y boot: 10:46:30 UTC context Auro, 10:46:36 Bambu, 10:46:40 MSSR, 10:46:58 bootstrap Bambu; 10:47:49/50 y 10:48:22 apply_patch, 10:51:13/39 reconnect y 10:54:03 capture quedan unrouted atribuidos a MSSR. 21 run_command con trace explícito trazados. El último context lookup persistía en sessionProjects, aunque el bootstrap hubiera seleccionado otro owner. Reproducción aislada con dos contextos, bootstrap explícito del primero y transportes frescos bajo la misma identidad de sesión: falla antes de parche (write no ejecutado), pasa después. Cambios bridge-server.ts: destino observado prevalece frente a hint de sesión; tras skill_bootstrap/skill_route_plan explícito y observado con trace activo, routeCount y owner coherente, actualizar hint de proyecto y raíz por workflow. No escoger trace automáticamente ante ambigüedad; conservar controles previos de owner y root. No afirmar que todos los managed-trace-missing tengan esta causa.
Verificación de esta revisión: npm run build, lifecycle-host-adoption (incluye fixture nuevo y casos previos), trace-owner-isolation y delegated-route-project (named y unknown) PASS, terminal term_1796489564193_126 exit 0. Bambu MCP live catálogo 124, preflight y quality presentes. Bridge healthz live/readyz ready; sin terminales activos al preflight, pero existen cambios concurrentes ajenos en working tree (tool-registry, quietdesk, path, etc.). No desplegar compilación mixta ni reiniciar sin coordinar release. No commit/publicación; editor genérico y no prismáticos pendientes. J11B intacto.
