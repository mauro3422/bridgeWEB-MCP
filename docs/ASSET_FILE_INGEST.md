# Bridge: importación de archivos de ChatGPT

## Propósito

`asset_import_files` copia archivos adjuntos/autorizados por ChatGPT al equipo MauroPrime con sus bytes originales. Cubre imágenes, audio, video, documentos, archivos comprimidos, `.blend` y otros bytes. No interpreta, descomprime, ejecuta ni instala el contenido. Para flujos de imagen con validación visual y preparación Blender, sigue existiendo `image_asset_import_files` y el pipeline de referencias.

## Prioridad de herramientas y biblioteca canónica (probado 2026-10-09)

**Destino por defecto para recursos reutilizables:** `D:\ChatGPT\Biblioteca`, organizado por formato y tema; detalles en `D:\ChatGPT\AGENTS.md` y `D:\ChatGPT\Biblioteca\README.md`. Los proyectos pueden recibir copias verificadas; no mover ni borrar originales. Guardar trazabilidad (nombre, tipo, origen, bytes y SHA-256) en `manifiestos`.

- **Imagen generada/editada o adjunta → `image_asset_import_files` PRIMERO**, con `files` top-level y `targets` locales. Conserva bytes, valida firma/MIME/dimensiones.
- **Audio, video, ZIP, PDF, documentos, modelos u otros → `asset_import_files`**, solamente si la URL temporal HTTPS suministrada por ChatGPT supera su política de host permitido; no ampliar indiscriminadamente la allowlist.
- **PC → ChatGPT:** `image_file_attach` para inspección visual, `binary_file_attach` para recursos arbitrarios.
- **Archivos ya en el PC:** `D:\ChatGPT\tools\import_local_asset.py` copia sin sobrescribir por SHA-256 hacia la Biblioteca; nunca mover ni recodificar.
- **Postflight de cualquiera de estas vías:** `binary_file_info` sobre cada destino final, comparar bytes/MIME/SHA-256 y escribir un manifiesto; `saved` sin readback NO alcanza.

**Fallo y recuperación reales:** la llamada a `asset_import_files` con dos imágenes ImageGen autorizadas devolvió `[unsafe-url] Download hostname not allowlisted` sin crear archivos. Sin relajar controles SSRF se reintentó mediante **`image_asset_import_files`**, que sí transfirió los dos PNG originales a `D:\Dev\blender-mcp\practice\references\mano_20261008` (anatomía 1.955.933 bytes, SHA-256 `6349a39f46d1348bc3843228984cfd77061f6353e37f12ca682bff751d3a8dee`; maqueta 1.921.099 bytes, SHA-256 `243a0b499496fb6eaf2e10fd35a42c45afd5a671288321fa66ced02bb40f27fa`). Ambas fuentes se copiaron intactas también a `D:\ChatGPT\Biblioteca\imagenes\referencias\blender\mano_20261009` y tienen manifiesto. Ese resultado NO implica que haya una nueva mano 3D aceptada.

Si falla el dominio con otro tipo de archivo, registrar el hostname sin los tokens de la URL, mantener `transfer-blocked` y revisar seguridad por separado. No inventar URL, usar Drive como bypass ni introducir Base64 de archivos autorizados en Blender.

## Actualización comprobada en ChatGPT Web — 2026-11-12
- En la exposición del conector vista desde ChatGPT, `files:string[]` enviado como IDs a la tool dedicada produjo `invalid_type expected object`. El wrapper `bridge_tool_action` SÍ soporta archivo autorizado en **`files` top-level** si el host transforma el valor; nunca mezclarlo con `arguments.files`.
- Para archivos de Biblioteca que no se transformen como IDs: usar primero la herramienta **Files.materialize** en el entorno ChatGPT (obtiene bytes autorizados sin recodificación), y pasar al wrapper la ruta materializada en su parámetro superior `files`, dejando `arguments.targets` con rutas de Windows. El host entrega `OpenAIFile` con URL temporal válida, sin que el agente la invente. Ejemplo real validado: importación inicial de 6 PNG originales, baseline PNG y recorte a `impresion-3d-lab`; tras corregir propiedad, originals canónicos en `D:\Dev\Auro-3D\compras\flexi\evidencias\2026-11-11` y baseline/recorte hash-verificados en `D:\Dev\Auro-3D\marketing\fotoproductos\compra-flexi-2026-11-11`. El laboratorio es educativo; ver `docs/HANDOFF-IMAGE-ASSET-IMPORT-2026-11-12.md` y RFC MSSR cross-repo.
- Otro fallo reproducido: ImageGen puede declarar `application/octet-stream` para un PNG legítimo. Fuente corregida en `src/tools/image-tools.ts` para tratar únicamente ese MIME **genérico** como no afirmativo, conservando firma/extensión/dimensiones y rechazo de MIME explícito contradictorio. Tests nuevos `scripts/test-image-file-import.mjs`: genérico aceptado, JPEG explícito incorrecto rechazado. `npm run check`, `npm run build`, `npm run test:image-file-import` y `npm run test:mcp-dual-era` pasaron; **no se reinició el runtime HTTP**. El workaround por ruta autorizada fue suficiente para transferir los archivos.

## Contrato MCP

La tool recibe `files` como parámetro superior declarado en `_meta["openai/fileParams"]`. Cada elemento requiere `download_url` y `file_id`; `mime_type` y `file_name` son opcionales. `targets` debe tener un destino por archivo y puede declarar `expectedSha256` / `expectedBytes`. `manifestPath` es opcional. `overwrite` se mantiene por compatibilidad de schema, pero `true` se rechaza: la importación nunca reemplaza destinos existentes.

OpenAI define que el host inyecta este objeto autorizado y que la metadata lista el nombre del parámetro superior; no se acepta un `file_id` aislado ni una ruta del sandbox del cliente.

## Protección de datos y límites

- Sólo HTTPS en puerto estándar, sin credenciales en URL, con host incluido en `BRIDGE_ASSET_FILE_HOSTS` (por defecto los nombres exactos `files.oaiusercontent.com`, `sdmntprbrazilsouth.oaiusercontent.com`, `sdmntprcentralus.oaiusercontent.com`, `sdmntpreastus3.oaiusercontent.com` y `sdmntpritalynorth.oaiusercontent.com`; un override explícito sigue reemplazando el conjunto). Resuelve el host una vez, rechaza el lote completo si alguna respuesta es privada/especial y fija la conexión a las direcciones públicas verificadas; no vuelve a resolver durante el connect, preserva el hostname para `Host`/SNI/certificado y no sigue redirecciones. Solicita `identity` y rechaza respuestas con `Content-Encoding` para no guardar bytes transformados como el archivo original. Esto cierra la ventana de DNS rebinding entre validación y descarga.
- Central US, East US 3 e Italy North exigen la misma capacidad firmada de lectura vigente (la valida el origen), el tamaño positivo y SHA-256 esperados. El hotfix C añadió sólo East US 3, D añadió sólo Italy North; no se reescribe ni registra la URL, no se admite wildcard nuevo ni redirección. El override de operador sigue reemplazando el conjunto.
- Perfil optativo `intake: {profile:"owner-verified-v1",ownerRoot:"<raíz autorizada>"}`: exige manifest y hash/tamaño de cada destino, paths del owner permitidos, escritura exclusiva y recibo schemaVersion 2 con readback. Los 3MF/G-code se clasifican QA sin impresión. La ruta legacy no requiere opt-in, mantiene recibo schemaVersion 1 y límites anteriores.
- Limita cada archivo a 512 MiB, cada lote a 1 GiB y cada lote a ocho archivos. Aplica el presupuesto del lote mientras transmite y rechaza de antemano presupuestos declarados que ya excedan el máximo.
- Descarga por streaming a un temporal exclusivo junto al destino, calcula SHA-256 y MIME por firma, compara hash/tamaño declarados y confirma cada destino con hard link sin reemplazo. Ante fallo limpia temporales y destinos creados por ese lote.
- `resolveToolPath(access=write)` aplica la política de rutas del Bridge. La tool se anuncia como escritura destructiva y de mundo externo; la llamada requiere la decisión/confirmación normal del host.
- El manifiesto contiene ruta, tamaño, hash, MIME detectado, `file_id` y nombre de origen, pero nunca `download_url`.

Guardar un binario no equivale a instalar o ejecutar software. Los archivos comprimidos tampoco se extraen automáticamente.

## Verificación

`npm run check`, `npm run build`, `npm run test:asset-file-import`, `npm run test:mcp-dual-era` y `npm run docs:tools:check` cubren compilación, bytes exactos PNG/WAV/MP4, manifiesto, hash y MIME, protección de rutas, URLs inseguras, redirecciones, exceso de tamaño, presupuesto de lote, no sobrescritura, rollback completo y publicación del schema en HTTP `tools/list`.

## Estado de adopción

**Readback histórico 2026-10-09:** Bridge 0.6.162 / MSSR 0.2.110 expuso 187 tools, incluidas ambas herramientas de importación. Esa evidencia corresponde a esa versión; no describe el runtime actual.

**Readback histórico 2026-10-11 (después del reinicio controlado):** Bridge 0.6.172 / MSSR 0.2.127 está publicado desde el source commit `391a1bb` y activo en `BridgeCodeRoot=D:\Dev\bridge-mcp-mssr-0.2.112-query-variants`. El runtime reportó boot `c7d652a8-88c7-42b2-87e0-76bde8b33dcf`, PID 23888, 189 tools y catálogo `fe34a30b4af0975a`; Bridge y túnel quedaron `ready`. Los schemas consultados en el runtime vivo confirman `files` como parámetro superior para ambas herramientas de importación. La solicitud de restart quedó reconocida (`efec831c-9119-4c19-aaab-c4ef0e555687`, watchdog PID 25000); el túnel no registró nuevos 502/no-status desde la línea base posterior al reinicio.

El catálogo observable de esta conversación expone `asset_import_files`, `image_asset_import_files` y `bridge_request_restart`; sus schemas tienen `files` como parámetro superior en las dos herramientas de importación. `bridge_connector_catalog_compare` reconoció las tres herramientas contra el runtime (3/3). Esto sólo certifica la sesión/conector observado: en otra conversación hay que comprobar el schema de esa sesión. La transferencia real de las dos imágenes con hashes en disco sigue siendo la prueba de bytes; ver una tool en el catálogo no equivale a una transferencia nueva.

Para recuperar exposición directa, refrescar/reconectar el plugin o abrir una conversación con catálogo actualizado; observar primero `ALL_TOOLS`/catálogo real y después `bridge_tool_schema` y `bridge_connector_catalog_compare`. **No solicitar restart de Bridge por este problema**: el servidor ya está correcto. Si el host aún no expone archivos como fileParams, dejar `awaiting-file-parameter-exposure`, mantener las imágenes originales en Biblioteca y documentar el bloqueo.

**La transferencia real de ambas imágenes ImageGen SÍ se completó**: `binary_file_info` verificó tamaños y SHA-256 en `D:\Dev\blender-mcp\practice\references\mano_20261008`, y los originales también se guardaron sin cambios en `D:\ChatGPT\Biblioteca\imagenes\referencias\blender\mano_20261009`. Quedan por completar la autorización del modelo 3D, el empacado de imágenes fuente en una escena nueva y la revisión del viewport real de Blender.

**Readback 2026-12-23, hotfix C activo:** Bridge 0.6.217 HTTP PID15432, boot `75a6b596-49b2-4752-bce4-98d0ad99fd7b`, catálogo 270 con fileParams y opt-in owner. ACK `f3f33d3e-9635-4b73-9cc6-3b1175f1d22c`, mismo túnel/editor. C local `00d449fd` (sin push). QA aislada strict/legacy/HTTP y regresión durable 25/25. V07 3MF real Library→Windows 465510 B SHA `feae237614f7648a65d8881fee8a73f3f75c052a03e8b0fb8a840f8e6a0b1744` y manifest schemaVersion 1 verificado; región del host de ese canario no reportada. No inferir opt-in vivo ni East US 3 observado en el canario.
Roadmap: próxima transferencia útil con owner opt-in debe exigir manifest schemaVersion 2 y lectura exacta; no duplicar canario legacy aprobado. Recibos, rollback y runbook en `.bridge-evidence/owner-intake-eastus3-candidate-20261223/RELEASE-CLOSE-EASTUS3-R3-20261223.md`.

**Readback 2026-12-24, hotfix D activo:** Italy North exacto observado por fileParams autorizado, SHA/tamaño y SAS intactos. TSC aislado, 33/33 fixture y legacy/HTTP dual-era 270/270 (TEMP corregido fuera root), rollback 5/5. ACK HTTP-only 6c9cc4ed-4f81-4e67-85bc-773d60f2f9ea; boot 9fc74b0e-0c08-4615-9451-0d02d4ce50ca, PID2920, túnel sin cambio. Dist SHA 630857e4d34e146ca3b270778043778f2a43641c837de566ea31572931036ce8, backup C 51d969edc918ecc13fd24dc3509151cd8c561241862544239195e9350a698c63. Recibos: .bridge-evidence/owner-intake-italynorth-candidate-20261224/. Canario P051 reinyectó North Central US y falló antes de GET (my255kzs-rjhhyeur); Italy no tuvo descarga real confirmada. North Central US sigue bloqueado, requiere revisión explícita. No wildcard, sin push.
