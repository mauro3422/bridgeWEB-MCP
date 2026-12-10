# Portable host profile

A new installation uses a local, operator-owned JSON profile rather than inheriting the original developer's environment or watchdog. The current full/legacy launch remains unchanged.

## Prepare three separate directories

- Code: checkout or distribution containing the built Bridge and its dependencies.
- Workspace: existing directory containing only projects the operator wants the agent to access.
- Runtime: separate existing directory for Bridge metrics, logs, caches, receipts, uploads, G-code snapshots and local skill discovery.

The profile itself must be outside workspace and runtime. Save it as a local `*.bridge-profile.json` (ignored by Git). Do not store secrets in it or commit it. Example paths are illustrative; create the actual directories yourself.

```json
{
  "schemaVersion": 1,
  "workspaceRoot": "C:\\Work\\Projects",
  "runtimeRoot": "C:\\Work\\BridgeRuntime",
  "httpPort": 3001,
  "providers": [],
  "providerSettings": {}
}
```

For a private prebuilt bundle see [portable distribution](PORTABLE_DISTRIBUTION.md). From a source checkout, after install and build:

```powershell
npm run start:portable -- C:\Work\bridge.bridge-profile.json http --check
npm run start:portable -- C:\Work\bridge.bridge-profile.json http
```

For a stdio client use Node as command and absolute arguments to `scripts/start-portable.mjs`, the profile file, and `stdio`. Do not run the npm wrapper in a stdio client, because npm logs can interfere with the protocol. HTTP listens only on loopback; configure your own tunnel separately. Check mode validates and prints a bounded plan without starting the server or writing runtime files.

## Optional providers

Use the groups and settings in [Tool portability](TOOL_PORTABILITY.md). Example:

```json
{
  "providers": ["godot", "blender"],
  "providerSettings": {
    "BRIDGE_BLENDER_EXE": "C:\\Apps\\Blender\\blender.exe",
    "BRIDGE_BLENDER_MCP_ROOT": "C:\\Work\\blender-mcp"
  }
}
```

These are fields of the complete profile, not a second config file. Only recognized settings for selected groups are accepted. This launcher deliberately does not forward arbitrary inherited environment variables, credentials or custom Node flags to the Bridge child. Provider features that need credentials (e.g. Roblox Open Cloud) require a separately reviewed host setup; do not place tokens in the profile. Selection does not verify actual provider readiness.

## Boundaries

The launcher passes only common OS environment variables and validated Bridge settings to its child, sets explicit workspace and runtime roots, keeps path policy enabled and loopback HTTP, and isolates CODEX_HOME from the user's default Codex installation. MSSR_STATE_ROOT is explicitly scoped to runtime/data/mssr-state, rather than any user-global legacy state directory. The launcher itself is not an OS sandbox: terminal commands and trusted provider code run with the host account's privileges. OS PATH and home information are intentionally retained for local programs. The profile must be managed by the operator, not mutated through MCP tools. Existing full installations and legacy watchdogs are unchanged; they still have legacy defaults and are not the distribution path.

The portable G-code viewer reads SHA-pinned snapshots from runtime/data/gcode-snapshots, not another repository. It does not produce or import those snapshots; use an authorized producer following the existing snapshot contract. Global project health and observatory workspace scans are scoped to the selected workspace. No original user's runtime files or personal skills are copied.

See [AGENT_QUICKSTART.md](AGENT_QUICKSTART.md) and [TOOL_PORTABILITY.md](TOOL_PORTABILITY.md).
