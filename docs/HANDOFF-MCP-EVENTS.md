# Continuidad de tareas en Bridge y MSSR

Revisión del 21 de diciembre de 2026. Diseño pendiente de implementación. No hay suscripción, entrega ni reactivación verificada en esta cuenta.

## Evidencia local

- Un aviso de inactividad llegó al ejecutar Git en la traza MSSR mssr-20261221200406-2b3bf91d-6de. Su llegada dependió de otra llamada. El aviso no determina si la tarea terminó.
- El manifiesto declara SDK ^1.30.0. Instalados SDK 1.32.2, core y server 2.4.0 y node 2.1.2. La búsqueda literal de events/subscribe en src y distribuciones JS/TS no encontró un manejador. Confirmar en una instancia aislada por negociación de capacidades.
- Para la primera prueba usar la finalización observable de un trabajo de prueba con identificador propio. Evitar inferirla del tiempo de silencio. MSSR evalúa la evidencia. Bridge controla la entrega. Sala conserva los acuses.

## Prueba de aceptación Web

1. Verificar elegibilidad de la conversación en la nube y permisos del espacio. Anunciar events mediante initialize o server/discover según el protocolo. Verificar events/list y el filtro por trabajo.
2. Solicitar seguimiento de un único trabajo. Exigir events/subscribe real del cliente y comprobar el callback HTTPS antes de persistir. Restringir destino y redirecciones. Proteger secreto y URL, sin guardarlos en trazas.
3. Terminar el trabajo luego de cerrar el turno. Conservar ID de evento y renovar firma en reintentos transitorios con límite. No reintentar 410 o 413. Validar que el chat responda una vez con el ID esperado sin otro mensaje humano. Un 2xx solo acredita transporte.
4. Repetir con duplicados, filtro ajeno, reinicio, vencimiento y events/unsubscribe. Comprobar que no hay acciones adicionales ni entregas posteriores a la baja.

## Prueba independiente en Codex

Evaluar Stop con una tarea autorizada aún pendiente, proceso ya finalizado y evidencia verificable. Limitar a una continuación por turno y respetar stop_hook_active, cancelación y bloqueos. Un hook interviene en el ciclo de vida del host. Probar por separado el inicio desde reposo. Una skill puede guiar la revisión al arrancar.

[Eventos MCP](https://developers.openai.com/plugins/build/mcp-events) · [Hooks](https://developers.openai.com/codex/hooks/)

## 2026-12-21 isolated contract checks

Live localhost MCP 2026-07-28 server/discover returned tools/resources/logging only. events/list returned HTTP 404, JSON-RPC -32601. Client eligibility remains unknown.

- [x] node scripts/test-mcp-events.mjs (in-memory receiver, synthetic signing key, exact test destination, single job, no network).
- [x] node scripts/test-codex-stop-continuity.mjs (policy simulation only, no installed hook).
- [ ] Bind authenticated owner and authoritative terminal receipts. Use durable atomic claims across processes. Replace fixture's single attempt with a persistent outbox and bounded retries. Validate actual Standard Webhooks interoperability before enabling callbacks.
- [ ] Exercise isolated HTTP negotiation and a real subscribed chat. Validate cancellation before first delivery, expiry and restart. Install no global hooks by default.

## Bridge receipt to local HTTP, 2026-12-21

PASS term_1797891105357_21 observed job term_1797891103805_20. Actual receipt write fired fs.watch, one signed HTTP 204 delivery, SQLite reopen before and after delivery, foreign trace ignored. No scheduled trigger. Test receiver and temporary DB removed on exit.

Reproduce with a fresh work_begin job waiting on stdin in the Bridge repo. Run node scripts/test-bridge-receipt-http.mjs JOB_ID TRACE_ID in a second work_begin under the same trace and metrics directory. After ARMED, finish the first job with terminal_write. Expect exit 0 in both. No commands or output in the event.
Local integration only. No production subscription endpoint. Before rollout add authenticated principal binding, challenge and verified HTTPS transport, durable secret storage, missed-watch reconciliation, crash recovery for sending, cancellation in flight and bounded retries. Do not advertise events until available.

Subscription module candidate: npm run build then node scripts/test-mcp-subscriptions.mjs. Callback is injected in tests. Before registering in HTTP require authenticated job ownership, stable external key, verified public HTTPS transport, queue binding and capability rescan. No live callback yet.

[Roadmap actualizado](ROADMAP-MCP-EVENTS.md). Vigencia, rotacion y baja concurrente verificadas en un proceso. Siguiente paso: identidad del transporte y propiedad de recibos.

## 2026-12-21 — seguimiento por capacidad explícita (candidato inactivo)

El servidor local utiliza Secure MCP Tunnel sin principal de usuario autenticado. Nunca considerar `openai/session`, el texto `owner` ni un `job_id` como autorización. En modo privado el operador puede solicitar `watchCompletion:true` al **crear un trabajo nuevo**; Bridge guarda solo SHA-256 de una capacidad aleatoria de 256 bits en `data/work-follow-grants.sqlite` (o `BRIDGE_MCP_METRICS_DIR`), unida al recibo persistente de ese trabajo (id, traceId, startedAt). El secreto se entrega una vez en el resultado de lanzamiento y no en el recibo, la base ni el evento emitido. Vence en una hora; `work_follow_revoke` revoca sin parar el trabajo. No se admite recuperar permisos para trabajos antiguos ni reemitir permisos revocados. La prueba se revalida en `eventRequest` durante subscribe y unsubscribe y después del desafío antes de guardar.

Validaciones: `npm run build`; `npm run check`; `node scripts/test-work-follow-grants.mjs` con `work_begin` real; `node scripts/test-mcp-subscriptions.mjs` con desafío firmado, renovación, revocación, expiración y reinicio. Es autorización **solo para aviso**, no comando ni control remoto. No hay todavía `EventHost` activo, HTTPS de recepción, publicador ni activación de catálogo: la prueba visible desde un chat terminado sigue pendiente. Antes de activar, derivar el ámbito del suscriptor de un grant verificado, revalidarlo inmediatamente antes de cada envío y evitar imprimirlo en trazas. Instalar un único despachador/reconciliador durable con cancelación y reintentos limitados.

## 2026-12-21 — transporte HTTPS y adaptador personal (candidato aislado)

`src/validated-webhook-transport.ts` resuelve y valida cada dirección antes del POST; rechaza IP privadas, especiales, mixtas, puertos y destinos no HTTPS; fija IP en lookup para evitar DNS rebinding, preserva hostname para SNI/verificación TLS, no sigue redirecciones ni usa agente/proxy, acota tiempo a 10 s y bytes a 256 KiB/4 KiB. `src/mcp-event-host.ts` conecta almacén cifrado, lista exacta de orígenes permitidos, comprobación del grant revocable y desafío firmado. La identidad del suscriptor personal es un hash del grant de seguimiento, no una etiqueta del cliente. Pruebas aisladas: `scripts/test-validated-webhook-transport.mjs` y `scripts/test-mcp-personal-host.mjs`, ambas PASS. El HTTPS de prueba usa transporte simulado: **no se afirma handshake TLS real**.

Próxima puerta: implementación de cola persistente y reconciliación de recibos por suscripción, revalidar grants justo antes de enviar, reintentar con límite, recuperar cancelaciones y después integrar eventos/list/subscribe/unsubscribe en la negociación HTTP (apagado por defecto). No hay callback ChatGPT real ni reactivación de conversación todavía; no reiniciar el servicio actual.

## 0.6.218 candidate
Next test isolated HTTP discovery before enabling delivery.

Personal event host dispatch() scans up to 64 subscriptions and claims up to 16 events per call. It checks completion, grant and destination, signs a minimal event and retries with stable ID. Verified with injected transport only. No live HTTP worker. Regional intake through Italy North merged with Central US regression and Blender guide.

## 0.6.219 HTTP
Default off. With BRIDGE_MCP_EVENTS_ENABLED unset, .runtime/events-discovery.enabled under the runtime working directory allows catalog discovery only. Read /status limits.events to distinguish lists, subscription attempts and the untrusted origin observed after job proof. Never automatically approve that origin. Remove marker and restart HTTP to revert. No tunnel restart required.

Full delivery requires BRIDGE_MCP_EVENTS_ENABLED=1, BRIDGE_MCP_EVENTS_KEY_FILE (absolute, private, backed up 32 random binary bytes outside the repository), BRIDGE_MCP_EVENTS_ORIGINS (comma-separated independently verified exact HTTPS origins) and a writable metrics directory. One writer. HTTP polls every five seconds. Keep the same key across restarts. Never commit credentials. A challenge must pass before subscription. Re-scan plugin, request a monitored work_begin with watchCompletion=true, check events/subscribe and actual post-turn response. Do not share the grant in chat.

Run node scripts/test-bridge-http-isolated.mjs separately without flags, with --discovery and with --events. Last mode uses a test-only child preload for simulated DNS and HTTPS. The job, HTTP RPC, queue and polling are real. No external delivery proof.

## 0.6.220 Windows
With ENABLED unset, %LOCALAPPDATA%/MauroPrime/bridge-events/root.txt must exactly match process.cwd() and store.key in the same private directory must hold 32 binary bytes. Restrict to https://connectors.api.openai.com observed through native subscription. Remove root.txt and restart HTTP to revert, preserve key. Explicit BRIDGE_MCP_EVENTS_ENABLED overrides local mode. Counters reset at process start. Never copy grant or callback into logs.
