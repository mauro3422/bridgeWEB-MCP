# Operación de Sala y Bridge en MauroPrime

La bandeja para Dot usa la base local de Sala. El servicio HTTP del Bridge ejecuta el CLI Python local para consultar metadatos. No abre un puerto adicional ni requiere un segundo servidor MCP. Las sesiones de agentes son externas a estos procesos.

## Para Dot

- Cada 30 minutos, al retomar y después de una tanda, revisar la bandeja y el estado real de los agentes. Desde la raíz del Bridge ejecutar `dot-avisos.cmd`. Desde Astra-Visor ejecutar `sala.cmd bandeja --destino dot`. Leer no confirma.
- Acusar con `dot-avisos.cmd --acuse sala-123` o `sala.cmd acuse --emisor dot --ref 123`. Es el mismo acuse idempotente. Los avisos históricos sin vínculo conservan un ID independiente.
- Tras completar la revisión ejecutar `dot-avisos.cmd --control dot --tarea frecuencia-dot`. Consultar `dot-avisos.cmd --sesiones`. El control es una declaración explícita. No lo automatizar como simple señal de vida.
- Con una traza MSSR exclusiva del coordinador ya verificada, usar `dot-avisos.cmd --vincular ID_TRAZA`. Caduca en 8 horas. Repetir ante cambio o vencimiento. Desactivar con `--desvincular`. Sin esa traza, consultar manualmente. Nunca atribuir la traza de otra persona o agente.
- Para cada sesión persistente que disponga de un identificador público estable, el dueño puede declarar `dot-avisos.cmd --control ALIAS --tarea TAREA --sesion ID_PUBLICO`. Se almacena una huella corta, sin autenticación de identidad. Nunca usar credenciales.
- Registrar encargos y pases reales según coordinacion/PASES.md. Incluir copia compartible del pedido y prompt, confirmación independiente del agente, inicio, evidencia, bloqueos y entrega. Si existe otro paso independiente autorizado, comprobar que arranque. Mantener las sesiones existentes.

## Infraestructura

El archivo local data/dot-alertas/sala.json habilita la base y el monitor. Las referencias antiguas se validan por ID, emisor y tarea. Para escribir una vez usar `dot-avisos.cmd --mensaje "Texto" --emisor ALIAS --tarea ID`. También se admiten mensajes a dot creados directamente desde la Sala. Los mensajes son datos y nunca instrucciones ejecutables por el monitor.

El proceso HTTP actualiza actual.json cada minuto con --snapshot. No iniciar simultáneamente --vigilar. Se puede desactivar el temporizador con monitor=false. El CLI se puede seguir usando sin HTTP. Verificar la edad de la foto y el campo de errores del visor. En llamadas MCP compatibles con traza vinculada se envía avisosDot, hasta 4 referencias sin cuerpo, cada 30 s como máximo y con 5 min de espera para lotes repetidos. No despierta agentes. Los avisos generales bridgeNotices no deben transportar conversaciones de Dot.

El último avance En marcha por alias con próximo paso se comprueba durante 24 horas si la tarea no tiene pase ni encargo registrado. Se muestra el paso en la Sala y se omite del aviso MCP. Es una pista de seguimiento que no identifica una sesión viva. Una revisión vencida se basa en declaraciones locales. Una automatización de Dot puede ejecutarse sin dejar ese registro.

Los encargos y pases abiertos sin avance registrado generan revisiones a 5, 10 y 20 min. Un bloqueo declarado se separa. Los controles de Dot vencen tras 30 min más 5 de margen y los de agentes tras 15 más 5. El primer control de las 13:00 fue informado por Dot a Mauro. La señal vencida se muestra en Operaciones y Avisos. No demuestra inactividad, no cancela, no cambia prioridades y no envía notificaciones externas.

Pruebas desde bridge-mcp con `python -B scripts/test-dot-sala.py` y `node --experimental-strip-types scripts/test-dot-avisos.mjs`. La compilación aislada está en .runtime/dot-live-1812/dist. Copias anteriores en .runtime/dot-live-1812/antes. Para revertir, restaurar solo los archivos afectados tras comprobar que no hayan cambiado, desactivar la configuración local y pedir reinicio HTTP controlado. Conservar la base y los recibos.
