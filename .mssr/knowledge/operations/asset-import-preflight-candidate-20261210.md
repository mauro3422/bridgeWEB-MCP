# Asset import preflight candidate and origin gate

2026-12-10: source candidate src/tools/asset-file-tools.ts preflightOnly validates all URLs/DNS and destinations before download; no writes/downloads in dry-run; origin allowlist unchanged. Source fixture including mixed denied-host batch passed; typecheck passed; full build timed out; no deployment/restart or source import claimed. Exact V04 host rejected; verify provider account origin before reviewed exact-host policy change. Handoff docs/HANDOFF-ASSET-IMPORT-PREFLIGHT-20261210.md. Do not deploy partial dist.
