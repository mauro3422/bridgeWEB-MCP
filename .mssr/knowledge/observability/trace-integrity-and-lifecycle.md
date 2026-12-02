# MSSR trace integrity and lifecycle

## Trace owner integrity

Delegated `mssr_observatory_query`: nested `arguments.traceId` is a filter, outer `traceId` is control; never conflate them or adopt the echoed filter (0.6.202).

Known `project`/`workflowKey` define trace ownership; `sessionKey` is only a continuity hint and cannot override ownership.

Implicit recovery and explicit `traceId` resume use the same portable `evaluateMssrTraceOwnerCompatibility(...)` contract **before** adoption. Unknown/unscoped dimensions may bind to the current owner; equivalent known owners may resume across connector/session rotation; a known project/workflow mismatch fails closed without mutating the trace. Legitimate cross-project work uses a separately owned/delegated trace or bounded `related_project` evidence, never owner migration.

An explicitly supplied `traceId` is the only trace allowed to provide task identity or lifecycle state for that call. If the ID is unknown, treat its state as absent; never borrow the coordinator's `localTraceId` to validate `taskKey`, parent/supersedes lineage, or clear another trace's closure timer. A mismatch against the active local trace may remain a diagnostic for an ordinary trace-aware operation, but it must not substitute that trace as the operation's state. Omitting `traceId` remains the normal way to start a generated-ID route.

Apply this invariant to RAM, shared/persisted recovery, metrics and evidence to avoid cross-task contamination.

## Lifecycle reconciliation

Bridge may hold RAM and durable observatory projections of one trace. Lifecycle-sensitive boundaries reconcile only a strictly fresher persisted lifecycle into RAM; reconciliation never rewinds newer RAM and never changes owner identity. Ordinary trace-aware tools do not perform this durable read.

Fold `skill_context_next` loaded skills into RAM before R2 preflight, only for the exact returned `traceId`. Foreign continuation never satisfies another trace; preserve owner compatibility and do not infer completion from history.

## Automatic lifecycle coverage

Bridge registry metadata exposes bounded MSSR `effect` + `scale`. The central dispatcher evaluates packaged MSSR lifecycle policy before a tool handler runs: control-plane calls are recursion-exempt; trivial reads remain lightweight; substantial mutation/persist/publish/external work requires a compatible routed lifecycle. When requirements are missing Bridge returns `executed:false` with the required MSSR preflight/replan action and performs no original side effect. The caller processes the selected context/required skills, then retries the operation. Existing compatible lifecycle is reused. C2b routing compliance runs after this gate and remains fallback/recovery evidence, not the primary activation mechanism.

Lifecycle preflight denials enter Notice Plane history without invoking the handler. Correlate by exact `traceId`; without it, use only observed owner+workflow. If either is missing, keep the notice history-only. Dedupe by operation/scope. Early return precedes `mssrTraceSession.observe`, so blocked writes add no material-write count.

Cross-repository ownership remains advisory in MSSR; Bridge host enforcement is maintained in [cross-repo write preflight](../operations/bridge-cross-repo-write-preflight.md).
