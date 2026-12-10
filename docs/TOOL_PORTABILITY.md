# Tool portability contract

## Profiles

Bridge MCP has a single codebase with two startup profiles selected by the host, not by tool arguments.

| Profile | Tools | Purpose |
| --- | ---: | --- |
| full (compatibility default) | 264 | Existing installations; preserves the complete catalog and provider adapters. |
| portable | 161 baseline, up to 245 | New independent installations; only explicitly selected optional providers are added. |

The portable profile does **not** require a source checkout of any other MCP for ordinary Bridge operations. MSSR remains a required bundled package (0.2.162); it is not a remotely connected MCP. Git, Python, Windows operations, client file transfer and MCP Apps still require their respective host programs/platform/client features. The profile is not a security sandbox: ordinary tool authorization, path policy, approval, and operating-system security continue to apply.

For a new independent host, prefer the [portable host profile launcher](HOST_PROFILE.md) over manually inherited environment settings.

## Startup example (Windows PowerShell)

Run from the authorized Bridge installation directory after dependencies have been installed and the candidate built:

```powershell
$env:BRIDGE_MCP_TOOL_PROFILE = "portable"
$env:BRIDGE_MCP_ALLOWED_ROOTS = "C:\Work\Projects;C:\Work\bridge-mcp"
npm run start:http
```

Use paths that actually exist on the new host. To use stdio, configure the same environment for the MCP client and run the stdio entry point instead. The default HTTP endpoint remains loopback-only. Set up the user's own tunnel/watchdog separately when needed. If allowed roots are omitted, the portable profile uses only its working directory, with no automatic personal read-only roots. Do not disable path security for convenience. Restart/reconnect the selected instance when changing the profile; the full profile remains the backward-compatible default for existing installations.

## Optional provider configuration (0.6.211)

Select known provider groups before starting the process, for example:

```powershell
$env:BRIDGE_MCP_TOOL_PROFILE = "portable"
$env:BRIDGE_MCP_PROVIDERS = "blender,godot"
$env:BRIDGE_BLENDER_EXE = "C:\Apps\Blender\blender.exe"
$env:BRIDGE_BLENDER_MCP_ROOT = "C:\Work\blender-mcp"
npm run start:http
```

The paths are illustrative: configure the actual, trusted installation. Startup selection is comma-separated, case-sensitive, and deduplicated; missing or malformed configuration rejects registration. Empty selection retains 161 tools. Configuration alone does not prove that a provider is installed, ready or compatible.

| Provider group | Added tools | Host configuration |
| --- | ---: | --- |
| blender | 46 | `BRIDGE_BLENDER_EXE`, `BRIDGE_BLENDER_MCP_ROOT` (compiled standalone MCP); optional legacy aliases only in full. |
| godot | 8 | Existing loopback Godot provider protocol and explicit editor target. |
| roblox | 10 | `ROBLOX_STUDIO_MCP_EXE`; Open Cloud operations need separate credentials/authorization. |
| bambu | 4 | `BRIDGE_BAMBU_MCP_SERVER_PATH` (absolute trusted .py file); `BRIDGE_BAMBU_MCP_PYTHON` optional. |
| tablet-whiteboard | 7 | `TABLET_WHITEBOARD_URL` private HTTP origin; existing origin allowlist still applies. |
| contentnotes | 5 | `BRIDGE_CONTENTNOTES_EXE`, `BRIDGE_CONTENTNOTES_WORKSPACE`; existing provider version/identity checks apply. |
| remote-node | 4 | `BRIDGE_REMOTE_NODES_FILE`; pinned host keys and configured node IDs remain mandatory. |

All executable/config paths listed above must be absolute. No provider starts merely because it is selected. The user who controls the host must trust the configured provider code. Settings are process environment, not callable tool arguments; do not put credentials into examples or logs. The legacy full profile remains unchanged in catalog coverage and ignores this optional selection. Portable refuses QuietDesk, Jev, specialized media and full release QA groups until those integrations are independently portable. The complete catalog labels these as full-only, configurable groups as optional+full, and baseline tools as portable+full.

Use `bridge_health` with `check: "catalog"` for selected group names, then the provider's own status/preflight to verify readiness. Changes require a fresh process and client catalog refresh.

## Complete catalog classification

The canonical per-tool inventory is [src/tool-portability.ts](../src/tool-portability.ts). The generated [TOOLS.md](../TOOLS.md) lists every tool, exact schema, annotations, and profile/dependency group. Unreviewed new tools are excluded from the portable registry; the regression requires the inventory to match the complete full catalog exactly.

| Group | Count | Portable | Dependency |
| --- | ---: | --- | --- |
| bridge-local | 69 | yes | Bridge-owned local operations; some use local OS helpers/Python. |
| bridge-apps | 29 | yes | Local snapshots, receipts and MCP Apps client features. |
| bundled-mssr | 34 | yes | Bundled MSSR and optionally the user's own local skills. |
| git | 11 | yes | Git executable; explicit remote and user credentials when publishing. |
| python | 8 | yes | Local Python; optional project packages. |
| bridge-transport | 5 | yes | Loopback Bridge/tunnel/watchdog; explicit diagnostics can report unavailable infrastructure. |
| windows | 3 | yes | Windows-specific native operations. |
| host-transfer | 2 | yes | Authorized client file parameters; not another MCP. |
| blender | 46 | no | Blender application/provider, including two Geometry Lab materialization operations. |
| quietdesk | 12 | no | Separate QuietDesk installation and configured targets. |
| roblox | 10 | no | Roblox Studio/provider. |
| godot | 8 | no | Godot editor/provider. |
| tablet-whiteboard | 7 | no | Separate whiteboard service. |
| contentnotes | 5 | no | Separate ContentNotes provider. |
| bambu | 4 | no | Separate Bambu Studio provider. |
| remote-node | 4 | no | Configured SSH nodes and pinned keys. |
| jev | 3 | no | External TypeSafe/Jev service and credential. |
| bridge-release | 3 | no | Full maintainer validation includes installation/provider checks. |
| media-service | 1 | no | Optional media pipeline and speech service. |

## Hidden dependencies and retained boundaries

- Portable registration removes both tool schema and handler for unselected providers. Generic query/action wrappers use only that active registry. No provider discovery, direct invocation, or wrapper escape for disabled tools. This does not constrain arbitrary user-authorized terminal commands.
- MSSR skips Roblox skill discovery, awareness and explicit/automatic Roblox skill loading unless Roblox is explicitly selected (or full profile). Existing local skills remain optional; the bundled first-party skills and private `@mssr/core` package were neutralized in 0.2.163.
- Local Geometry Lab review, draft, snapshot and approval operations remain; topology/assembly preparation that invokes the separate Blender owner requires the Blender group. Local G-code viewing consumes an existing valid snapshot, not the printer provider.
- Existing Godot scene/config write protection remains fail-closed; an existing Godot scene/config that needs editor-state proof cannot be modified through generic file writers without the required evidence. Do not bypass that guard with shell writes. A verified provider-free offline Godot editing workflow is future work.
- Global workflow guides are not implicitly loaded in portable mode; a project-local guide is selected only if all declared recommended tools are enabled. The neutral quickstart and AGENTS template are the initial guide. Curated portable global guides are a later improvement.
- Git remote setup requires an explicit user-authorized repoUrl in both profiles. No personal repository fallback.
- Legacy MCP Apps URI/schema identifiers are retained for compatibility. Resource content and legacy full-profile defaults remain for compatibility. Seven groups are explicitly configurable; see the portable profile. The private distribution does not include personal runtime state or the original repository history.

## Verification

`npm run test:portability` tests an already built candidate; set BRIDGE_TEST_DIST to an isolated compiled directory to avoid overwriting an active runtime. It verifies exact full/portable inventories, contract parity for retained tools, disabled direct and delegated calls, explicit Git remote, path defaults, isolated file/Git operations, provider-free MSSR skill discovery, guide filtering and real stdio/legacy HTTP/modern HTTP tool listing. It is included in the regression gate.

The 0.6.210 source candidate passed 10 focused groups (264 full, 161 portable, 103 excluded, 309 direct/wrapper rejection assertions). This is not a clean-machine install or full release suite, and it has not been activated on the current production runtime.
