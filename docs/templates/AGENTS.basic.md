# AGENTS.md — project instructions

Replace the bracketed placeholders with verified project facts. Remove irrelevant sections. This template is copied only with authorization into the target project, not used as a second authority over an existing AGENTS.md.

## Purpose and scope
- Goal: [what this project does]
- Stack and entry points: [actual languages, frameworks and files]
- Project root: [resolve at runtime; avoid personal absolute paths in shared docs]

## Working rules
- Read existing instructions, inspect Git status and relevant files before editing.
- Preserve unrelated edits and user data. Prefer small, scoped changes.
- Use the most specific available tool and verify its actual schema.
- Never include secrets, runtime databases, personal paths or credentials in commits.
- Ask for authorization before destructive operations or external publication when not already granted.

## Verification
- Install: [actual supported command, if needed]
- Check: [actual typecheck/lint command]
- Test: [actual test command]
- Build/run: [actual supported commands]
- Verify the output and report any checks not run.

## Context and handoff
- Keep stable architectural facts and decisions in the project's established docs.
- If MSSR is explicitly enabled, use its canonical .mssr project context and phase-aware bootstrap; do not invent a parallel memory directory.
- Report what changed, verification evidence, residual risks and next step.
