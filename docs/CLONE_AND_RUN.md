# Clone and run Bridge MCP

This is the source-checkout path for an independent operator on Windows. No separate installer, original owner's workspace, or sibling MSSR checkout is required. The lockfile pins the bundled MSSR archive. Use Node.js 24 or newer, npm and Git; Python 3 with Pillow is needed for image helpers.

## Clone

Use the repository URL and branch provided by the maintainer. From PowerShell:

```powershell
git clone --branch portable --single-branch https://github.com/mauro3422/bridgeWEB-MCP.git
cd bridgeWEB-MCP
npm ci --ignore-scripts --no-audit --no-fund
npm run check
npm run build
```

Confirm that this checkout contains `scripts/start-portable.mjs`. Older published revisions may predate the portable profile.

## What installation does

Install Node.js 24 or newer and Git first. npm ci installs the locked dependencies, including MSSR; npm run build compiles TypeScript. The legacy install-bridge-watchdog-task.ps1 only registers an existing watchdog for startup and is not a fresh-machine installer. It is not needed for the portable branch. The portable profile controls local workspace and runtime paths independently of the checkout.

## Configure your own host

Create separate directories outside the code checkout for the workspace and runtime data. Choose your own paths. Save the profile outside all three directories. Example for PowerShell:

```powershell
$homeDir = Join-Path $env:USERPROFILE "BridgeLocal"
$workspace = Join-Path $homeDir "workspace"
$runtime = Join-Path $homeDir "runtime"
New-Item -ItemType Directory -Force -Path $workspace,$runtime | Out-Null
$profilePath = Join-Path $homeDir "bridge.bridge-profile.json"
if (Test-Path $profilePath) { throw "Profile already exists; review it instead of overwriting it." }
@{
  schemaVersion = 1
  workspaceRoot = $workspace
  runtimeRoot = $runtime
  httpPort = 3001
  providers = @()
  providerSettings = @{}
} | ConvertTo-Json | ForEach-Object { [IO.File]::WriteAllText($profilePath, $_, (New-Object System.Text.UTF8Encoding($false))) }
node scripts/start-portable.mjs $profilePath http --check
node scripts/start-portable.mjs $profilePath http
```

Choose a free port if 3001 is in use. In a second terminal check `http://127.0.0.1:3001/readyz` and `/status`. HTTP is loopback-only. For a local stdio client, configure Node with the absolute launcher path, absolute profile path, and `stdio`. For ChatGPT Web, configure your own authorized Secure MCP Tunnel to your own endpoint; no existing tunnel or credential is shared. Never expose the unauthenticated local endpoint publicly.

The portable profile defaults to 161 tools. Optional providers are selected explicitly, using [host profile](HOST_PROFILE.md) and [tool portability](TOOL_PORTABILITY.md). Provider readiness is separate from catalog availability. The launcher is not an OS sandbox: only authorize trusted agents, projects, terminal commands and provider code.

For agents, use [Agent quickstart](AGENT_QUICKSTART.md) and [First project](FIRST_PROJECT.md). Repository-maintainer instructions and historical examples are not configuration for another computer. Start from your own project instructions and paths. Public source visibility does not by itself grant a redistribution license.

## Codex local, ChatGPT Web and dots

For Codex running on the same machine, prefer its native filesystem, terminal and direct application MCPs. If you need Bridge tools in Codex, register the portable launcher as a local stdio MCP using absolute paths to node, scripts/start-portable.mjs and the local profile, followed by stdio. No tunnel is needed for this local connection. For remote ChatGPT clients, start portable HTTP and configure an independent authorized Secure MCP Tunnel and connector against your own loopback endpoint. A dot can use that connection only when its host supports and has access to the configured connector. Tunnel credentials, profile and automatic startup are separate operator-owned setup; do not copy the maintainer environment or expose an unauthenticated HTTP endpoint.
