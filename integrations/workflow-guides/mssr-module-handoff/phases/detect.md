# detect

## Goal

Detectar petición persistente y necesidad real

## Instructions

Reconocer intención aun cuando el usuario escriba «módulo de esto», «tititi» o «handoff en MSSR». Resolver el antecedente desde la tarea actual, no crear un módulo por una mera explicación técnica. Usar workflow_guide_recommend / project_context_load y MSSR intent estructurado (domains/actions/artifacts/needs/signals/risk/ambiguity). Confirmar si es patrón global o específico.

## Arranque en ChatGPT Web · reporte explícito en Astra-Visor

Si el encargo pide reportar una tarea o continuar su ficha en Astra-Visor, usá esta entrada breve. Una consulta, un enlace o un handoff corriente no autorizan una inscripción. No crees otro módulo MSSR, servidor MCP, ficha para otro agente ni tarea paralela por este pedido.

1. Cargá el proyecto que posee el trabajo: Web no recibe necesariamente `D:\Dev\AGENTS.md` al pedir su contexto. No copies instrucciones a otros repos.
2. Leé la receta única con `read_text_file`: `D:\Dev\mauroprime-skills\skills\mssr-module-handoff\references\astra-visor.md`. Contiene el intent, la aceptación de la skill opcional y la forma de comprobar que se recibió el módulo `astra-visor`.
3. Para el visor, usá su propia traza de `D:\Dev\_reports`. Con `run_command` en `D:\Dev\_reports\Astra-Visor`, empezá por `actualizar.cmd --ayuda` y `--listar` o `--ultimo ID`. Prepará alta/revisión según el estado real; `--check --registrar ARCHIVO.json` valida, `--registrar ARCHIVO.json` registra y `--ultimo ID` confirma. La recomendación de esta guía no ejecuta el CLI ni prueba que alguien haya reportado. Si falta acceso, devolvé la ficha preparada a Dot y describí qué paso no llegó a verificarse.

Para pedidos de módulos o handoffs normales, seguí el flujo de abajo sin escribir una ficha del visor.
