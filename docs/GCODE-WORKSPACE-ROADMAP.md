# G-Code Workspace — roadmap canónico
Actualizado: 2026-12-04 (local). Responsable del visor y del transporte: bridge-mcp. Responsable del parser, metadatos, inspección y exportación: bambu-studio-mcp.

## Estado y alcance
G01 (MVP de inspección de trayectorias) cerrado en alcance: V3 activo localmente, Bridge 0.6.209, Bambu provider 0.18.0 con 115 herramientas, sourceChanged=false. El usuario confirmó que el visor V3 se ve bastante bien después de actualizar el conector. Esto acredita aceptación visual inicial, no aprobación de impresión ni validación exhaustiva de todos los controles en el host. El estado de release mutable pertenece a .mssr/PROJECT_STATE.md; evidencia y antecedentes en HANDOFF-GCODE-WORKSPACE-G01-20261203.md. Publicación formal Git pendiente.

## Entregas y criterios de aceptación
| Fase | Estado | Entregable y puerta de aceptación |
|---|---|---|
| G01 | Cerrada, alcance MVP | Canvas/cámara reutilizados de Blender, navegación, selector de alturas, selección y comentario, snapshots SHA-pinned. |
| G01-B/C | Cerradas localmente | Exportación canónica Bambu, recurso MCP, pruebas de transporte y apertura nativa. |
| G01-D | Cerrada localmente | SVG, XYZ, inspector/leyenda bajo demanda, fullscreen y 360px; V1 preservada. |
| G01-E | Cerrada localmente | V3 colores lógicos declarados, anchos y bordes, torre/FLUSH diferenciados, placa y escala, fuente/línea; V1/V2 preservadas. |
| G02-A | Siguiente, P0 | Contrato ordenado de movimientos, ID estable por evento y línea, estado modal, Z nominal vs físico, viajes/retracciones y eventos no espaciales. Reutilizar parser e inspectores de Bambu y experiencia Rust-3D. Fixtures de arcos, scarf, cambio de herramienta, FLUSH, startup y condicionales. |
| G02-B | Pendiente, P0 | Reproducción determinista del cabezal, play/pause, paso anterior/siguiente, velocidad y scrubber; viajes diferenciados y eventos sin XY como marcadores. Verificar orden y posición contra fuente. No simular firmware desconocido. |
| G02-C | Pendiente, P0 | Captura/auditoría reproducible: estado de cámara, altura/ventana, filtros, snapshot SHA, dimensiones; capturas superior/lateral/isométrica y ROI con evidencia PNG; integración Preview IMG. Evitar captura del escritorio o mover mouse. |
| G03 | Pendiente, P1 | Colores por velocidad programada, caudal, ancho y altura; unidades/leyenda y estadísticas, dato desconocido explícito. Contrastar con F/E y metadatos del proveedor, no confundir programa con telemetría. |
| G04 | Pendiente, P1 | A/B sincronizado por cámara, ROI, altura física/nominal y fuente; diferencias de cobertura, purga, tiempos estimados y trayectorias; incompatibilidades explícitas; reutilizar comparadores existentes. |
| G05 | Pendiente, P1 | Capas de diagnóstico con inspectores existentes: discontinuidad, puentes, holgura, cruces, sobreextrusión sospechada, zonas de interés y evidencia por línea. No declarar defectos físicos sin evidencia. |
| G06 | Pendiente, P2 | Propuestas de cambios y re-slice QA en copias SHA-pinned, comparar ajustes efectivos, no mutar presets ni lanzar impresión. |
| G07 | Pendiente, P2 | Comparar evidencia fotográfica del resultado real con ROI y capas; registrar identidad del trabajo, material y límites de correlación. |
| G08 | Pendiente, P2 | Historial de auditorías, variantes, aprobaciones y hallazgos vinculados a fuentes/sha; almacenamiento y recuperación versionados. |

## Trabajo transversal antes de ampliar el volumen de datos
- Rendimiento: G01 limita 50k segmentos y 4 MiB; no aumentar a ciegas. Diseñar índice/ventanas por capa nominal, preservando Z físico y estado modal; probar laminados grandes, memoria y FPS. Usar presupuesto explícito, sin muestreo silencioso.
- Pulido: contornos adaptativos sin borrar líneas cercanas, encuadre de pieza/torre/placa, filtros y leyenda compacta, acceso táctil/teclado. Mejoras solo después de observar evidencia visual real.
- Fidelidad: los colores de archivo no son mapeo físico AMS; el ancho de línea anotado no es una simulación de deposición. No dibujar FLUSH estacionario como trayectoria. Los tiempos de reproducción inicial son programados/estimados, no duración física.
- Reutilización: Blender B9.3 congelado; extraer componentes verificables sin modificar recursos históricos. Rust-3D aporta patrones de render, no una segunda autoridad de parsing.
- Capturas: las PNG offscreen son diagnósticos del recurso probado; distinguirlas de una captura del host ChatGPT. No convertir una prueba aislada en aceptación nativa.
- Release: reconciliar cambios concurrentes, full suite, changelog, catálogo y paridad de recursos, publicar formalmente cuando corresponda. No reiniciar por cambios de documentación.

## Referencias
- [Handoff y pruebas](HANDOFF-GCODE-WORKSPACE-G01-20261203.md)
- [Estado durable](../.mssr/knowledge/state/bridge-gcode-workspace-g01b.md)
- [Changelog 0.6.209](../changelogs/0.6.209.md)
- Bambu: D:/Dev/bambu-studio-mcp/docs/ROADMAP-SISTEMA-DE-IMPRESION-AURO.md
- Rust-3D: D:/Dev/Rust-3D (view.rs, view3d.rs, main.rs, parser y capturas).
