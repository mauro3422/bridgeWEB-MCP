# Bridge MCP — portable source

Independent Windows checkout. Use Node.js 24+, Git and npm. Start with [Clone and run](docs/CLONE_AND_RUN.md), then [Host profile](docs/HOST_PROFILE.md), [Tool profiles](docs/TOOL_PORTABILITY.md) and [Agent quickstart](docs/AGENT_QUICKSTART.md).

The default portable host profile exposes 161 tools; optional providers require explicit configuration and are not bundled. The locked MSSR package is included; a sibling checkout is unnecessary. Run npm test after installation. This branch is a source snapshot for independent operation, not a production deployment or an installer. Legacy compatibility code and identifiers may remain; they are not local host settings. Do not use direct full-mode entrypoints as independent-host setup. No new redistribution license is granted.

If you arrived from the legacy main branch, do not use its watchdog task as a clean-machine installer. Follow the portable clone guide above; Node is a prerequisite, the build and locked MSSR dependency are installed locally, and remote tunnel setup is independent.
