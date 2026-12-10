# First project with Bridge MCP

For the operator: start the [portable host profile](HOST_PROFILE.md), connect the MCP client, and authorize a specific project directory within the configured workspace. A new agent does not need the original developer's project names or tools.

## 1. Discover the project

Inspect `path_policy_status`, `list_dir`, and `git_status` where appropriate. Agree on the exact root, goal, stack, existing files and whether Git is wanted. Do not treat a missing manifest as proof that a project is new.

Call `project_context_load` with that root and current task. It is read-only. Its `onboarding` field exposes:

- `agentsStatus`: present, missing, or not-requested.
- `manifestStatus`: actual MSSR Project Context Health manifest status.
- `agentsDraft`: a small draft only when no instructions were found and agents were requested. Adapt it to verified project facts; it is not project truth.
- `initialization`: when the manifest is missing and context was requested, an explicit candidate call for a single root with legacy cleanup disabled.
- `repairInstruction`: when the manifest is invalid, inspect and reconcile it; do not overwrite existing knowledge.

An existing AGENTS.override.md takes precedence over AGENTS.md. Read and preserve either. Do not write a template over an existing file.

## 2. Work through the real lifecycle

For substantial work, call `skill_bootstrap` with exact projectRoot, task, caller and structured intent. For example, for a new small software project:

```json
{
  "projectRoot": "C:\\Work\\Projects\\Example",
  "task": "Initialize the authorized new project and its instructions",
  "caller": "chatgpt-web",
  "stage": "start",
  "intent": {
    "domains": ["coding", "filesystem"],
    "actions": ["create", "document"],
    "artifacts": ["project", "document"],
    "needs": ["safe-editing"],
    "signals": ["nominal"],
    "risk": "write",
    "ambiguity": "low"
  }
}
```

Use the exact returned trace ID; finish any required context continuation and only use selected skills. The route is not permission. After the user has authorized creation, write adapted AGENTS.md only if absent. Use the most specific tool; if the client cannot carry the required trace control, follow the host's exact delegated retry instructions using `bridge_tool_action`. Do not bypass the preflight through a terminal command.

## 3. Adopt persistent semantic project context if wanted

For a new project with explicit consent, call the existing `project_context_initialize`:

```json
{
  "root": "C:\\Work\\Projects\\Example",
  "scope": "project",
  "initializeMissing": true,
  "cleanupLegacyArtifacts": false
}
```

Always pass the cleanup flag explicitly for new onboarding. The legacy initializer's default remains true for backward compatibility. The false flag preserves old .bridge artifacts; the MSSR initializer may still normalize canonical control files (including .mssr/.gitignore and removal of deprecated canonical inbox state). Inspect health and existing files before calling. This is not a migration of legacy durable knowledge, a Git init, or an application scaffold.

The canonical .mssr contract holds PROJECT_CONTEXT.md (stable facts), PROJECT_MEMORY.md (durable decisions), PROJECT_STATE.md (current progress), project-context.json (selectors), knowledge/ (indexed optional facts), runtime/ (ignored reconstructable state). Use the existing project_context_update or project_context_capture to record reviewed facts, not raw conversations or guessed history. If context is missing and adoption is not wanted, retain AGENTS and the host's normal lifecycle; no separate MSSR-free runtime is provided today.

## 4. Verify and finish

Reload `project_context_load` and check `project_context_health`, read back the created files, verify the project commands actually applicable to the stack. Replan verify, persist, close on the same trace and record truthful checkpoints/outcome. Commit only authorized project changes; Git init, remote and push are separate decisions.

The host-profile regression exercises the new-project sequence through a real isolated stdio MCP client, not only direct handler calls. It verifies read-only discovery, explicit initialization arguments, preservation of existing AGENTS, actual disk readback and idempotence. See also [AGENT_QUICKSTART.md](AGENT_QUICKSTART.md).
