# Continuidad por eventos · Bridge, MSSR y Codex

Actualización del 21 de diciembre de 2026. [Evidencia histórica](HANDOFF-MCP-EVENTS.md) · [Contrato de OpenAI](https://developers.openai.com/plugins/build/mcp-events) · [Hooks](https://developers.openai.com/codex/hooks/)

**Objetivo verificable.** Mauro pide observar un trabajo concreto. El turno termina. El proceso finaliza después. ChatGPT responde una sola vez en el chat suscrito, sin mensaje humano ni tarea programada. El primer piloto solo informa el resultado. Continuar acciones requiere un alcance previamente autorizado.

## 0. Línea de base

- [x] Bridge 0.6.217 y MSSR 0.2.163 publicados. Mantener el paquete fijado.
- [x] El servidor activo no anunció eventos y events/list dio -32601 en la prueba inicial.
- [x] Recibo real de work_begin → cambio en disco → POST firmado local → 204, una entrega. Commit a2b12b8.
- [x] Contrato aislado y almacén SQLite cifrado en 7a87734. El receptor de verificación está inyectado. Falta conectar los componentes.

## 1. Contrato y almacenamiento · Bridge

- [x] Aplicar ttlMs, vencimiento, renovación estable y rotación breve de firmas. Probar cambio de clave, persistencia, límite temporal y baja con npm run build y node scripts/test-mcp-subscriptions.mjs.
- [x] Prueba en un proceso con dos renovaciones y baja durante el desafio. PASS term_1797892212047_40. Vigencia hasta 1 hora, ventana de firma doble de 60 segundos.
- [ ] Definir un único escritor o bloqueo transaccional entre procesos. Probar altas simultáneas, baja durante verificación y renovación sin resucitar una baja.
- [ ] Guardar la clave maestra en almacén seguro del host, separada de SQLite. Verificar reapertura, rotación, limpieza de vencidas y fallo cerrado si falta la clave.
- [x] Para el modo privado de un solo operador, implementar un grant de seguimiento por trabajo nuevo, emitido únicamente con `watchCompletion:true`; guardar SHA-256 (nunca el secreto), vincular recibo id/traceId/startedAt, vencer en 1 hora, revocar con token y rechazar replay. `work_begin`/`terminal_start`, `work_follow_revoke` y `eventRequest` exigen la prueba. Test de proceso real + suscripciones aisladas PASS.
- [ ] Resolver propietario autenticado para instalaciones multiusuario: el túnel local no añade principal por usuario. Para el modo personal, la posesión del token aleatorio solo autoriza recibir el resultado de ese trabajo, **no** identidad humana ni control de procesos. Aislar o asociar el destinatario mediante hash del grant; verificar antes del POST y después de cada reinicio. Rechazar metadatos falsificados. `openai/session` solo correlaciona.
- [ ] Comprobar rotación de claves maestras de los datos de suscripción y expiración/limpieza de grants antiguos con límites de almacenamiento.

## 2. Transporte y entrega · depende de 1

- [x] Implementar `src/validated-webhook-transport.ts` (HTTPS directo, DNS público en cada solicitud, IP fijada en `lookup`, SNI/TLS del hostname original, puertos restringidos, sin proxy, sin seguimiento de redirecciones, timeout 10 s, request 256 KiB y respuesta 4 KiB). Prueba aislada `scripts/test-validated-webhook-transport.mjs`: IPv4/IPv6, redes privadas/documentación/mixtas, bypass por puerto/credenciales, DNS pin y simulación de respuesta 302. PASS. **Sin handshake TLS real hacia callback de ChatGPT.**
- [x] Crear `src/mcp-event-host.ts`: adaptador personal que integra almacén cifrado, validación por grant del recibo, allowlist explícita de orígenes y transporte HTTPS validado. El propietario persistido es `follow-<SHA256(grant)>`, no metadata `openai/session` ni etiqueta del solicitante. Prueba `scripts/test-mcp-personal-host.mjs` PASS con desafío firmado, persistencia y revocación. Aún no registrado en servidor HTTP.
- [ ] Prueba real controlada de TLS, IPv4/IPv6 y DNS cambiante contra callback elegible autorizado; revisar no inclusión de URLs, firmas, secretos o argumentos en logs y reportes.
- [ ] Verificación de desafío firmado único, con caducidad, caché breve por propietario y URL, timeout y error -32015. Contrastar firmas con Standard Webhooks independiente.
- [ ] Unir suscripción y recibo terminal mediante cola durable. Recuperar cambios de archivo perdidos al arrancar. Identidad estable por suscripción y ejecución. Revalidar permisos y vigencia antes de cada envío.
- [ ] Probar caída antes y después del POST, duplicados, desorden y baja en vuelo. Reintentos limitados con espera creciente, mismo eventId y firma nueva. Terminar ante 410 y 413. Un 2xx acredita transporte.

## 3. Publicación del servidor · depende de 2

- [ ] Añadir interruptor apagado por defecto. Registrar events/list, events/subscribe y events/unsubscribe fuera del catálogo de tools. Anunciar events en initialize y server/discover solo cuando estén disponibles las tres operaciones y la entrega.
- [ ] Probar ambos protocolos en puerto aislado, incluido catálogo previo con interruptor apagado. Verificar compatibilidad del túnel de Mauro. Ejecutar npm run check, npm run build, npm run test:regressions y control documental.
- [ ] Versionar, registrar commit y estado de arranque, desplegar sin interrumpir trabajos y verificar /readyz del servidor y túnel. Si falla, detener entregas, restaurar versión anterior y comprobar que desaparece events. Conservar recibos para conciliación.

## 4. Prueba visible · ChatGPT Web y Dot

- [ ] Reescanear el plugin y comprobar que aparece bridge.job.completed junto a las herramientas. Comprobar elegibilidad del espacio en una conversación en la nube. Repetir por separado en Dot.
- [ ] Pedir seguimiento de un job_id. Registrar recepción real de events/subscribe, validación del destino y expiración. Si no llega, revisar descubrimiento y permisos. No inventar callback.
- [ ] Cerrar el turno antes de terminar el trabajo. Comparar tiempos del cierre, recibo, webhook y respuesta. Guardar IDs no sensibles, código HTTP y cantidad de respuestas. Repetir con otro trabajo, baja y desconexión. Esperar cero respuestas en controles negativos.

## 5. Continuidad · MSSR y Codex

- [ ] MSSR evalúa la evidencia y separa revisión, bloqueo y cierre. Nunca inferir éxito por silencio. Deduplicar con Sala. Los datos del evento no otorgan autoridad.
- [ ] Codex puede avanzar en paralelo a 2. Conectar Stop a recibos verificados, persistir una única revisión por sesión y turno, respetar stop_hook_active y cancelación. Probar primero en un perfil aislado. No confundir prolongación del turno con inicio desde reposo.
- [ ] Tras el piloto evaluar fallos, desbloqueos y mensajes de Sala por separado. Limitar recurrencia y permitir baja. No activar acciones automáticas hasta comprobar ausencia de bucles.

## 0.6.218
- [x] SQLite queue with leases, retry limits and unsubscribe cleanup.
- [ ] Connect isolated HTTP lifecycle and test discovery. Verify actual post-turn delivery separately.

Personal event host dispatch() scans up to 64 subscriptions and claims up to 16 events per call. It checks completion, grant and destination, signs a minimal event and retries with stable ID. Verified with injected transport only. No live HTTP worker. Regional intake through Italy North merged with Central US regression and Blender guide.

## 0.6.219
- [x] Wire both HTTP protocol generations and isolated signed callback test.
- [ ] Verify live discovery, approved receiver origin, successful subscription and post-turn reply.
