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
