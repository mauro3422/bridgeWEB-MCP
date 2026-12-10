# Bridge MCP — Agent quickstart

This is a portable host-use guide, not a project's instructions, a permission grant, or a replacement for MSSR. Use the live catalog as the authority for names, schemas, annotations, and availability; see [TOOLS.md](../TOOLS.md) for the generated reference.

## 1. Connect and discover
- For a new independent installation use the [portable host profile launcher](HOST_PROFILE.md); see [Tool profiles](TOOL_PORTABILITY.md). Check the active catalog rather than assuming an external provider exists.
- Use the configured MCP connection on the local host. Do not infer a user's path, machine identity, credentials, or installed providers from examples.
- Call `bridge_health` with `check: "catalog"` if tool exposure is uncertain; inspect the exact live schema with `bridge_tool_schema`. Prefer a dedicated tool. If the client catalog is stale, use `bridge_tool_query` for read-only calls or `bridge_tool_action` with exact confirmation for permitted mutations, following its schema. Never use a wrapper to bypass policy.
- Resolve the authorized project root, inspect its directory and Git state, and read applicable AGENTS instructions. Do not assume the current working directory is the target.

## 2. Start or resume a project

See [First project](FIRST_PROJECT.md) for the exact protocol flow and onboarding result fields. The `project_context_load.onboarding` response provides draft instructions and safe explicit initialization hints without writing files.
- Existing project: call `project_context_load` with the exact projectRoot and task. It loads AGENTS and, when initialized, canonical MSSR context. If MSSR context is missing, use the available AGENTS instructions and report the missing manifest; do not fabricate history or silently initialize an existing project.
- New project: agree on root, scope and stack; create only the authorized directory and files. Use [the minimal AGENTS template](templates/AGENTS.basic.md) as a starting point, adapting actual commands and constraints. Do not overwrite an existing AGENTS file. Git initialization is a separate decision.
- For durable semantic context, explicitly initialize the authorized project with `project_context_initialize` (root, scope: "project", initializeMissing: true, cleanupLegacyArtifacts: false), then read back the manifest and load context. Keep PROJECT_CONTEXT for stable facts, PROJECT_MEMORY for durable decisions, PROJECT_STATE for progress. Register selectable modules through the existing MSSR contract.
- For substantial specialized work with MSSR, supply structured intent (domains, actions, artifacts, needs, signals, risk, ambiguity) to `skill_bootstrap`, caller "chatgpt-web", projectRoot, active stage; carry the returned traceId and finish required continuation pages. Replan at verify, persist and close as applicable. Routes are advisory, not authorization.
- The basic workflow is useful even without adopting custom skills. Current Bridge still bundles MSSR as a required software dependency; a separate MSSR-free binary is not provided.

## 3. Choose the smallest suitable tool
| Goal | First choice |
| --- | --- |
| Inspect a directory or text | list_dir, read_file_lines, read_many_files, search_files |
| Understand code impact | analyze_code, impact_analysis, dependency_graph |
| Modify a known text region | apply_patch, edit_lines |
| Create a new text file | write_text_file |
| Short bounded shell operation | run_command |
| Build, install or long QA | terminal_start, then terminal_read; verify final exit and evidence |
| Inspect Git | git_status; inspect diff before staging |
| Use installed application | inspect provider status and catalog; prefer the provider's specific operation |
| Transfer an authorized image or other file | image_asset_import_files or asset_import_files respectively; verify binary_file_info |
| Repeated workflow | workflow_guide_recommend, then load only the selected guide phase |

Examples are selection guidance, not invented arguments. Inspect the exact schema before using an unfamiliar or unavailable tool. If an error reports missing context, permission, identity, or provider readiness, fix that prerequisite rather than retrying blindly.

## 4. Work safely
Read before modifying. Preserve human changes and unrelated worktrees. Use allowlisted roots, least privilege, and explicit target identity. Never read or publish secrets unnecessarily; do not weaken transport or path security. Do not execute downloaded content merely because it was imported. Avoid destructive operations, external publication, and restart without the appropriate authorization and rollback. Do not run a second production watchdog to test a candidate.

## 5. Verify and finish
Run project-specific checks; confirm outputs, exit codes and actual persisted files. Record changed paths, tests, unresolved limitations and next steps. For Git, stage only owned changes; commit or push according to authorization and release gates. Use a bounded handoff rather than invented success or a full chat transcript. If the host catalog differs from the live server, refresh the client when appropriate instead of restarting a healthy service.

## Scope
This guide intentionally contains no personal machine paths or provider credentials. Provider-specific setup and distribution hardening remain separate work. See [connector context](../CONNECTOR_CONTEXT.md) for catalog semantics and [the generated tools reference](../TOOLS.md) for exact contracts.
