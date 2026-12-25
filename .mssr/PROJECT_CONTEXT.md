# Bridge project context

## Coordination boundary
Portable Git regression signals require review. Sala and local MCP management are host-specific. Dot acknowledgements and idle notices do not prove external event delivery or turn completion. See docs/SALA-MCP.md and docs/DOT-AVISOS.md.

## Architecture
Bridge owns host tools, filesystem/runtime integration, providers, observability and supervision. MSSR owns routing, learning, project-context selection and cross-host contracts. Source uses pinned private `@mssr/core`; live adoption is release-gated. ChatGPT Web uses HTTP/MCP; local Codex uses MSSR/direct adapters.

`full` preserves compatibility; `portable` admits reviewed independent tools and explicit optional providers (`src/tool-portability.ts`); disabled tools are absent even from generic dispatch. Availability is not authorization or readiness. Portable launch validates operator settings, separates code/workspace/runtime, isolates MSSR state and resolves executable helpers from trusted code. See [clone](../docs/CLONE_AND_RUN.md), [profile](../docs/HOST_PROFILE.md), [tools](../docs/TOOL_PORTABILITY.md) and [bundle](../docs/PORTABLE_DISTRIBUTION.md). Read-only onboarding offers hints; initialization is explicit and MSSR-owned ([first project](../docs/FIRST_PROJECT.md)). Unrouted auxiliary calls preserve primary/related telemetry, not execution or lifecycle ownership.

HTTP watchdog separates `BridgeCodeRoot` (code, dist, release audits) from `ProjectRoot` (cwd, runtime/data); code root defaults to project root only when omitted. See indexed watchdog invariant.

## Canonical ownership
- Bridge owns host tools, adapters, observation, persistence and delivery. Bambu owns tool behavior; Bridge reconnects only confirmed, allowlisted stdio. Remote Linux execution uses pinned-key SSH and configured node IDs, never arbitrary caller-supplied hosts or credentials.
- MSSR owns routing, lifecycle, semantic policy and first-party skills (`@mssr/core`). Operator-owned custom skills remain separate. Maintainer checkout locations are not portable settings.
- `.mssr/` alone owns project control: manifest, indexed `knowledge/`, ephemeral `runtime/`. `.bridge/` holds Bridge-specific data, not MSSR authority. Legacy cleanup requires explicit initialization. Release history: `changelogs/`.
- Cross-project skill-maintenance projections are review-only. Human correction counts are cumulative per trace; missing/legacy unmarked evidence remains unknown, with separate coverage. Bridge owns compact bootstrap presentation, opt-in diagnostics and cumulative base-payload measurement. See indexed contracts.
- MSSR cross-repo advice is not authorization; Bridge enforces scoped [pre-write checks](knowledge/operations/bridge-cross-repo-write-preflight.md).
- Stateful MCP sessions scope binary resource links; stateless modern HTTP uses immediate embedded attachments, rejecting deferred link-only reads ([transport](../docs/MCP_BINARY_AND_IMAGE_TRANSPORT.md)).
- Dashboard/Human Cockpit are read-only projections; analytics stay off the MCP loop, caches accelerate only, current work is distinct from history. See indexed cockpit/resume modules.
- MSSR owns Librarian/Jev semantics; Bridge provides bounded reads, evidence and advisory plans, never applying those plans to project truth.

## Project knowledge governance

Project memory is explicit and reviewed. Portable MSSR may combine trace stage with privacy-safe host metadata—changed-path categories, material-write counts, package/runtime adoption, routing/skill-structure changes, Context Plane freshness and user corrections—to produce `NONE`/`WATCH`/`REVIEW`/`REQUIRED` owner advisories. `WATCH` stays low-noise evidence; `REVIEW`/`REQUIRED` activates the maintenance pass and only the relevant authority/recipe. Audit, telemetry and learning digests never invent or silently rewrite `AGENTS.md`, `.mssr/PROJECT_CONTEXT.md`, `.mssr/PROJECT_MEMORY.md`, `.mssr/PROJECT_STATE.md`, routing semantics, skills or references. A release changelog declares whether each PROJECT_* authority was `updated`, `reviewed-none`, or remains `pending`.

## Dashboard analytics resilience
Dashboard analytics must remain off the main HTTP/MCP event loop. Bridge owns one persistent isolated analytics child that opens observability storage read-only, plus a bounded persisted last-good dashboard snapshot. On restart or a cold analytics import, the HTTP dashboard may serve that stale seed immediately and refresh it in the background; analytics cold-start cost must not gate `/readyz` or first paint. Human Cockpit trace cards are read-only projections of MSSR lifecycle evidence: prefer bounded route summaries, derive deterministic human labels when absent, and classify technical/setup-only traces as intermediate instead of presenting opaque trace ids as user tasks.

The HTTP process caches the validated MSSR ingest token in memory after its first read, avoiding filesystem synchronization on every authenticated ingest request. Rotating the token file therefore requires an explicit HTTP restart; deleting it while the process is alive does not invalidate the cached token or recreate the file.

On cold HTTP start, a short-lived child initializes the writable observability schemas after listen; liveness remains responsive while database-backed routes and MCP dispatch wait for that shared initialization. A single transient SQLite busy/locked failure may be retried. Persistent initialization failure keeps health live, revokes readiness, rejects database/MCP work before dispatch, and still permits the last-good dashboard snapshot.

## HTTP verifier root handoff
The HTTP watchdog exports `BRIDGE_MCP_CODE_ROOT` for source/release checks and `BRIDGE_MCP_PROJECT_ROOT` for runtime/data-backed checks. This keeps telemetry smoke on the data owner when verification runs from the separate code checkout; see the indexed watchdog invariant for recovery and filesystem boundaries.

Continuity test fixtures use synthetic jobs and process-local state. Never treat their PASS as a live subscription or a durable claim.

Receipt queue integration harness is loopback only. Its SQLite state is scoped to the test, with no production listener.

Subscription owner must come from verified transport identity. openai/session is correlation only.

Inactive event candidate caps grants at one hour and signs with the previous key for 60 seconds on rotation.

## MCP Events — personal follow-only authorization
Local Secure MCP Tunnel does not assert a per-human principal. A fresh work_begin/terminal_start may opt in to a random 256-bit follow-only bearer capability; only its digest is stored with the exact durable receipt identity. Subscription validation requires that grant and fresh receipt matching; it conveys no execution authority. This is a source-only candidate until HTTPS transport, durable dispatch, authenticated multi-user ownership and active server MCP Events negotiation pass independent gates. See docs/ROADMAP-MCP-EVENTS.md.

## MCP Events — validated callback transport candidate
The personal-only EventHost derives its stored subscription principal from SHA-256 of a freshly issued work follow grant, binds it to the durable receipt and uses a strict HTTPS public-IP pinned transport. These are isolated candidate modules, not evidence of a real ChatGPT callback or an enabled MCP Events server. See docs/ROADMAP-MCP-EVENTS.md.

## Completion delivery
Check limits.events for confirmed native subscriptions and 2xx delivery counts. Read docs/HANDOFF-MCP-EVENTS.md for the HTTP modes and rollout. The private subscription store owns the delivery queue. Use one stable event per subscription. Never enqueue a bearer token, output or command.

Personal event host dispatch() scans up to 64 subscriptions and claims up to 16 events per call. It checks completion, grant and destination, signs a minimal event and retries with stable ID. Verified with injected transport only. No live HTTP worker. Regional intake through Italy North merged with Central US regression and Blender guide.
