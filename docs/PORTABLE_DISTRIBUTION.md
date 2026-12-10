# Bridge MCP — private portable candidate

This bundle is a local evaluation build, not a publicly licensed release. Bridge and bundled MSSR are not licensed for redistribution until the owner defines distribution terms. The compiled compatibility adapters retain historical identifiers and some legacy defaults; the portable launcher does not activate them by default. No personal runtime data, project history, environment files, global skills, tunnel configuration, credentials, or other MCP installation is supplied.

## Install on a new computer

Requirements: Node.js 24 or newer with npm; Git for Git tools; Python 3 and Pillow for image processing; optional external applications only when you explicitly enable the corresponding provider. The bundle includes TypeScript to support semantic code analysis. Extract into a new directory owned by the operator, then choose a separate, **new** directory for workspace and runtime data.

```powershell
node scripts/setup-portable.mjs "C:\Work\BridgeHome" --check
node scripts/setup-portable.mjs "C:\Work\BridgeHome"
node scripts/start-portable.mjs "C:\Work\BridgeHome\bridge.bridge-profile.json" http --check
node scripts/start-portable.mjs "C:\Work\BridgeHome\bridge.bridge-profile.json" http
```

Setup checks the file manifest before running the exact locked npm installation with lifecycle scripts disabled. Use `--offline` only if npm has all required dependencies cached. It refuses existing installations and home directories; it does not overwrite projects or install global skills. Network dependency download is explicit when running setup without --offline. The generated profile starts with no optional providers, 161 default tools, and loopback HTTP on port 3001 (choose a free port with --port=NNNN). It does not configure an OpenAI tunnel; configure your own approved tunnel separately. Do not expose the unauthenticated local endpoint directly to the internet.

For stdio configure Node as executable, arguments: absolute path to scripts/start-portable.mjs, absolute profile path, stdio. The bundle rejects accidental direct server entrypoint startup. This is not an operating-system sandbox. The operator owns the code/profile and the local account's permissions.

Read [Host profile](HOST_PROFILE.md), [Agent quickstart](AGENT_QUICKSTART.md), [First project](FIRST_PROJECT.md) and [Tool portability](TOOL_PORTABILITY.md) for onboarding. In the extracted archive these are under docs/. The generated tool inventory is at TOOLS.md. Read live schemas before invoking tools. The manifest covers delivered bytes, not proof of absence of every sensitive string. Keep the archive private pending license, final release gate and privacy review.
