# Handoff — exposición de auditorías Blender MCP en Bridge Web (24/11/2026 AR, 25/11 UTC)

## Estado comprobado el 1 de diciembre de 2026

Bridge 0.6.205 tiene 16 herramientas en el módulo Blender integrado y tres en el proxy explícito a handlers compilados de Blender MCP. El adaptador de topología devuelve evidencia inline y rechaza campos de escritura. La prueba de contrato esperaba dos delegaciones. Se corrigió el test, se verificó el registro único, la clasificación de riesgo y el rechazo de rutas relativas y escritura. En Blender Steam 5.3, el proxy compilado y el handler canónico devolvieron un diagnóstico idéntico para AH03 V02 con el SHA indicado abajo. Una malla inexistente produjo error y el archivo conservó su hash.

El catálogo nativo anunciado a Codex incluye 19 nombres Blender. El conector Web anunciado al mismo host incluye 18, con `blender_mesh_topology_audit` ausente como herramienta directa. El siguiente gate corresponde a una sesión ChatGPT Web real: consultar el schema y usar `bridge_tool_query` para el auditor con el fixture del punto 6. Comparar el SHA y el resultado, y luego verificar la exposición directa tras refrescar el catálogo del cliente. Las demás auditorías geométricas requieren adaptadores selectivos. La inspección desde Codex fue de archivos, catálogos anunciados y pruebas locales aisladas. Traza `mssr-codex-42e81a05-ea44-42ce-bee3-ecf384a05bae`.

La ruta genérica también pasó en un registro **local aislado**, con el módulo compilado real. La consulta aceptó topología y devolvió el SHA del fixture. Rechazó snapshot por sus efectos y edge_flow por ausencia del registro. La comprobación pendiente en Web cubre el último tramo de transporte y la caché del cliente.

## Antecedente del 24 de noviembre

## Evidencia reproducida
- Bridge Web runtime 0.6.203, boot 68f09a5d-c15d-4dcc-8223-7714a9bab7a5, 196 herramientas; HTTP /status, /readyz y túnel /readyz = 200. Checkout de Bridge 0.6.204 con cambios preexistentes (no tocar ni publicar por este incidente).
- bridge_tool_schema({toolName:"blender_mesh_topology_audit"}) responde "Unknown modular tool" en dos consultas; también se observó para blender_region_review. El catálogo runtime incluye el módulo blender-standalone-mcp-proxy, pero sus únicas operaciones registradas son blender_viewport_capture y blender_session_snapshot. La fuente src/tools/blender-standalone-proxy-tools.ts confirma ambas únicas operaciones: no es solo caché del conector.
- Blender MCP standalone sí posee src/tools/mesh-topology-audit.ts, registrado en src/tools/index.ts; su handler compilado dist/src/tools/mesh-topology-audit.js funcionó offline con archivos guardados. V02 auditada con 13612 vértices base, 45792 evaluados, 0 no manifold/degeneradas/candidatos BVH en ambas. Traza de prueba mssr-20261125015545-0e0c9b6a-bae.
- No es fallo de Blender ni del algoritmo. No se probó aún un adapter del auditor.

## Reproducción y criterio de cierre
1. Inspeccionar catálogo real del proveedor standalone, sus contratos read-only/acción y código del proxy actual; confirmar runtime/source por separado.
2. Diseñar exposición con delegación a handlers canónicos (por ejemplo, extender adapters explícitos o un catálogo/invocación de proveedor con política de allowlist y clasificación, como Bambu). No copiar algoritmos ni habilitar ejecución arbitraria. Priorizar topology audit, region review y working scene gate; respetar diferencias entre auditorías, escritura de evidencia y captura.
3. Validar rutas absolutas input bajo política read, output bajo write, no sobrescribir por defecto, exact target, SHA y no interacción live para auditorías offline. Mantener clasificación de herramientas y trazabilidad MSSR; validar schema y resultados antes de exportar al host.
4. Tests positivos (archivo válido, receipt), negativos (path denegado, schema inválido, proveedor ausente, overwrite) y paridad con handler standalone. npm run check/build y tests de contrato/HTTP aislado. Sin reinicio hasta candidato verificado y ventana coordinada.
5. Verificar /readyz, tools/list runtime, bridge_tool_schema y wrapper de consulta según contrato; comparar catálogo observable Web. Si el host queda cacheado, distinguirlo del runtime; no afirmar tool directa antes de confirmarla en Web.
6. Prueba V02 (fixture local del proyecto AURO, solo lectura): D:\Dev\Auro-3D\productos\auro-home\canasto-air\modelado\ah03-canasto-air-v02-qa.blend SHA256 98c3b4123345fc2fe163752d259392df88da867e8aaa596f38b4bbfd43f2c9e6, mesh AH03_AIR_V01 (identidad conservada). Reproducir con handler standalone y con proxy nuevo. No modificar el fixture ni el Blender interactivo.

Trace de handoff: mssr-20261125015615-00dabc22-019. No cambios al código, no restart, no commit/push.
