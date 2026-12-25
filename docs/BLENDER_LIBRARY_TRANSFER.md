# Archivos Blender desde ChatGPT a MauroPrime

`asset_import_files` es el descargador genérico y no ejecuta, abre ni desempaqueta el archivo. No usar el importador de imágenes para .blend.
- Pasar el archivo autorizado como archivo de primer nivel; no copiar ni guardar URLs firmadas.
- Usar destino nuevo bajo el proyecto y fijar tamaño y SHA-256 del artefacto. Verificar otra vez con `binary_file_info` antes de abrirlo en Blender.
- Los nombres HTTPS admitidos de fábrica son exactos (`files.oaiusercontent.com`, `sdmntprbrazilsouth.oaiusercontent.com`, `sdmntprcentralus.oaiusercontent.com`, `sdmntpreastus3.oaiusercontent.com`, `sdmntpritalynorth.oaiusercontent.com`). Cada uno de los tres últimos sólo admite capacidad firmada de lectura vigente y exige tamaño y SHA-256 esperados. Un valor explícito de `BRIDGE_ASSET_FILE_HOSTS` sigue reemplazando esa lista y puede requerir revisión separada. No usar comodines para remediar un fallo de entrega.
- Se conserva validación DNS/IP, fijación del DNS al conectar, TLS, rechazo de redirecciones, staging atómico y prohibición de sobrescritura.
- Si el destino no se creó, conservar el original en Biblioteca y ofrecer descarga directa desde ChatGPT; no abrir un archivo de nombre parecido ni reconfigurar el runtime en caliente.
- Pruebas aisladas: `$env:BRIDGE_ASSET_TEST_SOURCE='1'; node --import tsx scripts/test-asset-file-import.mjs`. Esto no reconstruye dist ni reinicia Bridge.
