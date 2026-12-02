# Handoff Bridge — transferencia binaria a ChatGPT Web

## Handoff 2026-11-15 — binarios de MauroPrime a ChatGPT Web

**Dueño:** Bridge (transporte y contrato del conector). Coordinación: `D:\Dev\mssr\.mssr\knowledge\operations\mssr-route-binary-outbound-web-20261115.md`. Estado: pendiente de implementación/verificación de materialización nativa.

**Incidente:** recuperando el MP4 de Boca, el chat anterior leyó varios fragmentos Base64 y luego alcanzó el límite de conversación. El orden es observable en las capturas, la causa exacta no está confirmada. El MP4 ya guardado pudo recuperarse por Library sin reenviar bytes al modelo; coincide con el original y decodifica completo. Referencia de reproducción privada: `D:\Dev\Auro-3D\pedidos\boca\referencias\video-boca-original-2026-11-07.mp4`, 4.396.907 bytes, SHA-256 `a3ba18a1db0aa38e706be132470be1d767bee0ab763abc37f2883963c8254b3e`.

**Probado en el conector Web:** `binary_file_attach(mode=link)` falla por sesión stateless. `mode=embedded` devuelve el recurso MCP válido y metadata con hash; falta probar el tramo recurso → archivo de workspace o handle nativo → Library. `mode=both` cae a embebido en el endpoint moderno según `docs/MCP_BINARY_AND_IMAGE_TRANSPORT.md`. La guía existente `mauroprime-bridge-collaboration` ya es dueña del flujo.

**Implementación y prueba:** usar un MP4 sintético de ~4,4 MB. El adjunto de `src/tools/binary-file-tools.ts` cabe en 8 MiB por defecto y codifica `resource.blob` en Base64 de protocolo. `openai/fileParams` sólo sirve para entrada. Probar si el widget admite carga de MP4.

1. Reutilizar una capacidad nativa si el host ya materializa el recurso en el workspace o entrega un identificador de archivo descargable. Si falta, implementar la ruta autenticada en el conector o escalar a su dueño. El resultado visible al modelo debe tener sólo referencia y metadata acotada. Si el host es incompatible, conservar la ruta local e informar el bloqueo sin recurrir a trozos Base64 en la conversación.
2. Verificar de punta a punta la descarga o materialización por tamaño y SHA-256 con el MP4 sintético. Cubrir también enlace en sesión stateless, archivo mayor al límite y hash incorrecto. Documentar el transporte y pasar a MSSR el contrato y los casos positivo/negativo.
3. **Despliegue:** sólo si cambia el runtime: revisar checkout canónico, build y rollback; pasar check/build/HTTP-handshake; solicitar reinicio HTTP por watchdog, verificar ack, nuevo PID/boot, `/status`, ambos `/readyz`, reconexión Web y repetir MP4 sintético. Si sólo cambia documentación o el host bloquea, registrar y conservar servicio.
